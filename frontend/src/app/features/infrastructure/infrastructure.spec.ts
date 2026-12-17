import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Infrastructure } from './infrastructure';

const summary = '/payment-api/api/v1/operations/payments/summary';
const reconciliation = '/ledger-api/api/v1/operations/ledger/reconciliation';
const payment = '/payment-api/actuator/health';
const ledger = '/ledger-api/actuator/health';

describe('Infrastructure', () => {
  beforeEach(() => TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  }));

  it('renders independently observed health, unready and unknown states without fabricated metrics', async () => {
    const fixture = TestBed.createComponent(Infrastructure);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    expect(view.busy()).toBe(true);
    http.expectOne(payment).flush({ status: 'UP' });
    http.expectOne(payment + '/liveness').flush({ status: 'UP' });
    http.expectOne(payment + '/readiness').flush({ status: 'OUT_OF_SERVICE' }, { status: 503, statusText: 'Unavailable' });
    http.expectOne(ledger).flush('Bad gateway', { status: 502, statusText: 'Bad Gateway' });
    http.expectOne(ledger + '/liveness').error(new ProgressEvent('error'));
    http.expectOne(ledger + '/readiness').flush({ status: 'UP' });
    http.expectOne(summary).flush({ pendingPayments: 4, stalePendingPayments: 2,
      unpublishedEvents: 3, deferredEvents: 1, oldestPendingAgeSeconds: 90 });
    http.expectOne(reconciliation).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    await fixture.whenStable();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Fora de serviço');
    expect(text).toContain('NÃO VERIFICADO');
    expect(text).toContain('SEM RESPOSTA');
    expect(text).toContain('90 s');
    expect(text).toContain('Conciliação contábil indisponível');
    expect(text).not.toContain('Conciliação consistente');
    expect(view.busy()).toBe(false);
    expect(view.refreshedAt()).not.toBeNull();
    http.verify();
  });

  it('bounds refresh to one batch and replaces old results instead of retaining stale health', () => {
    const fixture = TestBed.createComponent(Infrastructure);
    const view = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const flush = () => {
      for (const path of [payment, ledger]) {
        for (const suffix of ['', '/liveness', '/readiness']) http.expectOne(path + suffix).flush({ status: 'UP' });
      }
      http.expectOne(summary).flush({ pendingPayments: 0 });
      http.expectOne(reconciliation).flush({ consistent: false, accountCount: 3, balanceMismatchCount: 1 });
    };
    view.refresh();
    flush();
    expect(view.snapshots()?.length).toBe(2);
    expect(view.reconciliation()).toMatchObject({ ok: true, value: { consistent: false } });
    view.refresh();
    expect(view.snapshots()).toBeNull();
    expect(view.summary()).toBeNull();
    expect(view.refreshedAt()).toBeNull();
    flush();
    expect(view.busy()).toBe(false);
    http.verify();
  });
});
