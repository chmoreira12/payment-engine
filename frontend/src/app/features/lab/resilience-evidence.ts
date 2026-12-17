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
    id: 'broker', title: '05 / Recuperação do broker',
    interruption: 'Interromper o Kafka no ambiente Compose descartável e enviar um pagamento.',
    durableState: 'O pagamento permanece pendente; o registro de outbox é preservado, a publicação falha e não há lançamento contábil.',
    recovery: 'Reiniciar o broker com o mesmo volume; o relay publica o evento original e o pagamento é liquidado uma única vez.',
    logLines: [
      'PASS: actual broker outage preserves pending payment and unpublished event',
      'PASS: broker restart recovers original event and settles once',
    ],
    limitation: 'Recuperação de broker único, não failover entre brokers ou alta disponibilidade.',
    sourceUrl: source + 'payment_flow.py',
  },
  {
    id: 'payment-db', title: '06 / Recuperação do banco de pagamentos',
    interruption: 'Interromper o banco de pagamentos e tentar um envio autenticado.',
    durableState: 'Nenhum aceite persistido para a chave de teste após recuperar o banco.',
    recovery: 'Repetir com a mesma chave após a recuperação; uma identidade e um par de lançamentos são verificados.',
    logLines: [
      'PASS: payment database outage prevents durable acceptance; same key succeeds after recovery',
    ],
    limitation: 'Um timeout isolado não prova que a solicitação nunca foi confirmada no banco.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'ledger-db', title: '07 / Recuperação do banco contábil',
    interruption: 'Interromper o banco contábil até o consumidor esgotar as tentativas.',
    durableState: 'O evento original é isolado na DLT; a API mantém o pagamento pendente. Após a recuperação, verifica-se a ausência de registro processado ou lançamento para o pagamento.',
    recovery: 'Reprocessar o evento original somente no teste isolado após verificar o estado oficial; confirmar um lançamento e um resultado.',
    logLines: [
      'PASS: actual ledger DB outage quarantines original request without business rejection',
      'PASS: verified original DLT request replay after ledger DB recovery settles once',
    ],
    limitation: 'DLT não significa rejeição financeira. Não há demonstração de API geral de reprocessamento ou correção automática.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'consumer-crash', title: '08 / Falha do consumidor e reentrega',
    interruption: 'O executor exclusivo de teste interrompe a JVM após o commit contábil e antes do retorno do listener.',
    durableState: 'Um lançamento confirmado e um resultado não publicado são preservados; a API ainda indica pendência.',
    recovery: 'Observar tópico, partição e offset idênticos após reiniciar; verificar IDs originais, saldos inalterados e um único efeito financeiro.',
    logLines: [
      'PASS: JVM halted after real ledger commit and before listener return',
      'PASS: identical Kafka record redelivered after commit-window crash; no duplicate posting',
    ],
    limitation: 'Entrega pelo menos uma vez com deduplicação persistente, não entrega exatamente uma vez pelo Kafka.',
    sourceUrl: source + 'run_suite.py',
  },
  {
    id: 'processor-backlog', title: '09 / Indisponibilidade do processador e acúmulo',
    interruption: 'Interromper o processador e aceitar 20 pagamentos distintos com Kafka disponível.',
    durableState: '20 projeções pendentes e 20 marcadores de publicação de solicitação, nenhum registro processado ou lançamento da execução.',
    recovery: 'Reiniciar o processador; verificar 20 projeções concluídas, ambos os conjuntos de publicações, 20 pares de lançamentos e saldos conciliados.',
    logLines: [
      'PASS: asynchronous backlog: 20 accepted pending payments, 20 published request events, zero ledger effects while processor stopped',
      'PASS: asynchronous recovery: 20 completed projections, 20 request and 20 outcome publications, 20 journal pairs, reconciled balances 100.00/900.00; observation including processor restart 13981.7 ms',
    ],
    limitation: 'É um teste de um processo descartável controlado, não uma promessa de disponibilidade ou experimento ao vivo no navegador.',
    sourceUrl: source + 'run_suite.py',
  },
];
