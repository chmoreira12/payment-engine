import { DEMO_A, DEMO_B, DraftStore, validAmount, validPayment } from './payment-draft';

describe('payment draft', () => {
  it('validates decimal strings and distinct accounts without floating point', () => {
    for (const value of ['1', '0.01', '99999999999999999.99']) expect(validAmount(value)).toBe(true);
    for (const value of ['0', '0.00', '-1', '1e3', '00.01', '1.001', '100000000000000000', '1,00']) expect(validAmount(value)).toBe(false);
    expect(validPayment({ sourceAccountId: DEMO_A, destinationAccountId: DEMO_A.toUpperCase(), amount: '1', currency: 'BRL' })).toBe(false);
  });

  it('restores the original payload and key only for the same subject', () => {
    const store = new DraftStore(sessionStorage, 'test-a');
    const other = new DraftStore(sessionStorage, 'test-b');
    const draft = { key: '00000000-0000-4000-8000-000000000003', body: {
      sourceAccountId: DEMO_A, destinationAccountId: DEMO_B, amount: '25.00', currency: 'BRL' as const,
    } };
    store.save(draft);
    expect(new DraftStore(sessionStorage, 'test-a').read()).toEqual(draft);
    expect(other.read()).toBeNull();
    store.clear();
    expect(store.read()).toBeNull();
  });
});
