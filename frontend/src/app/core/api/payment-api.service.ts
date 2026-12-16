import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { CreatePayment, Payment, PaymentPage, PaymentStatus, PaymentSummary } from './models';

export interface PaymentFilters {
  page?: number;
  size?: number;
  status?: PaymentStatus;
  accountId?: string;
  from?: string;
  to?: string;
}

const BASE = '/payment-api/api/v1';

@Injectable({ providedIn: 'root' })
export class PaymentApi {
  private readonly http = inject(HttpClient);

  labAvailability(): Observable<{ enabled: boolean }> {
    return this.http.get<{ enabled: boolean }>(BASE + '/operations/lab/availability', { timeout: 10000 });
  }

  summary(): Observable<PaymentSummary> {
    return this.http.get<PaymentSummary>(BASE + '/operations/payments/summary', { timeout: 10000 });
  }

  list(filters: PaymentFilters = {}): Observable<PaymentPage> {
    let params = new HttpParams().set('page', filters.page ?? 0).set('size', filters.size ?? 20);
    for (const key of ['status', 'accountId', 'from', 'to'] as const) {
      const value = filters[key];
      if (value !== undefined) params = params.set(key, value);
    }
    return this.http.get<PaymentPage>(BASE + '/payments', { params, timeout: 10000 });
  }

  create(body: CreatePayment, key: string): Observable<Payment> {
    return this.http.post<Payment>(BASE + '/payments', body, {
      headers: { 'Idempotency-Key': key }, timeout: 15000, observe: 'response',
    }).pipe(map(response => {
      const payment = response.body;
      if (response.status !== 202 || !payment?.id || !['PENDING', 'COMPLETED', 'REJECTED'].includes(payment.status)) {
        throw new Error('Payment acceptance not confirmed');
      }
      return payment;
    }));
  }

  find(id: string): Observable<Payment> {
    return this.http.get<Payment>(BASE + '/payments/' + encodeURIComponent(id), { timeout: 10000 });
  }
}
