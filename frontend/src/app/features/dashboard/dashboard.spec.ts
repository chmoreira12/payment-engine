import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  it('uses real response contracts, handles a partial failure and refreshes without fake values', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const flush = (fail: boolean) => {
      http.expectOne('/payment-api/api/v1/operations/payments/summary').flush({
        completedPayments: 17, pendingPayments: 2, rejectedPayments: 3, stalePendingPayments: 1,
        unpublishedEvents: 2, deferredEvents: 1, oldestPendingAgeSeconds: 61,
      });
      const recon = http.expectOne('/ledger-api/api/v1/operations/ledger/reconciliation');
      if (fail) recon.flush({}, { status: 503, statusText: 'Unavailable' });
      else recon.flush({ consistent: false, accountCount: 3, balanceMismatchCount: 1,
        inconsistentPaymentCount: 0, totalDebits: '1000.00', totalCredits: '1000.00', totalBalance: '0.00' });
      http.expectOne(r => r.url === '/ledger-api/api/v1/accounts').flush({
        items: [{ id: 'a', name: 'Demo A', balance: '99999999999999999.99', active: true, currency: 'BRL' }],
        page: 0, size: 5, hasNext: false,
      });
      http.expectOne(r => r.url === '/payment-api/api/v1/payments').flush({
        items: [], totalElements: 0, totalPages: 0, page: 0, size: 5,
      });
    };
    expect(fixture.componentInstance.busy()).toBe(true);
    flush(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Conciliação contábil indisponível');
    expect(fixture.nativeElement.textContent).toContain('17');
    expect(fixture.nativeElement.textContent).toContain('R$ 99.999.999.999.999.999,99');
    expect(fixture.nativeElement.textContent).toContain('Nenhum pagamento para seu usuário');
    fixture.componentInstance.refresh();
    expect(fixture.componentInstance.summary()).toBeNull();
    flush(false);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Divergência detectada');
    expect(fixture.componentInstance.busy()).toBe(false);
    http.verify();
  });
});
