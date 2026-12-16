import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { LedgerPaymentSnapshot, OutboxEvent, PublicationState, Slice } from './models';

export type EventSource = 'request' | 'outcome';

export interface EventFilters {
  page?: number;
  size?: number;
  paymentId?: string;
  state?: PublicationState;
  from?: string;
  to?: string;
}

const BASE: Record<EventSource, string> = {
  request: '/payment-api/api/v1/operations/outbox',
  outcome: '/ledger-api/api/v1/operations/outbox',
};

@Injectable({ providedIn: 'root' })
export class EventApi {
  private readonly http = inject(HttpClient);

  list(source: EventSource, filters: EventFilters = {}): Observable<Slice<OutboxEvent>> {
    let params = new HttpParams().set('page', filters.page ?? 0).set('size', filters.size ?? 10);
    for (const key of ['paymentId', 'state', 'from', 'to'] as const) {
      const value = filters[key];
      if (value !== undefined) params = params.set(key, value);
    }
    return this.http.get<Slice<OutboxEvent>>(BASE[source], { params, timeout: 10000 });
  }

  find(source: EventSource, id: string): Observable<OutboxEvent> {
    return this.http.get<OutboxEvent>(BASE[source] + '/' + encodeURIComponent(id), { timeout: 10000 });
  }

  ledgerPayment(id: string): Observable<LedgerPaymentSnapshot> {
    return this.http.get<LedgerPaymentSnapshot>(
      '/ledger-api/api/v1/operations/ledger/payments/' + encodeURIComponent(id), { timeout: 10000 });
  }
}
