import { describe, expect, it } from 'vitest';
import { brDate, categoryFor, kindForAccount, mapAccountTx, mapCardTx, type PluggyTx } from './map';

const itauFinals = [
  { last4: '1111', holder: 'me' as const },
  { last4: '2222', holder: 'me' as const },
  { last4: '3333', holder: 'additional' as const },
  { last4: '4444', holder: 'additional' as const },
];

const card = (o: Partial<PluggyTx>): PluggyTx => ({
  id: 'x',
  description: 'COMPRA',
  amount: 10,
  date: '2026-11-22T15:08:24.000Z',
  type: 'DEBIT',
  operationType: 'PAGAMENTO',
  status: 'POSTED',
  ...o,
});

describe('data em Brasília', () => {
  it('compra de madrugada (UTC) cai no dia anterior', () => {
    expect(brDate('2026-11-22T02:10:00.000Z')).toBe('2026-11-21');
    expect(brDate('2026-11-22T15:08:24.000Z')).toBe('2026-11-22');
  });
});

describe('cartão', () => {
  it('compra em dólar usa o valor em reais do banco e guarda o original', () => {
    const m = mapCardTx(card({ description: 'ANTHROPIC ANTHROPIC.COM CA', amount: 5, amountInAccountCurrency: 30.62, currencyCode: 'USD' }), 'bb', []);
    expect(m).toMatchObject({ amountCents: 3062, currencyCode: 'USD', amountOriginalCents: 500 });
    const estorno = mapCardTx(card({ amount: -5, amountInAccountCurrency: 30.62, currencyCode: 'USD', type: 'CREDIT' }), 'bb', []);
    expect(estorno.amountCents).toBe(-3062);
    expect(mapCardTx(card({ amount: 10, currencyCode: 'BRL' }), 'bb', [])).toMatchObject({ amountCents: 1000, currencyCode: null });
  });

  it('parcela usa os dados do banco: número, total e mês da fatura', () => {
    const t = mapCardTx(
      card({
        description: 'RD SAUDE ONLI PARC 01/02 SAO PAULO   BR',
        amount: 176.66,
        categoryId: '18020000',
        status: 'PENDING',
        creditCardMetadata: {
          cardNumber: '9193',
          purchaseDate: '2026-11-22T15:08:24.000Z',
          totalInstallments: 2,
          installmentNumber: 1,
          billForecastDate: '2027-01',
        },
      }),
      'bb',
      [],
    );
    expect(t).toMatchObject({
      kind: 'expense',
      amountCents: 17666,
      billReference: '2027-01',
      installmentTotal: 2,
      installmentNumber: 1,
      categoryId: 'farmacia',
      holder: 'me',
      pending: true,
      needsReview: false,
    });
  });

  it('as parcelas da mesma compra ficam ligadas', () => {
    const base = { cardNumber: '1111', purchaseDate: '2026-08-08T03:06:22.000Z', totalInstallments: 21 };
    const p4 = mapCardTx(card({ description: 'LOJA X PARC 04/21', creditCardMetadata: { ...base, installmentNumber: 4 } }), 'itau', itauFinals);
    const p5 = mapCardTx(card({ description: 'LOJA X PARC 05/21', creditCardMetadata: { ...base, installmentNumber: 5 } }), 'itau', itauFinals);
    expect(p4.installmentGroup).not.toBeNull();
    expect(p4.installmentGroup).toBe(p5.installmentGroup);
  });

  it('parcela grudada na descrição (Itaú) também liga', () => {
    const base = { cardNumber: '1111', purchaseDate: '2026-11-26T10:00:00Z', totalInstallments: 8 };
    const a = mapCardTx(card({ description: 'VIVO MN LJ MN15UBE01/08', creditCardMetadata: { ...base, installmentNumber: 1 } }), 'itau', itauFinals);
    const b = mapCardTx(card({ description: 'VIVO MN LJ MN15UBE02/08', creditCardMetadata: { ...base, installmentNumber: 2 } }), 'itau', itauFinals);
    expect(a.installmentGroup).toBe(b.installmentGroup);
  });

  it('pagamento de fatura não é gasto', () => {
    const t = mapCardTx(card({ amount: -1318.51, type: 'CREDIT', operationType: 'PAGAMENTO_FATURA' }), 'bb', []);
    expect(t).toMatchObject({ kind: 'bill_payment', amountCents: -131851, categoryId: null, needsReview: false });
  });

  it('pagamento de fatura do Inter e do Itaú (sem PAGAMENTO_FATURA)', () => {
    const inter = mapCardTx(card({ amount: -4957.06, type: 'CREDIT', categoryId: '05060000', description: 'PAGTO DEBITO AUTOMATICO' }), 'inter', []);
    const itau = mapCardTx(
      card({ amount: -7760.99, type: 'CREDIT', operationType: 'OUTROS', categoryId: '05000000', description: 'PAGAMENTO COM SALDO', creditCardMetadata: { cardNumber: '4444' } }),
      'itau',
      itauFinals,
    );
    expect(inter.kind).toBe('bill_payment');
    expect(itau).toMatchObject({ kind: 'bill_payment', holder: null });
  });

  it('cancelamento de compra do adicional sai da parte dela', () => {
    const t = mapCardTx(
      card({ amount: -103.12, type: 'CREDIT', operationType: 'OUTROS', categoryId: '08000000', description: 'CANC PARCELA SEM J01/12', creditCardMetadata: { cardNumber: '3333' } }),
      'itau',
      itauFinals,
    );
    expect(t).toMatchObject({ kind: 'refund', holder: 'additional', amountCents: -10312 });
  });

  it('estorno fica negativo e mantém a categoria', () => {
    const t = mapCardTx(card({ amount: -49.9, type: 'CREDIT', operationType: 'ESTORNO', categoryId: '08040000' }), 'mercadopago', []);
    expect(t).toMatchObject({ kind: 'refund', amountCents: -4990, categoryId: 'roupas' });
  });

  it('IOF vai para Impostos', () => {
    expect(mapCardTx(card({ categoryId: '15030000' }), 'itau', itauFinals).categoryId).toBe('impostos');
  });

  it('compra do adicional é marcada como adicional', () => {
    const t = mapCardTx(card({ categoryId: '07010000', creditCardMetadata: { cardNumber: '4444' } }), 'itau', itauFinals);
    expect(t.holder).toBe('additional');
  });

  it('final desconhecido ou categoria vaga vão para Revisar', () => {
    expect(mapCardTx(card({ categoryId: '10000000', creditCardMetadata: { cardNumber: '0001' } }), 'itau', itauFinals).needsReview).toBe(true);
    expect(mapCardTx(card({ categoryId: '08000000', creditCardMetadata: { cardNumber: '1111' } }), 'itau', itauFinals).needsReview).toBe(true);
    expect(mapCardTx(card({ categoryId: null, creditCardMetadata: { cardNumber: '1111' } }), 'itau', itauFinals).needsReview).toBe(true);
  });
});

describe('conta', () => {
  const acc = (o: Partial<PluggyTx>): PluggyTx => card({ operationType: 'PIX', ...o });

  it('Pix para você mesma é transferência entre contas suas', () => {
    expect(kindForAccount(acc({ amount: -1318.51, categoryId: '04000000' }))).toBe('own_transfer');
  });

  it('resgate e saldo reservado do Mercado Pago não são receita', () => {
    expect(kindForAccount(acc({ amount: 12.3, operationType: 'RESGATE_APLIC_FINANCEIRA', categoryId: '03060000' }))).toBe('redemption');
    expect(kindForAccount(acc({ amount: -50, operationType: 'TRANSFERENCIA_SALDO_RESERVADO' }))).toBe('own_transfer');
    expect(kindForAccount(acc({ amount: 50, operationType: 'TRANSFERENCIA_SALDO_RESERVADO' }))).toBe('own_transfer');
  });

  it('pagamento de fatura saindo da conta', () => {
    expect(kindForAccount(acc({ amount: -1350.65, categoryId: '05100000' }))).toBe('bill_payment');
  });

  it('salário é receita e fica negativo (entrada)', () => {
    const t = mapAccountTx(acc({ amount: 5000, categoryId: '01010000' }));
    expect(t).toMatchObject({ kind: 'income', amountCents: -500000, categoryId: null });
  });

  it('boleto de luz é gasto em Moradia', () => {
    const t = mapAccountTx(acc({ amount: -180.4, operationType: 'BOLETO', categoryId: '17020002' }));
    expect(t).toMatchObject({ kind: 'expense', amountCents: 18040, categoryId: 'moradia' });
  });
});

describe('categorias', () => {
  it('a mais específica ganha', () => {
    expect(categoryFor('11020000')?.id).toBe('delivery');
    expect(categoryFor('11010000')?.id).toBe('alimentacao');
    expect(categoryFor('18020000')?.id).toBe('farmacia');
    expect(categoryFor('12030000')?.id).toBe('viagens');
    expect(categoryFor('08000000')).toEqual({ id: 'outros', generic: true });
    expect(categoryFor(undefined)).toBeNull();
  });
});
