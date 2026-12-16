import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HealthApi, ProbeObservation } from './health-api.service';

describe('HealthApi', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  it('uses the existing anonymous health probes and records actual response time', () => {
    const api = TestBed.inject(HealthApi);
    const http = TestBed.inject(HttpTestingController);
    let result: ProbeObservation | undefined;
    api.probe('payment', 'health').subscribe(value => result = value);
    const request = http.expectOne('/payment-api/actuator/health');
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ status: 'UP' });
    expect(result).toMatchObject({ kind: 'reported', status: 'UP', httpStatus: 200 });
    expect(result!.elapsedMs).toBeGreaterThanOrEqual(0);
    api.probe('ledger', 'liveness').subscribe();
    http.expectOne('/ledger-api/actuator/health/liveness').flush({ status: 'UP' });
    http.verify();
  });

  it('distinguishes reported unready from a generic proxy 503 and a transport failure', () => {
    const api = TestBed.inject(HealthApi);
    const http = TestBed.inject(HttpTestingController);
    const results: ProbeObservation[] = [];
    const read = () => api.probe('ledger', 'readiness').subscribe(value => results.push(value));
    const path = '/ledger-api/actuator/health/readiness';
    read();
    http.expectOne(path).flush({ status: 'OUT_OF_SERVICE' }, { status: 503, statusText: 'Service Unavailable' });
    read();
    http.expectOne(path).flush('Bad gateway', { status: 503, statusText: 'Service Unavailable' });
    read();
    http.expectOne(path).error(new ProgressEvent('error'));
    expect(results[0]).toMatchObject({ kind: 'reported', status: 'OUT_OF_SERVICE', httpStatus: 503 });
    expect(results[1]).toMatchObject({ kind: 'unknown', status: null, httpStatus: 503 });
    expect(results[2]).toMatchObject({ kind: 'unreachable', status: null, httpStatus: null });
    http.verify();
  });

  it('never treats malformed success responses or unauthorized errors as healthy', () => {
    const api = TestBed.inject(HealthApi);
    const http = TestBed.inject(HttpTestingController);
    const results: ProbeObservation[] = [];
    api.probe('payment', 'health').subscribe(value => results.push(value));
    http.expectOne('/payment-api/actuator/health').flush({ message: 'not health' });
    api.probe('payment', 'health').subscribe(value => results.push(value));
    http.expectOne('/payment-api/actuator/health').flush({ status: 'UP' }, { status: 401, statusText: 'Unauthorized' });
    expect(results.map(result => result.kind)).toEqual(['unknown', 'unknown']);
    expect(results.every(result => result.status === null)).toBe(true);
    http.verify();
  });
});
