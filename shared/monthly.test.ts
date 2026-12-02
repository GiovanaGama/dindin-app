import { describe, expect, it } from 'vitest';
import { amountFor } from './monthly';

const luz = [
  { month: '2026-10', amountCents: 18040 },
  { month: '2026-11', amountCents: 21233 },
];

describe('valor do mês', () => {
  it('usa o valor do mês quando preenchido', () => {
    expect(amountFor('2026-11', 15000, luz)).toEqual({ amountCents: 21233, source: 'month', fromMonth: '2026-11' });
  });
  it('mês sem valor repete o último anterior', () => {
    expect(amountFor('2027-01', 15000, luz)).toEqual({ amountCents: 21233, source: 'previous', fromMonth: '2026-11' });
  });
  it('antes de qualquer valor, usa o do cadastro', () => {
    expect(amountFor('2026-09', 15000, luz)).toEqual({ amountCents: 15000, source: 'default', fromMonth: null });
  });
});
