import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Account, LedgerReconciliation, Slice } from './models';

const BASE = '/ledger-api/api/v1';

@Injectable({ providedIn: 'root' })
export class LedgerApi {
  private readonly http = inject(HttpClient);

  accounts(page = 0, size = 20): Observable<Slice<Account>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<Slice<Account>>(BASE + '/accounts', { params, timeout: 10000 });
  }

  reconciliation(): Observable<LedgerReconciliation> {
    return this.http.get<LedgerReconciliation>(BASE + '/operations/ledger/reconciliation', { timeout: 10000 });
  }
}
