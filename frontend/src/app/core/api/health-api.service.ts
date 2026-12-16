import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, defer, map, Observable, of } from 'rxjs';

export type ServiceName = 'payment' | 'ledger';
export type ProbeName = 'health' | 'liveness' | 'readiness';
export type ReportedStatus = 'UP' | 'DOWN' | 'OUT_OF_SERVICE' | 'UNKNOWN';
export type ProbeObservation = {
  readonly kind: 'reported' | 'unreachable' | 'unknown';
  readonly status: ReportedStatus | null;
  readonly httpStatus: number | null;
  readonly elapsedMs: number;
};

const BASE: Record<ServiceName, string> = {
  payment: '/payment-api/actuator/health',
  ledger: '/ledger-api/actuator/health',
};

function reportedStatus(body: unknown): ReportedStatus | null {
  if (typeof body !== 'object' || body === null || !('status' in body)) return null;
  const status = body.status;
  return status === 'UP' || status === 'DOWN' || status === 'OUT_OF_SERVICE' || status === 'UNKNOWN'
    ? status : null;
}

@Injectable({ providedIn: 'root' })
export class HealthApi {
  private readonly http = inject(HttpClient);

  probe(service: ServiceName, probe: ProbeName): Observable<ProbeObservation> {
    const path = BASE[service] + (probe === 'health' ? '' : '/' + probe);
    return defer(() => {
      const start = performance.now();
      const elapsed = () => Math.max(0, Math.round(performance.now() - start));
      return this.http.get<unknown>(path, { observe: 'response', timeout: 5000 }).pipe(
        map(response => {
          const status = reportedStatus(response.body);
          return { kind: status ? 'reported' : 'unknown', status,
            httpStatus: response.status, elapsedMs: elapsed() } as ProbeObservation;
        }),
        catchError((error: unknown) => {
          const httpStatus = error instanceof HttpErrorResponse ? error.status : 0;
          // Actuator returns 503 with a structured DOWN or OUT_OF_SERVICE status.
          // A generic proxy failure must not be mistaken for a service health report.
          const status = error instanceof HttpErrorResponse && httpStatus === 503
            ? reportedStatus(error.error) : null;
          const reported = status === 'DOWN' || status === 'OUT_OF_SERVICE';
          return of({
            kind: reported ? 'reported' : httpStatus === 0 ? 'unreachable' : 'unknown',
            status: reported ? status : null,
            httpStatus: httpStatus || null, elapsedMs: elapsed(),
          } as ProbeObservation);
        }),
      );
    });
  }
}
