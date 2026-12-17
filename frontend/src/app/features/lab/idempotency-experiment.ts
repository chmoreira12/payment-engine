import { Injectable, inject } from '@angular/core';
import { catchError, defer, exhaustMap, filter, forkJoin, from, map, mergeMap, Observable, of, switchMap, take, timeout, timer, toArray } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { CreatePayment, Payment } from '../../core/api/models';
import { DEMO_A, DEMO_B } from '../transactions/payment-draft';

export const REQUEST_COUNT = 12;
export const CONCURRENCY = 4;
export const BODY: CreatePayment = {
  sourceAccountId: DEMO_A, destinationAccountId: DEMO_B, amount: '1.00', currency: 'BRL',
};

export interface Attempt {
  readonly number: number;
  readonly elapsedMs: number;
  readonly paymentId: string | null;
}
export interface ExperimentResult {
  readonly verdict: 'passed' | 'failed' | 'inconclusive' | 'blocked';
  readonly message: string;
  readonly attempts: readonly Attempt[];
  readonly submissionMs: number | null;
  readonly paymentId: string | null;
  readonly journalId: string | null;
}

@Injectable({ providedIn: 'root' })
export class IdempotencyExperiment {
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly events = inject(EventApi);

  run(key: string, reserve: () => void): Observable<ExperimentResult> {
    return defer(() => {
      const blocked = (message: string): ExperimentResult => ({
        verdict: 'blocked', message, attempts: [], submissionMs: null, paymentId: null, journalId: null,
      });
      return forkJoin({
        availability: this.payment.labAvailability(),
        summary: this.payment.summary(),
        source: this.ledger.account(DEMO_A),
        destination: this.ledger.account(DEMO_B),
        reconciliation: this.ledger.reconciliation(),
      }).pipe(
        catchError(() => of(null)),
        switchMap(preflight => {
          if (!preflight || preflight.availability.enabled !== true) {
            return of(blocked('Laboratório desabilitado ou verificação preliminar indisponível. Nenhum pagamento enviado.'));
          }
          const { summary, source, destination, reconciliation } = preflight;
          if (summary.pendingPayments !== 0 || summary.completedPayments !== 0 || summary.rejectedPayments !== 0
              || summary.unpublishedEvents !== 0 || source.balance !== '1000.00' || destination.balance !== '0.00'
              || !source.active || !destination.active || source.currency !== 'BRL' || destination.currency !== 'BRL'
              || !reconciliation.consistent) {
            return of(blocked('É necessário um ambiente novo, ocioso e descartável. Nenhum pagamento enviado.'));
          }
          try { reserve(); } catch { return of(blocked('Não foi possível reservar o registro local de execução. Nenhum pagamento enviado.')); }
          return this.submit(key);
        }),
      );
    });
  }

  private submit(key: string): Observable<ExperimentResult> {
    const start = performance.now();
    return from(Array.from({ length: REQUEST_COUNT }, (_, index) => index + 1)).pipe(
      mergeMap(number => defer(() => {
        const sent = performance.now();
        const elapsed = () => Math.max(0, Math.round(performance.now() - sent));
        return this.payment.create(BODY, key).pipe(
          map(payment => ({ number, elapsedMs: elapsed(), paymentId: payment.id })),
          catchError(() => of({ number, elapsedMs: elapsed(), paymentId: null })),
        );
      }), CONCURRENCY),
      toArray(),
      switchMap(attempts => {
        const submissionMs = Math.max(0, Math.round(performance.now() - start));
        const sorted = attempts.sort((a, b) => a.number - b.number);
        const ids = [...new Set(sorted.flatMap(item => item.paymentId ? [item.paymentId] : []))];
        const base = { attempts: sorted, submissionMs, paymentId: ids.length === 1 ? ids[0] : null, journalId: null };
        if (ids.length > 1) return of({ ...base, verdict: 'failed', message: 'Vários IDs de pagamento retornaram para uma única chave.' } as ExperimentResult);
        if (ids.length !== 1 || sorted.some(item => !item.paymentId)) {
          return of({ ...base, verdict: 'inconclusive', message: 'Um ou mais aceites não confirmados. Consulte o histórico e o livro-razão; não execute novamente com outra chave.' } as ExperimentResult);
        }
        const id = ids[0];
        return timer(0, 2000).pipe(
          exhaustMap(() => this.payment.find(id)),
          filter(payment => payment.status !== 'PENDING'),
          take(1), timeout({ first: 30000 }),
          switchMap(payment => this.verify(payment, base)),
          catchError(() => of({ ...base, verdict: 'inconclusive',
            message: 'Resultado ou verificação indisponível no período de observação. Consulte o pagamento.' } as ExperimentResult)),
        );
      }),
    );
  }

  private verify(payment: Payment, base: Omit<ExperimentResult, 'verdict' | 'message'>): Observable<ExperimentResult> {
    if (payment.status !== 'COMPLETED' || !payment.journalId) {
      return of({ ...base, verdict: 'failed', message: 'Era esperado um pagamento concluído no ambiente novo.' });
    }
    return forkJoin({
      result: this.events.ledgerPayment(payment.id),
      debit: this.ledger.statement(DEMO_A, { direction: 'DEBIT', size: 10 }),
      credit: this.ledger.statement(DEMO_B, { direction: 'CREDIT', size: 10 }),
      source: this.ledger.account(DEMO_A),
      destination: this.ledger.account(DEMO_B),
      summary: this.payment.summary(),
      reconciliation: this.ledger.reconciliation(),
    }).pipe(map(v => {
      const journal = payment.journalId;
      const matches = (row: typeof v.debit.items[number]) => row.paymentId === payment.id
        && row.journalId === journal && row.amount === '1.00' && row.kind === 'PAYMENT';
      const valid = v.result.status === 'COMPLETED' && v.result.paymentId === payment.id
        && v.result.journalId === journal && v.result.amount === '1.00'
        && !v.debit.hasNext && !v.credit.hasNext
        && v.debit.items.length === 1 && v.credit.items.length === 1
        && v.debit.items.every(row => matches(row) && row.direction === 'DEBIT')
        && v.credit.items.every(row => matches(row) && row.direction === 'CREDIT')
        && v.source.balance === '999.00' && v.destination.balance === '1.00'
        && v.summary.completedPayments === 1 && v.summary.pendingPayments === 0 && v.summary.rejectedPayments === 0
        && v.reconciliation.consistent;
      return { ...base, journalId: journal, verdict: valid ? 'passed' : 'failed',
        message: valid ? 'Doze aceites, uma identidade de pagamento e um par de lançamentos equilibrados observados.'
          : 'A evidência financeira observada não corresponde ao esperado para o experimento isolado.' } as ExperimentResult;
    }));
  }
}
