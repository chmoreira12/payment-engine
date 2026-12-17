// Presentation only: preserve API values, filter values and persisted identities.
const labels: Readonly<Record<string, string>> = {
  PENDING: 'Pendente', COMPLETED: 'Concluído', REJECTED: 'Rejeitado',
  RETRY_PENDING: 'Aguardando nova tentativa', PUBLISHED: 'Publicado',
  DEBIT: 'Débito', CREDIT: 'Crédito', OPENING: 'Abertura', PAYMENT: 'Pagamento',
  PaymentRequested: 'Pagamento solicitado', PaymentCompleted: 'Pagamento concluído',
  PaymentRejected: 'Pagamento rejeitado',
  ACCOUNT_NOT_FOUND: 'Conta não encontrada', ACCOUNT_INACTIVE: 'Conta inativa',
  CURRENCY_MISMATCH: 'Moeda incompatível', INSUFFICIENT_FUNDS: 'Saldo insuficiente',
  BALANCE_LIMIT_EXCEEDED: 'Limite de saldo excedido', ACCOUNT_NOT_ELIGIBLE: 'Conta não elegível',
  'Demo account A': 'Conta de demonstração A', 'Demo account B': 'Conta de demonstração B',
  UP: 'Disponível', DOWN: 'Indisponível', OUT_OF_SERVICE: 'Fora de serviço', UNKNOWN: 'Desconhecido',
  passed: 'Aprovado', failed: 'Falhou', inconclusive: 'Inconclusivo', blocked: 'Bloqueado',
};
export function displayLabel(value: string): string {
  return Object.prototype.hasOwnProperty.call(labels, value) ? labels[value] : value;
}
