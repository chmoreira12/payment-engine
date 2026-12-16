import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth/auth.service';
import { Transactions } from './transactions';
import { DEMO_A, DEMO_B, DraftStore } from './payment-draft';
import { Payment } from '../../core/api/models';

const subject = 'test-transactions';
const path = '/payment-api/api/v1/payments';
const completed: Payment = {
  id: '00000000-0000-4000-8000-000000000005', sourceAccountId: DEMO_A, destinationAccountId: DEMO_B,
  amount: '25.00', currency: 'BRL', status: 'COMPLETED', createdAt: '2026-12-15T12:00:00Z',
  updatedAt: '2026-12-15T12:00:01Z', journalId: 'journal-id', reasonCode: null,
};

describe('Transactions', () => {
  beforeEach(() => {
    new DraftStore(sessionStorage, subject).clear();
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { session: () => ({ subject }), token: () => 'test-token' } },
    ] });
  });
  afterEach(() => new DraftStore(sessionStorage, subject).clear());

  it('keeps the original key and exact body after an ambiguous failure and recreation', () => {
    const http = TestBed.inject(HttpTestingController);
    const emptyHistory = () => http.expectOne(r => r.url === path && r.method === 'GET')
      .flush({ items: [], page: 0, size: 10, totalPages: 0, totalElements: 0 });
    const fixture = TestBed.createComponent(Transactions);
    emptyHistory();
    const view = fixture.componentInstance;
    view.form.controls.amount.setValue('25.00');
    view.submit();
    view.submit();
    const first = http.expectOne(r => r.url === path && r.method === 'POST');
    const key = first.request.headers.get('Idempotency-Key');
    const body = first.request.body;
    expect(key).toBeTruthy();
    expect(body.amount).toBe('25.00');
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(view.draft()?.key).toBe(key);
    expect(view.form.disabled).toBe(true);
    fixture.destroy();

    const recreated = TestBed.createComponent(Transactions);
    emptyHistory();
    expect(recreated.componentInstance.draft()?.key).toBe(key);
    recreated.componentInstance.submit();
    const retry = http.expectOne(r => r.url === path && r.method === 'POST');
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    expect(retry.request.body).toEqual(body);
    retry.flush(completed, { status: 202, statusText: 'Accepted' });
    emptyHistory();
    expect(recreated.componentInstance.selected()?.status).toBe('COMPLETED');
    expect(recreated.componentInstance.draft()).toBeNull();
    expect(new DraftStore(sessionStorage, subject).read()).toBeNull();
    http.verify();
  });

  it('does not submit invalid amounts and applies bounded server filters', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Transactions);
    http.expectOne(r => r.url === path).flush({ items: [], page: 0, size: 10, totalPages: 0, totalElements: 0 });
    const view = fixture.componentInstance;
    view.form.controls.amount.setValue('0.00');
    view.submit();
    http.expectNone(r => r.method === 'POST');
    expect(view.submissionError()).toContain('positive decimal');
    view.filters.setValue({ status: 'COMPLETED', accountId: DEMO_A, from: '2026-12-14', to: '2026-12-16' });
    view.applyFilters();
    const query = http.expectOne(r => r.url === path);
    expect(query.request.params.get('status')).toBe('COMPLETED');
    expect(query.request.params.get('from')).toBe('2026-12-14T00:00:00Z');
    expect(query.request.params.get('to')).toBe('2026-12-16T00:00:00Z');
    expect(query.request.params.get('size')).toBe('10');
    query.flush({ items: [completed], page: 0, size: 10, totalPages: 1, totalElements: 1 });
    view.select(completed);
    expect(view.selected()?.journalId).toBe('journal-id');
    expect(view.watching()).toBe(false);
    http.verify();
  });

  it('stops the bounded watcher when a terminal result arrives', async () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Transactions);
    http.expectOne(r => r.url === path).flush({ items: [], page: 0, size: 10, totalPages: 0, totalElements: 0 });
    const view = fixture.componentInstance;
    view.select({ ...completed, status: 'PENDING', journalId: null });
    await new Promise(resolve => setTimeout(resolve, 20));
    http.expectOne(path + '/' + completed.id).flush(completed);
    http.expectOne(r => r.url === path).flush({ items: [completed], page: 0, size: 10, totalPages: 1, totalElements: 1 });
    expect(view.selected()?.status).toBe('COMPLETED');
    expect(view.watching()).toBe(false);
    http.verify();
  });
});
