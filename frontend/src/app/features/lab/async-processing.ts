import { Injectable, inject } from '@angular/core';
import { catchError, defer, exhaustMap, filter, forkJoin, from, map, mergeMap, Observable, of, switchMap, take, tap, timeout, timer, toArray } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { CreatePayment, OutboxEvent, Payment, StatementEntry } from '../../core/api/models';
import { DEMO_A, DEMO_B } from '../transactions/payment-draft';
import { Attempt, ExperimentResult } from './idempotency-experiment';

export const ASYNC_COUNT = 20;
export const ASYNC_CONCURRENCY = 4;
export const ASYNC_BODY: CreatePayment = {
  sourceAccountId: DEMO_A, destinationAccountId: DEMO_B, amount: '5.00', currency: 'BRL',
};

export const THROUGHPUT_COUNT = 100;
export const THROUGHPUT_CONCURRENCY = 8;
export const THROUGHPUT_BODY: CreatePayment = { ...ASYNC_BODY, amount: '1.00' };

type Workload = {
  count: number; concurrency: number; body: CreatePayment; observationMs: number;
};
const WORKLOADS: Record<'async' | 'throughput', Workload> = {
  async: { count: ASYNC_COUNT, concurrency: ASYNC_CONCURRENCY, body: ASYNC_BODY, observationMs: 60000 },
  throughput: { count: THROUGHPUT_COUNT, concurrency: THROUGHPUT_CONCURRENCY, body: THROUGHPUT_BODY, observationMs: 90000 },
};

export interface ProgressSample {
  readonly elapsedMs: number;
  readonly pending: number;
  readonly completed: number;
  readonly rejected: number;
  readonly requestPublished: number;
  readonly outcomePublished: number;
}
export interface AsyncResult extends ExperimentResult {
  readonly terminalMs: number | null;
  readonly samples: readonly ProgressSample[];
  readonly projections?: readonly Payment[];
}

@Injectable({ providedIn: 'root' })
export class AsyncProcessing {
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly events = inject(EventApi);

  run(key: string, reserve: () => void, progress: (sample: ProgressSample) => void, mode: 'async' | 'throughput' = 'async'): Observable<AsyncResult> {
    return defer(() => {
      const empty: AsyncResult = { verdict: 'blocked', message: '', attempts: [], submissionMs: null,
        paymentId: null, journalId: null, terminalMs: null, samples: [] };
      return forkJoin({
        availability: this.payment.labAvailability(), summary: this.payment.summary(),
        source: this.ledger.account(DEMO_A), destination: this.ledger.account(DEMO_B),
        reconciliation: this.ledger.reconciliation(),
      }).pipe(catchError(() => of(null)), switchMap(v => {
        if (!v || v.availability.enabled !== true || v.summary.pendingPayments !== 0
          || v.summary.completedPayments !== 0 || v.summary.rejectedPayments !== 0
          || v.summary.unpublishedEvents !== 0 || v.source.balance !== '1000.00' || v.destination.balance !== '0.00'
          || !v.source.active || !v.destination.active || v.source.currency !== 'BRL'
          || v.destination.currency !== 'BRL' || !v.reconciliation.consistent) {
          return of({ ...empty, message: 'É necessário um ambiente habilitado, novo, ocioso e descartável. Nenhum pagamento enviado.' });
        }
        try { reserve(); } catch { return of({ ...empty, message: 'Falha ao reservar a execução. Nenhum pagamento enviado.' }); }
        return this.submit(key, empty, progress, WORKLOADS[mode]);
      }));
    });
  }

  private submit(key: string, empty: AsyncResult, progress: (sample: ProgressSample) => void, workload: Workload): Observable<AsyncResult> {
    const start = performance.now();
    const elapsed = () => Math.max(0, Math.round(performance.now() - start));
    return from(Array.from({ length: workload.count }, (_, i) => i + 1)).pipe(
      mergeMap(number => defer(() => {
        const sent = performance.now();
        const duration = () => Math.max(0, Math.round(performance.now() - sent));
        return this.payment.create(workload.body, key + ':' + number).pipe(
          map(p => ({ number, paymentId: p.id, elapsedMs: duration() }) satisfies Attempt),
          catchError(() => of({ number, paymentId: null, elapsedMs: duration() } satisfies Attempt)));
      }), workload.concurrency),
      toArray(),
      switchMap(attempts => {
        const base = { ...empty, attempts: attempts.sort((a,b) => a.number-b.number), submissionMs: elapsed() };
        const confirmed = attempts.flatMap(a => a.paymentId ? [a.paymentId] : []);
        const ids = new Set(confirmed);
        if (ids.size !== confirmed.length) return of({ ...base, verdict: 'failed' as const, message: 'Chaves distintas retornaram identidades duplicadas.' });
        if (ids.size !== workload.count) return of({ ...base, verdict: 'inconclusive' as const, message: 'Aceite incompleto. Consulte o histórico; não execute novamente.' });
        const samples: ProgressSample[] = [];
        return timer(0, 1000).pipe(
          exhaustMap(() => forkJoin({
            payments: this.payment.list({ page: 0, size: 100 }),
            request: this.events.list('request', { page: 0, size: 100 }),
            outcome: this.events.list('outcome', { page: 0, size: 100 }),
          })),
          map(v => ({ payments: v.payments.items.filter(p => ids.has(p.id)),
            request: v.request.items.filter(e => ids.has(e.paymentId)),
            outcome: v.outcome.items.filter(e => ids.has(e.paymentId)),
            completePages: !v.request.hasNext && !v.outcome.hasNext })),
          tap(v => {
            const sample: ProgressSample = { elapsedMs: elapsed(),
              pending: v.payments.filter(p => p.status === 'PENDING').length,
              completed: v.payments.filter(p => p.status === 'COMPLETED').length,
              rejected: v.payments.filter(p => p.status === 'REJECTED').length,
              requestPublished: v.request.filter(e => e.state === 'PUBLISHED').length,
              outcomePublished: v.outcome.filter(e => e.state === 'PUBLISHED').length };
            samples.push(sample);
            progress(sample);
          }),
          filter(v => v.payments.length === workload.count && new Set(v.payments.map(p => p.id)).size === workload.count
            && v.payments.every(p => p.status !== 'PENDING') && v.completePages
            && v.request.length === workload.count && v.outcome.length === workload.count
            && [...v.request, ...v.outcome].every(e => e.state === 'PUBLISHED')),
          take(1), timeout({ first: workload.observationMs }),
          switchMap(v => this.verify(v.payments, v.request, v.outcome, { ...base,
            terminalMs: samples.find(s => s.completed + s.rejected === workload.count)?.elapsedMs ?? null,
            samples: [...samples], projections: v.payments }, workload)),
          catchError(() => of({ ...base, samples: [...samples], verdict: 'inconclusive' as const,
            message: 'Publicação, projeção definitiva ou verificação contábil oficial indisponível no período de observação.' })),
        );
      }),
    );
  }

  private verify(payments: readonly Payment[], requests: readonly OutboxEvent[], outcomes: readonly OutboxEvent[], base: AsyncResult, workload: Workload): Observable<AsyncResult> {
    const journals = new Map(payments.map(p => [p.id, p.journalId]));
    const eventsMatch = (rows: readonly OutboxEvent[], type: string, topic: string) =>
      new Set(rows.map(e => e.paymentId)).size === workload.count && new Set(rows.map(e => e.eventId)).size === workload.count
      && rows.every(e => journals.has(e.paymentId) && e.eventType === type && e.topic === topic && !!e.publishedAt
        && e.eventKey === (type === 'PaymentRequested' ? DEMO_A : e.paymentId));
    if (!payments.every(p => p.status === 'COMPLETED' && p.reasonCode === null && !!p.journalId
        && p.sourceAccountId === DEMO_A && p.destinationAccountId === DEMO_B && p.amount === workload.body.amount && p.currency === 'BRL')
        || new Set(journals.values()).size !== workload.count
        || !eventsMatch(requests, 'PaymentRequested', 'payments.requested.v1')
        || !eventsMatch(outcomes, 'PaymentCompleted', 'payments.outcomes.v1')) {
      return of({ ...base, verdict: 'failed', message: 'A projeção ou os metadados de eventos observados diferem da carga esperada.' });
    }
    const outcomeIds = new Map(outcomes.map(e => [e.paymentId, e.eventId]));
    return forkJoin({
      authoritative: from(payments).pipe(mergeMap(p => this.events.ledgerPayment(p.id), workload.concurrency),
        toArray(), timeout({ first: 60000 })),
      debit: this.ledger.statement(DEMO_A, { direction: 'DEBIT', size: 100 }),
      credit: this.ledger.statement(DEMO_B, { direction: 'CREDIT', size: 100 }),
      source: this.ledger.account(DEMO_A), destination: this.ledger.account(DEMO_B),
      summary: this.payment.summary(), reconciliation: this.ledger.reconciliation(),
    }).pipe(map(v => {
      const side = (rows: readonly StatementEntry[], direction: 'DEBIT' | 'CREDIT') =>
        rows.length === workload.count && new Set(rows.map(e => e.paymentId)).size === workload.count
        && rows.every(e => e.paymentId !== null && journals.get(e.paymentId) === e.journalId
          && e.direction === direction && e.kind === 'PAYMENT' && e.amount === workload.body.amount && e.currency === 'BRL'
          && e.counterpartyAccountId === (direction === 'DEBIT' ? DEMO_B : DEMO_A));
      const valid = v.authoritative.length === workload.count && new Set(v.authoritative.map(r => r.paymentId)).size === workload.count
        && v.authoritative.every(r => journals.get(r.paymentId) === r.journalId && r.status === 'COMPLETED'
          && r.reasonCode === null && r.amount === workload.body.amount && r.currency === 'BRL' && r.sourceAccountId === DEMO_A
          && r.destinationAccountId === DEMO_B && r.outcomeEventId === outcomeIds.get(r.paymentId) && !!r.outcomePublishedAt)
        && !v.debit.hasNext && !v.credit.hasNext && side(v.debit.items, 'DEBIT') && side(v.credit.items, 'CREDIT')
        && v.source.balance === '900.00' && v.destination.balance === '100.00'
        && v.summary.completedPayments === workload.count && v.summary.pendingPayments === 0
        && v.summary.rejectedPayments === 0 && v.summary.unpublishedEvents === 0 && v.reconciliation.consistent;
      return { ...base, verdict: valid ? 'passed' : 'failed', message: valid
        ? workload.count + ' pagamentos concluídos, ' + (workload.count * 2) + ' eventos publicados e ' + workload.count + ' pares de lançamentos equilibrados verificados.'
        : 'A evidência contábil observada difere da carga esperada.' } as AsyncResult;
    }));
  }
}
