import { TestBed } from '@angular/core/testing';
import { of, firstValueFrom, Subject } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { Payment } from '../../core/api/models';
import { BODY, IdempotencyExperiment } from './idempotency-experiment';

const completed: Payment = { ...BODY, id: 'payment-id', journalId: 'journal-id', status: 'COMPLETED',
  createdAt: '', updatedAt: '', reasonCode: null };
const summary = (completedPayments: number) => ({ completedPayments, pendingPayments: 0, rejectedPayments: 0, unpublishedEvents: 0 });
const entry = { journalId: 'journal-id', paymentId: 'payment-id', amount: '1.00', kind: 'PAYMENT' };
function setup(enabled: boolean, sourceBalance = '1000.00') {
  let submitted = false;
  const requests: Subject<Payment>[] = [];
  const keys: string[] = [];
  const payment = {
    labAvailability: () => of({ enabled }),
    summary: () => of(summary(submitted ? 1 : 0)),
    create: (body: typeof BODY, key: string) => {
      expect(body).toEqual(BODY);
      keys.push(key);
      const request = new Subject<Payment>();
      requests.push(request);
      return request;
    },
    find: () => of(completed),
  };
  const ledger = {
    account: (id: string) => of({ id, active: true, currency: 'BRL', balance: id === BODY.sourceAccountId
      ? submitted ? '999.00' : sourceBalance : submitted ? '1.00' : '0.00' }),
    reconciliation: () => of({ consistent: true }),
    statement: (id: string) => of({ hasNext: false, items: [{ ...entry,
      direction: id === BODY.sourceAccountId ? 'DEBIT' : 'CREDIT' }] }),
  };
  TestBed.configureTestingModule({ providers: [
    { provide: PaymentApi, useValue: payment }, { provide: LedgerApi, useValue: ledger },
    { provide: EventApi, useValue: { ledgerPayment: () => of({ ...completed, paymentId: completed.id }) } },
  ] });
  return { experiment: TestBed.inject(IdempotencyExperiment), requests, keys, mark: () => { submitted = true; } };
}

describe('Idempotency experiment', () => {
  it('blocks disabled or non-fresh stacks before sending anything', async () => {
    const f = setup(false);
    const result = await firstValueFrom(f.experiment.run('key', f.mark));
    expect(result.verdict).toBe('blocked');
    expect(f.requests).toHaveLength(0);
  });

  it('limits concurrency to four and verifies the single ledger effect', async () => {
    const f = setup(true);
    const promise = firstValueFrom(f.experiment.run('one-key', f.mark));
    expect(f.requests).toHaveLength(4);
    for (let i = 0; i < 12; i++) {
      expect(f.requests.length).toBeLessThanOrEqual(i + 4);
      f.requests[i].next(completed);
      f.requests[i].complete();
    }
    const result = await promise;
    expect(f.keys).toEqual(Array(12).fill('one-key'));
    expect(result.verdict).toBe('passed');
    expect(result.attempts).toHaveLength(12);
    expect(result.journalId).toBe('journal-id');
  });

  it('treats an unconfirmed acceptance as inconclusive, not financial rejection', async () => {
    const f = setup(true);
    const promise = firstValueFrom(f.experiment.run('key', f.mark));
    f.requests[0].error(new Error('transport'));
    for (let i = 1; i < 12; i++) {
      f.requests[i].next(completed);
      f.requests[i].complete();
    }
    const result = await promise;
    expect(result.verdict).toBe('inconclusive');
    expect(result.attempts.filter(a => a.paymentId === null)).toHaveLength(1);
  });

  it('blocks an already-used source balance', async () => {
    const f = setup(true, '999.00');
    expect((await firstValueFrom(f.experiment.run('key', f.mark))).verdict).toBe('blocked');
    expect(f.requests).toHaveLength(0);
  });
});
