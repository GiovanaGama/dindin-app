import { describe, expect, it } from 'vitest';
import { nextBusinessDay } from './dates';
import { addMonths, billClosingIn, billForPurchase, installmentNumber, openBill } from './billing-cycle';
import { formatBRL, largestRemainder, parseBRL } from './money';

// Casos tirados do protótipo (hoje = 27/11/2026).
const feriados = new Map([
  ['2026-12-25', 'Natal'],
  ['2027-01-01', 'Confraternização Universal'],
]);

describe('dia útil (checklist de pagamentos)', () => {
  it('sábado passa para segunda: fatura Inter 05/12 → 07/12', () => {
    const r = nextBusinessDay('2026-12-05', feriados);
    expect(r.adjusted).toBe('2026-12-07');
    expect(r.reason).toBe('sábado');
  });
  it('feriado + fim de semana: plano de saúde 25/12 → 28/12', () => {
    const r = nextBusinessDay('2026-12-25', feriados);
    expect(r.adjusted).toBe('2026-12-28');
    expect(r.reason).toBe('feriado (Natal)');
  });
  it('Ourocard 02/01/2027 (sábado) → 04/01', () => {
    expect(nextBusinessDay('2027-01-02', feriados).adjusted).toBe('2027-01-04');
  });
  it('Pix não é ajustado', () => {
    expect(nextBusinessDay('2026-12-05', feriados, false).moved).toBe(false);
  });
  it('dia útil fica como está', () => {
    expect(nextBusinessDay('2026-12-08', feriados).moved).toBe(false);
  });
});

describe('ciclo da fatura', () => {
  const nubank = { closingDay: 3, dueDay: 10 };
  const bb = { closingDay: 23, dueDay: 2 };

  it('Nubank: ciclo 04/11 → 03/12, vence 10/12, referência dezembro', () => {
    expect(billClosingIn(2026, 12, nubank)).toEqual({
      cycleStart: '2026-11-04',
      closeDate: '2026-12-03',
      dueDate: '2026-12-10',
      reference: '2026-12',
    });
  });
  it('compra no dia do fechamento entra na fatura que fecha', () => {
    expect(billForPurchase('2026-12-03', nubank).reference).toBe('2026-12');
    expect(billForPurchase('2026-12-04', nubank).reference).toBe('2027-01');
  });
  it('BB fecha 23/12 e vence em janeiro', () => {
    expect(billForPurchase('2026-11-27', bb)).toMatchObject({ closeDate: '2026-12-23', reference: '2027-01' });
  });
  it('dia 31 em fevereiro vira o último dia do mês', () => {
    expect(billClosingIn(2027, 2, { closingDay: 31, dueDay: 8 }).closeDate).toBe('2027-02-28');
  });
  it('número da parcela calculado a partir da compra', () => {
    // Shein comprada em 20/10 em 6x → 1ª fatura nov, então dez = parcela 2
    expect(installmentNumber('2026-10-20', 6, '2026-12', nubank)).toBe(2);
    expect(installmentNumber('2026-10-20', 6, '2027-05', nubank)).toBeNull();
  });
});

describe('dinheiro', () => {
  it('R$ 500 → 250 / 125 / 75 / 50', () => {
    expect(largestRemainder(50000, [50, 25, 15, 10])).toEqual([25000, 12500, 7500, 5000]);
  });
  it('R$ 333,33: as sobras vão para o maior resto e a soma bate', () => {
    const r = largestRemainder(33333, [50, 25, 15, 10]);
    expect(r).toEqual([16667, 8333, 5000, 3333]);
    expect(r.reduce((a, b) => a + b, 0)).toBe(33333);
  });
  it('formata e lê reais', () => {
    expect(formatBRL(164020)).toBe('R$ 1.640,20');
    expect(formatBRL(-8990)).toBe('− R$ 89,90');
    expect(parseBRL('1.250,75')).toBe(125075);
    expect(parseBRL('abc')).toBeNull();
  });
});


describe('fatura aberta hoje (27/11/2026)', () => {
  it('Itaú fecha dia 24 e vence dia 9: já fechou em 24/11, a aberta fecha 24/12 e vence 09/01', () => {
    expect(openBill('2026-11-27', { closingDay: 24, dueDay: 9 })).toMatchObject({ closeDate: '2026-12-24', reference: '2027-01' });
  });
  it('Inter fecha dia 30 e vence dia 7: fecha 30/11 e é a fatura de dezembro', () => {
    expect(openBill('2026-11-27', { closingDay: 30, dueDay: 7 })).toMatchObject({ closeDate: '2026-11-30', reference: '2026-12' });
  });
  it('no próprio dia do fechamento a fatura ainda está aberta', () => {
    expect(openBill('2026-11-30', { closingDay: 30, dueDay: 7 }).closeDate).toBe('2026-11-30');
  });
  it('soma meses atravessando o ano', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -2)).toBe('2026-11');
  });
});

describe('valor digitado', () => {
  it('aceita os jeitos comuns de escrever', () => {
    expect(parseBRL('3.500,00')).toBe(350000);
    expect(parseBRL('3500')).toBe(350000);
    expect(parseBRL('3.500')).toBe(350000);
    expect(parseBRL('R$ 99,90')).toBe(9990);
    expect(parseBRL('12.5')).toBe(1250);
    expect(parseBRL('')).toBeNull();
  });
});
