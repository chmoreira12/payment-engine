// Monetary values are serialized decimal strings. Formatting must not round
// or coerce the full value to a JavaScript floating-point number.
export function formatBrl(amount: string): string {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) return '—';
  const [, sign, integer, fraction = ''] = match;
  return (sign ? '−' : '') + 'R$ ' + integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    + ',' + fraction.padEnd(2, '0');
}
