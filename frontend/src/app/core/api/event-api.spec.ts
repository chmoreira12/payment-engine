import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { EventApi } from './event-api.service';

describe('EventApi', () => {
  it('reads separate service-owned event pages and authoritative ledger result', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(EventApi);
    const http = TestBed.inject(HttpTestingController);
    const id = '44d56a27-c613-448d-8b31-95e4545d5dd9';
    api.list('request', { paymentId: id, state: 'RETRY_PENDING', page: 1, size: 10,
      from: '2026-12-14T00:00:00Z', to: '2026-12-16T00:00:00Z' }).subscribe();
    const req = http.expectOne(r => r.url === '/payment-api/api/v1/operations/outbox');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('paymentId')).toBe(id);
    expect(req.request.params.get('state')).toBe('RETRY_PENDING');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('size')).toBe('10');
    expect(req.request.params.get('from')).toBe('2026-12-14T00:00:00Z');
    expect(req.request.params.get('to')).toBe('2026-12-16T00:00:00Z');
    req.flush({ items: [], page: 1, size: 10, hasNext: false });
    api.list('outcome', { paymentId: id }).subscribe();
    http.expectOne(r => r.url === '/ledger-api/api/v1/operations/outbox').flush({});
    api.find('request', id).subscribe();
    http.expectOne('/payment-api/api/v1/operations/outbox/' + id).flush({});
    api.find('outcome', id).subscribe();
    http.expectOne('/ledger-api/api/v1/operations/outbox/' + id).flush({});
    api.ledgerPayment(id).subscribe();
    http.expectOne('/ledger-api/api/v1/operations/ledger/payments/' + id).flush({});
    http.verify();
  });
});
