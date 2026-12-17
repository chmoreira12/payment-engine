import { displayLabel } from './display-label';

describe('Portuguese presentation labels', () => {
  it('translates known financial states and preserves unknown API values', () => {
    expect(displayLabel('COMPLETED')).toBe('Concluído');
    expect(displayLabel('RETRY_PENDING')).toBe('Aguardando nova tentativa');
    expect(displayLabel('INSUFFICIENT_FUNDS')).toBe('Saldo insuficiente');
    expect(displayLabel('DEBIT')).toBe('Débito');
    expect(displayLabel('PaymentRequested')).toBe('Pagamento solicitado');
    expect(displayLabel('unrecognized')).toBe('unrecognized');
  });
});
