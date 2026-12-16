import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { parseSession } from './session';

function jwt(scope = 'payments operations', exp = Math.floor(Date.now() / 1000) + 900): string {
  return 'header.' + btoa(JSON.stringify({ sub: 'local-demo', scope, exp })).replace(/=+$/, '') + '.signature';
}

describe('session handling', () => {
  it('reads UI claims and bounds lifetime', () => {
    const now = Date.now();
    const result = parseSession(jwt(), 60, now);
    expect(result.subject).toBe('local-demo');
    expect(result.scopes).toEqual(['payments', 'operations']);
    expect(result.expiresAt).toBeLessThanOrEqual(now + 60000);
  });
  it('rejects expired and malformed tokens', () => {
    expect(() => parseSession(jwt('payments', 1), 900)).toThrow();
    expect(() => parseSession('bad-token', 900)).toThrow();
  });
  it('attaches bearer only to service paths and clears the session on logout', () => {
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
    ] });
    const auth = TestBed.inject(AuthService);
    const client = TestBed.inject(HttpClient);
    const http = TestBed.inject(HttpTestingController);
    const token = jwt();
    auth.login('local-demo', 'test-input').subscribe();
    const login = http.expectOne('/payment-api/api/v1/auth/token');
    expect(login.request.headers.has('Authorization')).toBe(false);
    login.flush({ accessToken: token, tokenType: 'Bearer', expiresIn: 900 });
    expect(auth.operator()).toBe(true);
    client.get('/ledger-api/api/v1/accounts').subscribe();
    const ledger = http.expectOne('/ledger-api/api/v1/accounts');
    expect(ledger.request.headers.get('Authorization')).toBe('Bearer ' + token);
    ledger.flush({});
    client.get('https://example.invalid/payment-api/api/v1/payments').subscribe();
    const external = http.expectOne('https://example.invalid/payment-api/api/v1/payments');
    expect(external.request.headers.has('Authorization')).toBe(false);
    external.flush({});
    auth.clear();
    expect(auth.token()).toBeNull();
    http.verify();
  });
});
