import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Events } from './events';
import { OutboxEvent } from '../../core/api/models';

const request = '/payment-api/api/v1/operations/outbox';
const outcome = '/ledger-api/api/v1/operations/outbox';
const id = '44d56a27-c613-448d-8b31-95e4545d5dd9';
const other = 'ae6a2490-ef7f-4ec8-acaf-789322db9b6d';
const projection = '/payment-api/api/v1/payments/';
const ledger = '/ledger-api/api/v1/operations/ledger/payments/';
const time = '2026-12-15T12:00:00Z';
const event: OutboxEvent = {
  eventId: 'request-event', paymentId: id, eventType: 'PaymentRequested', topic: 'payments.requested.v1',
  eventKey: other, createdAt: time, publishedAt: time, failureCount: 3, nextAttemptAt: null, state: 'PUBLISHED',
};
const page = (items: OutboxEvent[] = [], hasNext = false) => ({ items, page: 0, size: 10, hasNext });

describe('Event Monitor', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  it('keeps independent pagination, filters and service errors', () => {
    const fixture = TestBed.createComponent(Events);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === request).flush(page([event], true));
    http.expectOne(r => r.url === outcome).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(view.panels[0].page()?.items).toEqual([event]);
    expect(view.panels[1].page()).toBeNull();
    expect(view.panels[1].error()).toContain('indisponíveis');
    view.load('request', 1);
    const next = http.expectOne(r => r.url === request);
    expect(next.request.params.get('page')).toBe('1');
    next.flush({ ...page(), page: 1 });
    http.expectNone(r => r.url === outcome);
    view.filters.setValue({ paymentId: id, state: 'RETRY_PENDING', from: '2026-12-14', to: '2026-12-16' });
    view.applyFilters();
    for (const url of [request, outcome]) {
      const query = http.expectOne(r => r.url === url);
      expect(query.request.params.get('paymentId')).toBe(id);
      expect(query.request.params.get('state')).toBe('RETRY_PENDING');
      expect(query.request.params.get('page')).toBe('0');
      expect(query.request.params.get('to')).toBe('2026-12-16T00:00:00Z');
      query.flush(page());
    }
    http.verify();
  });

  it('shows published request and retry history alongside pending projection and completed ledger', async () => {
    const fixture = TestBed.createComponent(Events);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === request).flush(page());
    http.expectOne(r => r.url === outcome).flush(page());
    view.inspect(id);
    const req = http.expectOne(r => r.url === request);
    expect(req.request.params.get('paymentId')).toBe(id);
    expect(req.request.params.has('state')).toBe(false);
    req.flush(page([event]));
    http.expectOne(r => r.url === outcome).flush(page([{ ...event, eventId: 'outcome-event', eventType: 'PaymentCompleted', topic: 'payments.outcomes.v1', eventKey: id }]));
    http.expectOne(projection + id).flush({ id, status: 'PENDING', amount: '25.00', updatedAt: time, journalId: null, reasonCode: null });
    http.expectOne(ledger + id).flush({ paymentId: id, status: 'COMPLETED', amount: '25.00', processedAt: time,
      journalId: 'journal-1', reasonCode: null, outcomeEventId: 'outcome-event', outcomePublishedAt: time });
    fixture.detectChanges();
    await fixture.whenStable();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Pagamento solicitado');
    expect(text).toContain('Pagamento concluído');
    expect(text).toContain('Pendente');
    expect(text).toContain('Concluído');
    expect(text).toContain('journal-1');
    expect(text).toContain('Falhas registradas');
    expect(view.investigating()).toBe(false);
    http.verify();
  });

  it('cancels superseded correlation and distinguishes absent ledger result from transport failure', async () => {
    const fixture = TestBed.createComponent(Events);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === request).flush(page());
    http.expectOne(r => r.url === outcome).flush(page());
    view.inspect('invalid');
    expect(view.correlationError()).toContain('UUID');
    http.expectNone(r => r.url === request);
    view.inspect(id);
    const old = [http.expectOne(r => r.url === request), http.expectOne(r => r.url === outcome),
      http.expectOne(projection + id), http.expectOne(ledger + id)];
    view.inspect(other);
    expect(old.every(r => r.cancelled)).toBe(true);
    http.expectOne(r => r.url === request).flush(page());
    http.expectOne(r => r.url === outcome).flush({}, { status: 503, statusText: 'Unavailable' });
    http.expectOne(projection + other).flush({}, { status: 404, statusText: 'Not Found' });
    http.expectOne(ledger + other).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(view.investigation()?.ledger.kind).toBe('not-found');
    expect(view.investigation()?.outcome.kind).toBe('unavailable');
    expect(fixture.nativeElement.textContent).toContain('não comprova rejeição');
    expect(fixture.nativeElement.textContent).toContain('não encontrado no escopo do seu usuário');
    http.verify();
  });
});
