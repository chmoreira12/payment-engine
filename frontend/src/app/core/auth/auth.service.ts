import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';
import { parseSession, Session } from './session';

interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly current = signal<Session | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly session = this.current.asReadonly();
  readonly authenticated = computed(() => this.current() !== null);
  readonly operator = computed(() => this.current()?.scopes.includes('operations') ?? false);

  login(username: string, password: string): Observable<Session> {
    return this.http.post<TokenResponse>('/payment-api/api/v1/auth/token', { username, password }).pipe(
      map(response => {
        if (response.tokenType !== 'Bearer') throw new Error('Unexpected token type');
        return parseSession(response.accessToken, response.expiresIn);
      }),
      tap(session => {
        this.clear();
        this.current.set(session);
        this.timer = setTimeout(() => this.clear(), Math.max(0, session.expiresAt - Date.now()));
      }),
    );
  }

  token(): string | null {
    const session = this.current();
    if (!session || session.expiresAt <= Date.now()) {
      if (session) this.clear();
      return null;
    }
    return session.token;
  }

  clear(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.current.set(null);
  }
}
