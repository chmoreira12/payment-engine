export interface Session {
  readonly token: string;
  readonly subject: string;
  readonly scopes: readonly string[];
  readonly expiresAt: number;
}

export function parseSession(token: string, expiresIn: number, now = Date.now()): Session {
  const parts = token.split('.');
  if (parts.length !== 3 || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('Invalid token response');
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const payload: unknown = JSON.parse(new TextDecoder().decode(
    Uint8Array.from(atob(base64), char => char.charCodeAt(0)),
  ));
  if (typeof payload !== 'object' || payload === null) throw new Error('Invalid token claims');
  const claims = payload as Record<string, unknown>;
  const subject = claims['sub'];
  const scope = claims['scope'];
  const exp = claims['exp'];
  if (typeof subject !== 'string' || !subject || typeof scope !== 'string'
      || typeof exp !== 'number' || !Number.isFinite(exp)) {
    throw new Error('Invalid token claims');
  }
  const expiresAt = Math.min(exp * 1000, now + expiresIn * 1000);
  if (expiresAt <= now) throw new Error('Expired token');
  // Decoded claims drive UI only. Both backends independently verify signatures and permissions.
  return { token, subject, scopes: scope.split(/\s+/).filter(Boolean), expiresAt };
}
