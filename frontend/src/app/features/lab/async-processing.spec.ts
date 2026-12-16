import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { ASYNC_BODY, AsyncProcessing, ProgressSample, THROUGHPUT_BODY } from './async-processing';

function setup(enabled = true, wrongOutcome = false, throughput = false) {
  let sent = 0;
  let polls = 0;
  const keys: string[] = [];
  const body = throughput ? THROUGHPUT_BODY : ASYNC_BODY;
  const count = throughput ? 100 : 20;
  const payments = Array.from({ length: count }, (_, i) => ({ ...body,
    createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:01Z',
    id: 'payment-' + i, journalId: 'journal-' + i, status: 'COMPLETED', reasonCode: null }));
  const event = (p: typeof payments[number], request: boolean) => ({
    paymentId: p.id, eventId: (request ? 'request-' : 'outcome-') + p.id,
    eventType: request ? 'PaymentRequested' : 'PaymentCompleted',
    topic: request ? 'payments.requested.v1' : 'payments.outcomes.v1',
    eventKey: request ? ASYNC_BODY.sourceAccountId : p.id, publishedAt: '2026-12-16T00:00:00Z', state: 'PUBLISHED',
  });
  TestBed.configureTestingModule({ providers: [
    { provide: PaymentApi, useValue: {
      labAvailability: () => of({ enabled }),
      summary: () => of({ pendingPayments: 0, rejectedPayments: 0, completedPayments: sent ? count : 0, unpublishedEvents: 0 }),
      create: (request: unknown, key: string) => { expect(request).toEqual(body); keys.push(key); return of(payments[sent++]); },
      list: () => { polls++; return of({ items: polls === 1 ? payments.map(p => ({ ...p, status: 'PENDING' })) : payments }); },
    }},
    { provide: EventApi, useValue: {
      list: (source: string) => of({ hasNext: false, items: source === 'outcome' && polls === 1 ? []
        : payments.map(p => event(p, source === 'request')) }),
      ledgerPayment: (id: string) => of({ ...payments.find(p => p.id === id), paymentId: id,
        outcomeEventId: wrongOutcome ? 'wrong' : 'outcome-' + id, outcomePublishedAt: '2026-12-16T00:00:00Z' }),
    }},
    { provide: LedgerApi, useValue: {
      account: (id: string) => of({ active: true, currency: 'BRL', balance: id === ASYNC_BODY.sourceAccountId
        ? sent ? '900.00' : '1000.00' : sent ? '100.00' : '0.00' }),
      reconciliation: () => of({ consistent: true }),
      statement: (id: string) => of({ hasNext: false, items: payments.map(p => ({
        paymentId: p.id, journalId: p.journalId, kind: 'PAYMENT', currency: 'BRL', amount: body.amount,
        direction: id === ASYNC_BODY.sourceAccountId ? 'DEBIT' : 'CREDIT',
        counterpartyAccountId: id === ASYNC_BODY.sourceAccountId ? ASYNC_BODY.destinationAccountId : ASYNC_BODY.sourceAccountId,
      })) }),
    }},
  ] });
  return { runner: TestBed.inject(AsyncProcessing), keys };
}

describe('Asynchronous processing', () => {
  it('blocks disabled preflight', async () => {
    const f = setup(false);
    expect((await firstValueFrom(f.runner.run('run', () => {}, () => {}))).verdict).toBe('blocked');
    expect(f.keys).toHaveLength(0);
  });
  it('publishes observed progress and verifies correlated durable outcomes', async () => {
    const f = setup();
    const samples: ProgressSample[] = [];
    const result = await firstValueFrom(f.runner.run('run', () => {}, s => samples.push(s)));
    expect(new Set(f.keys).size).toBe(20);
    expect(samples[0]).toMatchObject({ pending: 20, requestPublished: 20, outcomePublished: 0 });
    expect(samples.at(-1)).toMatchObject({ completed: 20, requestPublished: 20, outcomePublished: 20 });
    expect(result.verdict).toBe('passed');
  });
  it('runs the fixed 100-payment throughput workload using the same verification', async () => {
    const f = setup(true, false, true);
    const result = await firstValueFrom(f.runner.run('run', () => {}, () => {}, 'throughput'));
    expect(new Set(f.keys).size).toBe(100);
    expect(result.verdict).toBe('passed');
    expect(result.projections?.length).toBe(100);
  });
  it('fails if the ledger outcome event identity disagrees', async () => {
    const f = setup(true, true);
    expect((await firstValueFrom(f.runner.run('run', () => {}, () => {}))).verdict).toBe('failed');
  });
});
