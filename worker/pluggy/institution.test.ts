import { describe, expect, it } from 'vitest';
import { institutionFrom } from './institution';

// Nomes reais das contas vindas da Pluggy em 27/11/2026.
describe('nome do banco no Meu Pluggy', () => {
  const casos: [string, { name: string; type: string }[], string, string][] = [
    ['Nubank', [{ name: 'Nu Pagamentos S.A. - Instituição de Pagamento', type: 'BANK' }, { name: 'gold', type: 'CREDIT' }], 'Nubank', 'nubank'],
    ['Mercado Pago', [{ name: 'Mercado Pago', type: 'BANK' }, { name: 'Mercado Pago', type: 'CREDIT' }], 'Mercado Pago', 'mercadopago'],
    ['Itaú', [{ name: 'itau', type: 'BANK' }, { name: 'LATAM PASS ITAU MASTERCARD BLACK', type: 'CREDIT' }], 'Itaú', 'itau'],
    ['Inter', [{ name: 'BANCO INTER', type: 'BANK' }, { name: 'PLATINUM PRIME DUO', type: 'CREDIT' }], 'Inter', 'inter'],
    ['BB', [{ name: 'BANCO DO BRASIL S/A', type: 'BANK' }, { name: 'OUROCARD VISA GOLD', type: 'CREDIT' }], 'Banco do Brasil', 'bb'],
  ];
  for (const [rotulo, contas, name, slug] of casos) {
    it(rotulo, () => expect(institutionFrom('MeuPluggy', contas)).toEqual({ name, slug }));
  }

  it('acha o banco pelo cartão quando não há conta corrente', () => {
    expect(institutionFrom('MeuPluggy', [{ name: 'OUROCARD VISA GOLD', type: 'CREDIT' }]).slug).toBe('bb');
  });

  it('usa o conector quando não é o Meu Pluggy', () => {
    expect(institutionFrom('Itaú', [])).toEqual({ name: 'Itaú', slug: 'itau' });
    expect(institutionFrom('Banco Exemplo', [])).toEqual({ name: 'Banco Exemplo', slug: 'bancoexemplo' });
  });

  it('sem pista nenhuma', () => {
    expect(institutionFrom('MeuPluggy', [])).toEqual({ name: 'Banco', slug: 'banco' });
  });
});
