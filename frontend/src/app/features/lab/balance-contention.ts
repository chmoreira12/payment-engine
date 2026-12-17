import { Injectable, inject } from '@angular/core';
import { catchError, defer, exhaustMap, filter, forkJoin, from, map, mergeMap, Observable, of, switchMap, take, timeout, timer, toArray } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { CreatePayment, Payment, StatementEntry } from '../../core/api/models';
import { DEMO_A, DEMO_B } from '../transactions/payment-draft';
import { Attempt, ExperimentResult } from './idempotency-experiment';

export const CONTENTION_COUNT = 100;
export const CONTENTION_CONCURRENCY = 8;
export const CONTENTION_BODY: CreatePayment = {
  sourceAccountId: DEMO_A, destinationAccountId: DEMO_B, amount: '100.00', currency: 'BRL',
};

export interface ContentionResult extends ExperimentResult {
  readonly completed: number | null;
  readonly rejected: number | null;
  readonly sourceBalance: string | null;
  readonly destinationBalance: string | null;
  readonly settlementMs: number | null;
}

@Injectable({ providedIn: 'root' })
export class BalanceContention {
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly events = inject(EventApi);

  run(key: string, reserve: () => void): Observable<ContentionResult> {
    return defer(() => {
      const empty: ContentionResult = {
        verdict: 'blocked', message: '', attempts: [], submissionMs: null,
        paymentId: null, journalId: null, completed: null, rejected: null,
        sourceBalance: null, destinationBalance: null, settlementMs: null,
      };
      return forkJoin({
        availability: this.payment.labAvailability(),
        summary: this.payment.summary(),
        source: this.ledger.account(DEMO_A),
        destination: this.ledger.account(DEMO_B),
        reconciliation: this.ledger.reconciliation(),
      }).pipe(
        catchError(() => of(null)),
        switchMap(v => {
          if (!v || v.availability.enabled !== true) return of({ ...empty, message: 'Laboratório desabilitado ou verificação preliminar indisponível. Nenhum pagamento enviado.' });
          if (v.summary.pendingPayments !== 0 || v.summary.completedPayments !== 0 || v.summary.rejectedPayments !== 0
              || v.summary.unpublishedEvents !== 0 || v.source.balance !== '1000.00' || v.destination.balance !== '0.00'
              || !v.source.active || !v.destination.active || v.source.currency !== 'BRL' || v.destination.currency !== 'BRL'
              || !v.reconciliation.consistent) return of({ ...empty, message: 'É necessário um ambiente novo, ocioso e descartável. Nenhum pagamento enviado.' });
          try { reserve(); } catch { return of({ ...empty, message: 'Falha ao reservar a execução. Nenhum pagamento enviado.' }); }
          return this.submit(key, empty);
        }),
      );
    });
  }

  private submit(key: string, empty: ContentionResult): Observable<ContentionResult> {
    const start = performance.now();
    return from(Array.from({ length: CONTENTION_COUNT }, (_, index) => index + 1)).pipe(
      mergeMap(number => defer(() => {
        const sent = performance.now();
        const elapsed = () => Math.max(0, Math.round(performance.now() - sent));
        return this.payment.create(CONTENTION_BODY, key + ':' + number).pipe(
          map(payment => ({ number, elapsedMs: elapsed(), paymentId: payment.id }) satisfies Attempt),
          catchError(() => of({ number, elapsedMs: elapsed(), paymentId: null } satisfies Attempt)),
        );
      }), CONTENTION_CONCURRENCY),
      toArray(),
      switchMap(attempts => {
        const base: ContentionResult = { ...empty, attempts: attempts.sort((a,b) => a.number-b.number),
          submissionMs: Math.round(performance.now() - start) };
        const ids = new Set(attempts.flatMap(a => a.paymentId ? [a.paymentId] : []));
        if (ids.size !== attempts.filter(a => a.paymentId !== null).length)
          return of({ ...base, verdict: 'failed' as const, message: 'Chaves distintas retornaram identidades duplicadas.' });
        if (ids.size !== CONTENTION_COUNT)
          return of({ ...base, verdict: 'inconclusive' as const, message: 'Nem todos os aceites foram confirmados. Consulte o histórico; não execute novamente.' });
        // One bounded page can contain all 100 records on the required fresh stack.
        return timer(0, 2000).pipe(
          exhaustMap(() => this.payment.list({ page: 0, size: CONTENTION_COUNT })),
          map(page => page.items.filter(p => ids.has(p.id))),
          filter(items => items.length === CONTENTION_COUNT && new Set(items.map(p => p.id)).size === CONTENTION_COUNT
            && items.every(p => p.status !== 'PENDING')),
          take(1), timeout({ first: 90000 }),
          switchMap(items => this.verify(items, { ...base, settlementMs: Math.round(performance.now() - start),
            completed: items.filter(p => p.status === 'COMPLETED').length,
            rejected: items.filter(p => p.status === 'REJECTED').length })),
          catchError(() => of({ ...base, verdict: 'inconclusive' as const,
            message: 'Resultados definitivos ou verificação indisponíveis no período de observação.' })),
        );
      }),
    );
  }

  private verify(items: readonly Payment[], base: ContentionResult): Observable<ContentionResult> {
    const completed = items.filter(p => p.status === 'COMPLETED');
    const rejected = items.filter(p => p.status === 'REJECTED');
    const journalIds = new Set(completed.map(p => p.journalId));
    const matchesBody = (p: Payment) => p.sourceAccountId === DEMO_A && p.destinationAccountId === DEMO_B
      && p.amount === '100.00' && p.currency === 'BRL';
    if (completed.length !== 10 || rejected.length !== 90 || !items.every(matchesBody)
        || journalIds.size !== 10 || journalIds.has(null)
        || !rejected.every(p => p.reasonCode === 'INSUFFICIENT_FUNDS' && p.journalId === null)) {
      return of({ ...base, verdict: 'failed', message: 'Os resultados definitivos observados não correspondem à divisão esperada de 10/90.' });
    }
    return forkJoin({
      authoritative: from(items).pipe(
        mergeMap(p => this.events.ledgerPayment(p.id).pipe(map(v => ({ p, v }))), CONTENTION_CONCURRENCY),
        toArray(), timeout({ first: 60000 })),
      debit: this.ledger.statement(DEMO_A, { direction: 'DEBIT', size: 100 }),
      credit: this.ledger.statement(DEMO_B, { direction: 'CREDIT', size: 100 }),
      source: this.ledger.account(DEMO_A),
      destination: this.ledger.account(DEMO_B),
      summary: this.payment.summary(),
      reconciliation: this.ledger.reconciliation(),
    }).pipe(map(v => {
      const byId = new Map(completed.map(p => [p.id, p.journalId]));
      const validSide = (entries: readonly StatementEntry[], direction: 'DEBIT' | 'CREDIT') =>
        entries.length === 10 && new Set(entries.map(e => e.paymentId)).size === 10
        && entries.every(e => e.paymentId !== null && byId.get(e.paymentId) === e.journalId
          && e.kind === 'PAYMENT' && e.amount === '100.00' && e.currency === 'BRL' && e.direction === direction
          && e.counterpartyAccountId === (direction === 'DEBIT' ? DEMO_B : DEMO_A));
      const valid = v.authoritative.length === CONTENTION_COUNT && v.authoritative.every(({ p, v: row }) =>
        row.paymentId === p.id && row.status === p.status && row.journalId === p.journalId
        && row.reasonCode === p.reasonCode && row.sourceAccountId === DEMO_A && row.destinationAccountId === DEMO_B
        && row.amount === '100.00' && row.currency === 'BRL')
        && !v.debit.hasNext && !v.credit.hasNext && validSide(v.debit.items, 'DEBIT') && validSide(v.credit.items, 'CREDIT')
        && v.source.balance === '0.00' && v.destination.balance === '1000.00'
        && v.summary.completedPayments === 10 && v.summary.rejectedPayments === 90
        && v.summary.pendingPayments === 0 && v.reconciliation.consistent;
      return { ...base, sourceBalance: v.source.balance, destinationBalance: v.destination.balance,
        verdict: valid ? 'passed' : 'failed',
        message: valid ? '100 identidades distintas, 10 concluídos, 90 rejeições por saldo insuficiente e 10 pares de lançamentos equilibrados verificados.'
          : 'A evidência contábil observada não corresponde ao esperado para o experimento isolado.' } as ContentionResult;
    }), catchError(() => of({ ...base, verdict: 'inconclusive' as const,
      message: 'Projeção definitiva observada, mas a verificação contábil oficial está incompleta.' })));
  }
}
