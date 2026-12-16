import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { PaymentApi } from './payment-api.service';
import { LedgerApi } from './ledger-api.service';
import { formatBrl } from './money';

describe('typed service clients', () => {
  it('uses separate service prefixes, encoded filters and read-only endpoints', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const payment = TestBed.inject(PaymentApi);
    const ledger = TestBed.inject(LedgerApi);
    const http = TestBed.inject(HttpTestingController);
    payment.summary().subscribe();
    http.expectOne('/payment-api/api/v1/operations/payments/summary').flush({});
    payment.list({ page: 2, size: 5, status: 'PENDING', accountId: 'demo-id' }).subscribe();
    const history = http.expectOne(request => request.url === '/payment-api/api/v1/payments');
    expect(history.request.method).toBe('GET');
    expect(history.request.params.get('page')).toBe('2');
    expect(history.request.params.get('size')).toBe('5');
    expect(history.request.params.get('status')).toBe('PENDING');
    expect(history.request.params.get('accountId')).toBe('demo-id');
    history.flush({ items: [], totalElements: 0, totalPages: 0, page: 2, size: 5 });
    ledger.accounts(0, 5).subscribe();
    const accounts = http.expectOne(request => request.url === '/ledger-api/api/v1/accounts');
    expect(accounts.request.params.get('size')).toBe('5');
    accounts.flush({ items: [], page: 0, size: 5, hasNext: false });
    ledger.reconciliation().subscribe();
    http.expectOne('/ledger-api/api/v1/operations/ledger/reconciliation').flush({});
    http.verify();
  });

  it('reads account detail and parameterized journal statements from the ledger only', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const ledger = TestBed.inject(LedgerApi);
    const http = TestBed.inject(HttpTestingController);
    const id = '44d56a27-c613-448d-8b31-95e4545d5dd9';
    const path = '/ledger-api/api/v1/accounts/' + id;
    ledger.account(id).subscribe();
    const detail = http.expectOne(path);
    expect(detail.request.method).toBe('GET');
    detail.flush({ id, balance: '1000.00', name: 'Demo A', active: true, currency: 'BRL' });
    ledger.statement(id, { page: 2, size: 10, direction: 'DEBIT',
      from: '2026-12-14T00:00:00Z', to: '2026-12-16T00:00:00Z' }).subscribe();
    const statement = http.expectOne(request => request.url === path + '/statement');
    expect(statement.request.method).toBe('GET');
    expect(statement.request.params.get('page')).toBe('2');
    expect(statement.request.params.get('size')).toBe('10');
    expect(statement.request.params.get('direction')).toBe('DEBIT');
    expect(statement.request.params.get('from')).toBe('2026-12-14T00:00:00Z');
    expect(statement.request.params.get('to')).toBe('2026-12-16T00:00:00Z');
    statement.flush({ items: [], page: 2, size: 10, hasNext: false });
    http.verify();
  });

  it('submits an exact decimal string with the supplied idempotency key', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(PaymentApi);
    const http = TestBed.inject(HttpTestingController);
    const body = { sourceAccountId: 'a', destinationAccountId: 'b', amount: '99999999999999999.99', currency: 'BRL' as const };
    api.create(body, 'same-key').subscribe();
    const request = http.expectOne('/payment-api/api/v1/payments');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('same-key');
    expect(request.request.body).toEqual(body);
    request.flush({ id: 'payment-id', status: 'PENDING' }, { status: 202, statusText: 'Accepted' });
    http.verify();
  });

  it('formats large monetary strings without losing a cent', () => {
    expect(formatBrl('99999999999999999.99')).toBe('R$ 99.999.999.999.999.999,99');
    expect(formatBrl('-1000.00')).toBe('−R$ 1.000,00');
    expect(formatBrl('0')).toBe('R$ 0,00');
    expect(formatBrl('1e6')).toBe('—');
  });
});
