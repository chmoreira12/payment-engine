import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Account, LedgerReconciliation, Slice, StatementDirection, StatementEntry } from './models';

export interface StatementFilters {
  page?: number;
  size?: number;
  direction?: StatementDirection;
  from?: string;
  to?: string;
}

const BASE = '/ledger-api/api/v1';

@Injectable({ providedIn: 'root' })
export class LedgerApi {
  private readonly http = inject(HttpClient);

  accounts(page = 0, size = 20): Observable<Slice<Account>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<Slice<Account>>(BASE + '/accounts', { params, timeout: 10000 });
  }

  account(id: string): Observable<Account> {
    return this.http.get<Account>(BASE + '/accounts/' + encodeURIComponent(id), { timeout: 10000 });
  }

  statement(id: string, filters: StatementFilters = {}): Observable<Slice<StatementEntry>> {
    let params = new HttpParams().set('page', filters.page ?? 0).set('size', filters.size ?? 20);
    for (const key of ['direction', 'from', 'to'] as const) {
      const value = filters[key];
      if (value !== undefined) params = params.set(key, value);
    }
    return this.http.get<Slice<StatementEntry>>(BASE + '/accounts/' + encodeURIComponent(id) + '/statement',
      { params, timeout: 10000 });
  }

  reconciliation(): Observable<LedgerReconciliation> {
    return this.http.get<LedgerReconciliation>(BASE + '/operations/ledger/reconciliation', { timeout: 10000 });
  }
}
