import { describe, expect, it } from 'vitest';
import { billPaid, fixedDue, fixedPaid } from './checklist';

const holidays = new Map([['2026-12-25', 'Natal']]);

describe('checklist: vencimento das contas fixas', () => {
  it('boleto no sábado vai para segunda', () => {
    expect(fixedDue('2026-12', 5, 'boleto', holidays)).toMatchObject({ adjusted: '2026-12-07', moved: true, reason: 'sábado' });
  });
  it('Pix não é ajustado', () => {
    expect(fixedDue('2026-12', 5, 'pix', holidays)).toMatchObject({ adjusted: '2026-12-05', moved: false });
  });
  it('Natal empurra o débito automático', () => {
    expect(fixedDue('2026-12', 25, 'debito_automatico', holidays).adjusted).toBe('2026-12-28');
  });
  it('dia 31 em fevereiro vira o último dia', () => {
    expect(fixedDue('2027-02', 31, 'pix', holidays).adjusted).toBe('2027-02-28');
  });
});

describe('checklist: pagamento de fatura', () => {
  // BB: fatura de novembro R$ 1.318,51, fechou 21/10, vence 02/11; pago 03/11.
  it('reconhece o pagamento do valor cheio', () => {
    expect(billPaid(131851, '2026-10-21', '2026-11-03', [{ id: 'p', amountCents: -131851, date: '2026-11-03' }])?.id).toBe('p');
  });
  it('soma pagamentos parciais', () => {
    const r = billPaid(100000, '2026-11-24', '2026-12-09', [
      { id: 'a', amountCents: -60000, date: '2026-11-30' },
      { id: 'b', amountCents: -40000, date: '2026-12-08' },
    ]);
    expect(r?.id).toBe('b');
  });
  it('pagamento da fatura anterior não conta', () => {
    expect(billPaid(3722, '2026-11-19', '2026-12-02', [{ id: 'x', amountCents: -131851, date: '2026-11-03' }])).toBeNull();
  });
  it('pagamento menor que a fatura não marca como paga', () => {
    expect(billPaid(100000, '2026-11-24', '2026-12-09', [{ id: 'a', amountCents: -50000, date: '2026-12-01' }])).toBeNull();
  });
});

describe('checklist: conta fixa', () => {
  const out = [
    { id: 'cond', amountCents: 65000, date: '2026-12-09' },
    { id: 'luz', amountCents: 19212, date: '2026-12-14' },
    { id: 'outro', amountCents: 65000, date: '2026-11-10' },
  ];
  it('condomínio com valor exato perto do vencimento', () => {
    expect(fixedPaid(65000, false, '2026-12-10', out)?.id).toBe('cond');
  });
  it('luz estimada aceita até 15% de diferença', () => {
    expect(fixedPaid(18000, true, '2026-12-15', out)?.id).toBe('luz');
    expect(fixedPaid(18000, false, '2026-12-15', out)).toBeNull();
  });
  it('não usa a mesma transação duas vezes', () => {
    expect(fixedPaid(65000, false, '2026-12-10', out, new Set(['cond']))).toBeNull();
  });
});
