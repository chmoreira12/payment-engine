import { AsyncResult } from './async-processing';

export interface Distribution {
  readonly count: number;
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
}

// Nearest-rank percentiles, without mutating samples or inventing zeros.
export function distribution(values: readonly number[]): Distribution | null {
  if (!values.length || values.some(n => !Number.isFinite(n) || n < 0)) return null;
  const sorted = [...values].sort((a,b) => a-b);
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return { count: sorted.length, mean: sorted.reduce((a,b) => a+b, 0) / sorted.length,
    p50: percentile(.50), p95: percentile(.95), p99: percentile(.99), max: sorted[sorted.length - 1] };
}

export function measure(result: AsyncResult) {
  const accepted = result.attempts.filter(a => a.paymentId !== null);
  const unconfirmed = result.attempts.length - accepted.length;
  const rate = (count: number, ms: number | null) => ms !== null && ms > 0 ? count * 1000 / ms : null;
  // Acceptance-to-terminal projection timestamps, not broker-only or ledger-only latency.
  const projections = result.projections ?? [];
  const verified = result.verdict === 'passed' && projections.length === 100;
  const projection = verified ? distribution(projections.map(p => Date.parse(p.updatedAt) - Date.parse(p.createdAt))) : null;
  return { accepted: accepted.length, unconfirmed,
    unconfirmedPercent: result.attempts.length ? unconfirmed * 100 / result.attempts.length : null,
    http: distribution(accepted.map(a => a.elapsedMs)), projection,
    acceptanceRate: result.attempts.length ? rate(accepted.length, result.submissionMs) : null,
    completedRate: verified ? rate(projections.length, result.terminalMs) : null,
    terminalMs: verified ? result.terminalMs : null };
}
