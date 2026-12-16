import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { EventApi } from '../../core/api/event-api.service';
import { Payment } from '../../core/api/models';
import { BalanceContention, CONTENTION_BODY } from './balance-contention';

const payments: Payment[] = Array.from({ length: 100 }, (_, i) => ({
  ...CONTENTION_BODY, id: 'payment-' + i, status: i < 10 ? 'COMPLETED' : 'REJECTED',
  journalId: i < 10 ? 'journal-' + i : null, reasonCode: i < 10 ? null : 'INSUFFICIENT_FUNDS',
  createdAt: '', updatedAt: '',
}));

function setup(enabled = true, mismatch = false) {
  let reserved = false;
  const keys: string[] = [];
  const requests: Subject<Payment>[] = [];
  const payment = {
    labAvailability: () => of({ enabled }),
    summary: () => of({ completedPayments: reserved ? 10 : 0, rejectedPayments: reserved ? 90 : 0,
      pendingPayments: 0, unpublishedEvents: 0 }),
    create: (body: typeof CONTENTION_BODY, key: string) => {
      expect(body).toEqual(CONTENTION_BODY);
      keys.push(key);
      const subject = new Subject<Payment>();
      requests.push(subject);
      return subject;
    },
    list: () => of({ items: payments }),
  };
  const ledger = {
    account: (id: string) => of({ active: true, currency: 'BRL',
      balance: id === CONTENTION_BODY.sourceAccountId ? reserved ? mismatch ? '1.00' : '0.00' : '1000.00' : reserved ? '1000.00' : '0.00' }),
    reconciliation: () => of({ consistent: true }),
    statement: (id: string) => of({ hasNext: false, items: payments.slice(0, 10).map(p => ({
      paymentId: p.id, journalId: p.journalId, kind: 'PAYMENT', amount: p.amount, currency: 'BRL',
      direction: id === CONTENTION_BODY.sourceAccountId ? 'DEBIT' : 'CREDIT',
      counterpartyAccountId: id === CONTENTION_BODY.sourceAccountId ? CONTENTION_BODY.destinationAccountId : CONTENTION_BODY.sourceAccountId,
    })) }),
  };
  TestBed.configureTestingModule({ providers: [
    { provide: PaymentApi, useValue: payment }, { provide: LedgerApi, useValue: ledger },
    { provide: EventApi, useValue: { ledgerPayment: (id: string) => of({ ...payments.find(p => p.id === id), paymentId: id }) } },
  ] });
  return { runner: TestBed.inject(BalanceContention), keys, requests, reserve: () => { reserved = true; } };
}

describe('Balance contention', () => {
  it('blocks disabled lab without any mutation', async () => {
    const f = setup(false);
    expect((await firstValueFrom(f.runner.run('run', f.reserve))).verdict).toBe('blocked');
    expect(f.requests.length).toBe(0);
  });
  it('bounds submissions to eight, uses distinct keys and verifies the 10/90 outcome', async () => {
    const f = setup();
    const promise = firstValueFrom(f.runner.run('run', f.reserve));
    expect(f.requests.length).toBe(8);
    for (let i = 0; i < 100; i++) {
      expect(f.requests.length).toBeLessThanOrEqual(i + 8);
      f.requests[i].next(payments[i]);
      f.requests[i].complete();
    }
    const result = await promise;
    expect(new Set(f.keys).size).toBe(100);
    expect(result).toMatchObject({ verdict: 'passed', completed: 10, rejected: 90, sourceBalance: '0.00', destinationBalance: '1000.00' });
  });
  it('reports unconfirmed HTTP responses as inconclusive', async () => {
    const f = setup();
    const promise = firstValueFrom(f.runner.run('run', f.reserve));
    f.requests[0].error(new Error('transport'));
    for (let i = 1; i < 100; i++) { f.requests[i].next(payments[i]); f.requests[i].complete(); }
    expect(await promise).toMatchObject({ verdict: 'inconclusive', completed: null });
  });
  it('fails when observed balances disagree despite the expected terminal counts', async () => {
    const f = setup(true, true);
    const promise = firstValueFrom(f.runner.run('run', f.reserve));
    for (let i = 0; i < 100; i++) { f.requests[i].next(payments[i]); f.requests[i].complete(); }
    expect(await promise).toMatchObject({ verdict: 'failed', completed: 10, rejected: 90, sourceBalance: '1.00' });
  });
});
