import { describe, expect, it } from 'vitest';
import { holderFor, splitBill, type CardFinal } from './card-holder';

// Itaú LATAM Pass: 1111 e 2222 são seus; 3333 e 4444 são de um familiar.
const itau: CardFinal[] = [
  { last4: '1111', holder: 'me' },
  { last4: '2222', holder: 'me' },
  { last4: '3333', holder: 'additional' },
  { last4: '4444', holder: 'additional' },
];

describe('adicional do cartão', () => {
  it('usa o dono de cada final', () => {
    expect(holderFor('1111', itau)).toBe('me');
    expect(holderFor('2222', itau)).toBe('me');
    expect(holderFor('3333', itau)).toBe('additional');
    expect(holderFor('4444', itau)).toBe('additional');
  });

  it('final novo num cartão com adicional vira pergunta', () => {
    expect(holderFor('1234', itau)).toBe('unknown');
    expect(holderFor(null, itau)).toBe('unknown');
  });

  it('cartão sem finais cadastrados é todo seu', () => {
    expect(holderFor('9193', [])).toBe('me');
    expect(holderFor(undefined, [])).toBe('me');
  });

  it('fatura mostra o total do banco e separa a parte do adicional', () => {
    const r = splitBill([
      { amountCents: 995, holder: 'me' }, // Uber
      { amountCents: 57699, holder: 'additional' }, // Praia Clube
      { amountCents: 18001, holder: 'additional' }, // Vivo
      { amountCents: 6690, holder: 'unknown' }, // ainda sem resposta: conta como sua
      { amountCents: -2000, holder: 'additional' }, // estorno do adicional
    ]);
    expect(r).toEqual({ totalCents: 81385, mineCents: 7685, additionalCents: 73700 });
  });
});
