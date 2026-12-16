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
}

@Injectable({ providedIn: 'root' })
export class AsyncProcessing {
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly events = inject(EventApi);

  run(key: string, reserve: () => void, progress: (sample: ProgressSample) => void): Observable<AsyncResult> {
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
          return of({ ...empty, message: 'Enabled, fresh, idle disposable stack required. No payments sent.' });
        }
        try { reserve(); } catch { return of({ ...empty, message: 'Run reservation failed. No payments sent.' }); }
        return this.submit(key, empty, progress);
      }));
    });
  }

  private submit(key: string, empty: AsyncResult, progress: (sample: ProgressSample) => void): Observable<AsyncResult> {
    const start = performance.now();
    const elapsed = () => Math.max(0, Math.round(performance.now() - start));
    return from(Array.from({ length: ASYNC_COUNT }, (_, i) => i + 1)).pipe(
      mergeMap(number => defer(() => {
        const sent = performance.now();
        const duration = () => Math.max(0, Math.round(performance.now() - sent));
        return this.payment.create(ASYNC_BODY, key + ':' + number).pipe(
          map(p => ({ number, paymentId: p.id, elapsedMs: duration() }) satisfies Attempt),
          catchError(() => of({ number, paymentId: null, elapsedMs: duration() } satisfies Attempt)));
      }), ASYNC_CONCURRENCY),
      toArray(),
      switchMap(attempts => {
        const base = { ...empty, attempts: attempts.sort((a,b) => a.number-b.number), submissionMs: elapsed() };
        const confirmed = attempts.flatMap(a => a.paymentId ? [a.paymentId] : []);
        const ids = new Set(confirmed);
        if (ids.size !== confirmed.length) return of({ ...base, verdict: 'failed' as const, message: 'Distinct keys returned duplicate identities.' });
        if (ids.size !== ASYNC_COUNT) return of({ ...base, verdict: 'inconclusive' as const, message: 'Acceptance incomplete. Inspect history; do not rerun.' });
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
          filter(v => v.payments.length === ASYNC_COUNT && new Set(v.payments.map(p => p.id)).size === ASYNC_COUNT
            && v.payments.every(p => p.status !== 'PENDING') && v.completePages
            && v.request.length === ASYNC_COUNT && v.outcome.length === ASYNC_COUNT
            && [...v.request, ...v.outcome].every(e => e.state === 'PUBLISHED')),
          take(1), timeout({ first: 60000 }),
          switchMap(v => this.verify(v.payments, v.request, v.outcome, { ...base, terminalMs: elapsed(), samples: [...samples] })),
          catchError(() => of({ ...base, samples: [...samples], verdict: 'inconclusive' as const,
            message: 'Publication, terminal projection or authoritative verification unavailable within observation window.' })),
        );
      }),
    );
  }

  private verify(payments: readonly Payment[], requests: readonly OutboxEvent[], outcomes: readonly OutboxEvent[], base: AsyncResult): Observable<AsyncResult> {
    const journals = new Map(payments.map(p => [p.id, p.journalId]));
    const eventsMatch = (rows: readonly OutboxEvent[], type: string, topic: string) =>
      new Set(rows.map(e => e.paymentId)).size === ASYNC_COUNT && new Set(rows.map(e => e.eventId)).size === ASYNC_COUNT
      && rows.every(e => journals.has(e.paymentId) && e.eventType === type && e.topic === topic && !!e.publishedAt
        && e.eventKey === (type === 'PaymentRequested' ? DEMO_A : e.paymentId));
    if (!payments.every(p => p.status === 'COMPLETED' && p.reasonCode === null && !!p.journalId
        && p.sourceAccountId === DEMO_A && p.destinationAccountId === DEMO_B && p.amount === '5.00' && p.currency === 'BRL')
        || new Set(journals.values()).size !== ASYNC_COUNT
        || !eventsMatch(requests, 'PaymentRequested', 'payments.requested.v1')
        || !eventsMatch(outcomes, 'PaymentCompleted', 'payments.outcomes.v1')) {
      return of({ ...base, verdict: 'failed', message: 'Observed projection or event metadata differs from the expected workload.' });
    }
    const outcomeIds = new Map(outcomes.map(e => [e.paymentId, e.eventId]));
    return forkJoin({
      authoritative: from(payments).pipe(mergeMap(p => this.events.ledgerPayment(p.id), ASYNC_CONCURRENCY),
        toArray(), timeout({ first: 60000 })),
      debit: this.ledger.statement(DEMO_A, { direction: 'DEBIT', size: 100 }),
      credit: this.ledger.statement(DEMO_B, { direction: 'CREDIT', size: 100 }),
      source: this.ledger.account(DEMO_A), destination: this.ledger.account(DEMO_B),
      summary: this.payment.summary(), reconciliation: this.ledger.reconciliation(),
    }).pipe(map(v => {
      const side = (rows: readonly StatementEntry[], direction: 'DEBIT' | 'CREDIT') =>
        rows.length === ASYNC_COUNT && new Set(rows.map(e => e.paymentId)).size === ASYNC_COUNT
        && rows.every(e => e.paymentId !== null && journals.get(e.paymentId) === e.journalId
          && e.direction === direction && e.kind === 'PAYMENT' && e.amount === '5.00' && e.currency === 'BRL'
          && e.counterpartyAccountId === (direction === 'DEBIT' ? DEMO_B : DEMO_A));
      const valid = v.authoritative.length === ASYNC_COUNT && new Set(v.authoritative.map(r => r.paymentId)).size === ASYNC_COUNT
        && v.authoritative.every(r => journals.get(r.paymentId) === r.journalId && r.status === 'COMPLETED'
          && r.reasonCode === null && r.amount === '5.00' && r.currency === 'BRL' && r.sourceAccountId === DEMO_A
          && r.destinationAccountId === DEMO_B && r.outcomeEventId === outcomeIds.get(r.paymentId) && !!r.outcomePublishedAt)
        && !v.debit.hasNext && !v.credit.hasNext && side(v.debit.items, 'DEBIT') && side(v.credit.items, 'CREDIT')
        && v.source.balance === '900.00' && v.destination.balance === '100.00'
        && v.summary.completedPayments === ASYNC_COUNT && v.summary.pendingPayments === 0
        && v.summary.rejectedPayments === 0 && v.summary.unpublishedEvents === 0 && v.reconciliation.consistent;
      return { ...base, verdict: valid ? 'passed' : 'failed', message: valid
        ? '20 completed payments, 40 published events and 20 balanced journal pairs verified.'
        : 'Observed ledger evidence differs from the expected workload.' } as AsyncResult;
    }));
  }
}
