// Curated, immutable historical evidence from the completed E2E #24 job.
// These are not live service health observations or a new experiment execution.
export const EVIDENCE_RUN = {
  number: 24,
  id: '49795786319',
  jobId: '153414747805',
  commit: '87fd1399c73971fbc970f4a8e3bf5b3e2d523c5b',
  date: '2026-12-16',
  url: 'https://github.com/chmoreira12/payment-engine/actions/runs/49795786319/job/153414747805',
  sourceUrl: 'https://github.com/chmoreira12/payment-engine/blob/87fd1399c73971fbc970f4a8e3bf5b3e2d523c5b/tests/e2e/run_suite.py',
} as const;

export interface ResilienceEvidence {
  readonly id: string;
  readonly title: string;
  readonly interruption: string;
  readonly durableState: string;
  readonly recovery: string;
  readonly logLines: readonly string[];
  readonly limitation: string;
  readonly sourceUrl: string;
}

const source = 'https://github.com/chmoreira12/payment-engine/blob/' + EVIDENCE_RUN.commit + '/tests/e2e/';

export const RESILIENCE_EVIDENCE: readonly ResilienceEvidence[] = [
  {
    id: 'broker', title: '05 / Broker recovery',
    interruption: 'Stop Kafka in the disposable Compose stack, then submit a payment.',
    durableState: 'Payment remains pending; request outbox row is retained, publication fails and no ledger posting occurs.',
    recovery: 'Restart the same broker volume; the relay publishes the original event and the payment settles once.',
    logLines: [
      'PASS: actual broker outage preserves pending payment and unpublished event',
      'PASS: broker restart recovers original event and settles once',
    ],
    limitation: 'Single-broker recovery, not multi-broker failover or high availability.',
    sourceUrl: source + 'payment_flow.py',
  },
  {
    id: 'payment-db', title: '06 / Payment database recovery',
    interruption: 'Stop the payments database and attempt an authenticated submission.',
    durableState: 'No durable acceptance for the test key after database recovery.',
    recovery: 'Retry the same key after recovery; one payment identity and one journal pair are verified.',
    logLines: [
      'PASS: payment database outage prevents durable acceptance; same key succeeds after recovery',
    ],
    limitation: 'A timeout alone does not prove that a request was never committed.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'ledger-db', title: '07 / Ledger database recovery',
    interruption: 'Stop the ledger database until the request consumer exhausts retries.',
    durableState: 'Original event is quarantined in the DLT; API remains pending. After recovery, verify no processed record or posting for the payment.',
    recovery: 'Replay the original event only in the isolated test after checking authoritative state; verify one journal and one outcome.',
    logLines: [
      'PASS: actual ledger DB outage quarantines original request without business rejection',
      'PASS: verified original DLT request replay after ledger DB recovery settles once',
    ],
    limitation: 'DLT is not a financial rejection. No general replay API or automatic repair is demonstrated.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'consumer-crash', title: '08 / Consumer crash & redelivery',
    interruption: 'Test-only launcher halts the JVM after the ledger transaction commits and before listener return.',
    durableState: 'One committed journal and unpublished outcome survive; Payment API is still pending.',
    recovery: 'Observe identical topic, partition and offset on restart; verify original journal and outcome IDs, unchanged balances and one financial effect.',
    logLines: [
      'PASS: JVM halted after real ledger commit and before listener return',
      'PASS: identical Kafka record redelivered after commit-window crash; no duplicate posting',
    ],
    limitation: 'At-least-once delivery with durable deduplication, not exactly-once Kafka delivery.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'processor-backlog', title: '09 / Processor downtime & backlog',
    interruption: 'Stop the processor and accept 20 distinct payments while Kafka remains available.',
    durableState: '20 pending projections and 20 published request markers, zero processed ledger records or postings for the run.',
    recovery: 'Restart the processor; verify 20 completed projections, both publication sets, 20 journal pairs and reconciled balances.',
    logLines: [
      'PASS: asynchronous backlog: 20 accepted pending payments, 20 published request events, zero ledger effects while processor stopped',
      'PASS: asynchronous recovery: 20 completed projections, 20 request and 20 outcome publications, 20 journal pairs, reconciled balances 100.00/900.00; observation including processor restart 13981.7 ms',
    ],
    limitation: 'This is a test of an owned disposable process, not an availability promise or a live browser experiment.',
    sourceUrl: source + 'run_suite.py',
  },
];
