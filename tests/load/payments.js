import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';

const accepted = new Counter('confirmed_acceptances');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const options = {
  scenarios: {
    payments: { executor: 'shared-iterations', vus: 16, iterations: 1000, maxDuration: '120s' },
  },
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    confirmed_acceptances: ['count==1000'],
    iterations: ['count==1000'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(95)', 'p(99)'],
  discardResponseBodies: false,
};

export default function () {
  if (!__ENV.LOAD_TOKEN || !/^[0-9a-f]{32}$/.test(__ENV.LOAD_RUN_ID || '')) {
    exec.test.abort('Missing disposable run credentials');
  }
  const key = 'load-' + __ENV.LOAD_RUN_ID + '-' + exec.scenario.iterationInTest;
  const response = http.post('http://127.0.0.1:8080/payment-api/api/v1/payments',
    JSON.stringify({
      sourceAccountId: '44d56a27-c613-448d-8b31-95e4545d5dd9',
      destinationAccountId: 'ae6a2490-ef7f-4ec8-acaf-789322db9b6d',
      amount: '1.00', currency: 'BRL',
    }), {
      headers: { Authorization: 'Bearer ' + __ENV.LOAD_TOKEN,
        'Content-Type': 'application/json', 'Idempotency-Key': key },
      timeout: '20s', redirects: 0,
    });
  let id = '';
  try { id = response.json('id') || ''; } catch (_) { /* Invalid response fails check. */ }
  const ok = check(response, {
    'HTTP 202 with payment UUID': r => r.status === 202 && uuid.test(id),
  });
  if (ok) accepted.add(1);
}

export function handleSummary(data) {
  return { stdout: JSON.stringify(data) + '\n' };
}
