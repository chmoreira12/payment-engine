import { distribution, measure } from './throughput-metrics';
import { AsyncResult } from './async-processing';

describe('throughput metrics', () => {
  it('uses nearest rank, preserves source ordering and calculates the mean', () => {
    const sample = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect(distribution(sample)).toEqual({ count: 100, mean: 50.5, p50: 50, p95: 95, p99: 99, max: 100 });
    expect(sample[0]).toBe(100);
    expect(distribution([])).toBeNull();
    expect(distribution([1, NaN])).toBeNull();
    expect(distribution([-1])).toBeNull();
  });
  it('does not report terminal throughput or projection percentile for inconclusive runs', () => {
    const result: AsyncResult = { verdict: 'inconclusive', message: '', paymentId: null, journalId: null,
      attempts: [{ number: 1, paymentId: 'id', elapsedMs: 10 }, { number: 2, paymentId: null, elapsedMs: 500 }],
      submissionMs: 500, terminalMs: null, samples: [] };
    expect(measure(result)).toMatchObject({ accepted: 1, unconfirmed: 1, unconfirmedPercent: 50,
      acceptanceRate: 2, completedRate: null, projection: null, http: { count: 1, max: 10 } });
    expect(measure({ ...result, submissionMs: 0 }).acceptanceRate).toBeNull();
  });
});
