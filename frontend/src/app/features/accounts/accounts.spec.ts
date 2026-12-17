import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Accounts } from './accounts';
import { Account, StatementEntry } from '../../core/api/models';

const base = '/ledger-api/api/v1/accounts';
const a: Account = { id: 'a', name: 'Demo A', active: true, currency: 'BRL', balance: '875.00' };
const b: Account = { id: 'b', name: 'Demo B', active: true, currency: 'BRL', balance: '125.00' };
const entry: StatementEntry = {
  journalId: 'journal-1', paymentId: 'payment-1', kind: 'PAYMENT', direction: 'DEBIT',
  counterpartyAccountId: b.id, amount: '125.00', currency: 'BRL', createdAt: '2026-12-15T12:00:00Z',
};

describe('Accounts & ledger', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  it('reads real balances, filters journal entries and paginates without calculating a balance', async () => {
    const fixture = TestBed.createComponent(Accounts);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === base).flush({ items: [a, b], page: 0, size: 10, hasNext: false });
    view.select(a.id);
    http.expectOne(base + '/a').flush(a);
    http.expectOne(r => r.url === base + '/a/statement').flush({ items: [entry], page: 0, size: 10, hasNext: true });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('R$ 875,00');
    expect(fixture.nativeElement.textContent).toContain('journal-1');
    expect(fixture.nativeElement.textContent).toContain('− R$ 125,00');
    view.filters.setValue({ direction: 'DEBIT', from: '2026-12-14', to: '2026-12-16' });
    view.applyFilters();
    const filtered = http.expectOne(r => r.url === base + '/a/statement');
    expect(filtered.request.params.get('direction')).toBe('DEBIT');
    expect(filtered.request.params.get('from')).toBe('2026-12-14T00:00:00Z');
    expect(filtered.request.params.get('to')).toBe('2026-12-16T00:00:00Z');
    filtered.flush({ items: [entry], page: 0, size: 10, hasNext: true });
    view.loadStatement(1);
    const next = http.expectOne(r => r.url === base + '/a/statement');
    expect(next.request.params.get('page')).toBe('1');
    expect(next.request.params.get('direction')).toBe('DEBIT');
    next.flush({ items: [], page: 1, size: 10, hasNext: false });
    expect(view.detail()?.balance).toBe('875.00');
    http.verify();
  });

  it('cancels old account requests and keeps failure separate from an empty or zero balance', async () => {
    const fixture = TestBed.createComponent(Accounts);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === base).flush({ items: [a, b], page: 0, size: 10, hasNext: false });
    view.select(a.id);
    const oldDetail = http.expectOne(base + '/a');
    const oldStatement = http.expectOne(r => r.url === base + '/a/statement');
    view.select(b.id);
    expect(oldDetail.cancelled).toBe(true);
    expect(oldStatement.cancelled).toBe(true);
    http.expectOne(base + '/b').flush({}, { status: 503, statusText: 'Unavailable' });
    http.expectOne(r => r.url === base + '/b/statement').flush({ items: [], page: 0, size: 10, hasNext: false });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(view.detail()).toBeNull();
    expect(view.statement()?.items).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Saldo da conta selecionada indisponível');
    expect(fixture.nativeElement.textContent).toContain('Nenhum lançamento corresponde');
    expect(fixture.nativeElement.textContent).not.toContain('R$ 0,00');
    http.verify();
  });

  it('refreshes independent snapshots and rejects a reversed date range', () => {
    const fixture = TestBed.createComponent(Accounts);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url === base).flush({ items: [a], page: 0, size: 10, hasNext: true });
    view.select(a.id);
    http.expectOne(base + '/a').flush(a);
    http.expectOne(r => r.url === base + '/a/statement').flush({ items: [entry], page: 0, size: 10, hasNext: false });
    view.filters.setValue({ direction: 'CREDIT', from: '2026-12-16', to: '2026-12-15' });
    view.applyFilters();
    expect(view.filterError()).toContain('data final');
    http.expectNone(r => r.url.endsWith('/statement'));
    view.refresh();
    expect(view.detail()).toBeNull();
    expect(view.statement()).toBeNull();
    http.expectOne(r => r.url === base).flush({}, { status: 503, statusText: 'Unavailable' });
    http.expectOne(base + '/a').flush({ ...a, balance: '750.00' });
    http.expectOne(r => r.url === base + '/a/statement').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(view.accountsError()).toContain('indisponíveis');
    expect(view.detail()?.balance).toBe('750.00');
    expect(view.statementError()).toContain('indisponível');
    http.verify();
  });
});
