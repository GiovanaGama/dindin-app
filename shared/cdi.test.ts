import { describe, expect, it } from 'vitest';
import { caixinhaBalance, dailyFromAnnual, fillBusinessDays } from './cdi';

describe('plano B do CDI', () => {
  it('13,65% a.a. vira a taxa diária que o BC publica', () => {
    expect(dailyFromAnnual(13.65)).toBe(0.050788);
  });
  it('preenche só dias úteis (sem fim de semana e feriado)', () => {
    // 27/11 sex, 28 sáb, 29 dom, 30 seg (feriado de teste), 01/12 ter
    const r = fillBusinessDays('2026-11-27', '2026-12-01', 0.05, new Set(['2026-11-30']));
    expect(r.map((x) => x.date)).toEqual(['2026-11-27', '2026-12-01']);
  });
});

const rates = [
  { date: '2026-11-23', rate: 0.05 },
  { date: '2026-11-24', rate: 0.05 },
  { date: '2026-11-25', rate: 0.05 },
];

describe('caixinhaBalance', () => {
  it('rende % do CDI a partir do dia do depósito', () => {
    const r = caixinhaBalance([{ date: '2026-11-24', amountCents: 1_000_000 }], rates, 120);
    // 2 dias a 0,06% ao dia
    expect(r.totalCents).toBe(Math.round(1_000_000 * 1.0006 * 1.0006));
    expect(r.principalCents).toBe(1_000_000);
    expect(r.yieldCents).toBe(r.totalCents - 1_000_000);
  });
  it('retirada sai do saldo com rendimento; depósito sem taxa ainda soma', () => {
    const r = caixinhaBalance(
      [
        { date: '2026-11-23', amountCents: 100_000 },
        { date: '2026-11-25', amountCents: -50_000 },
        { date: '2026-11-30', amountCents: 20_000 },
      ],
      rates,
      100,
    );
    const expected = Math.round((100_000 * 1.0005 * 1.0005 - 50_000) * 1.0005 + 20_000);
    expect(r.totalCents).toBe(expected);
    expect(r.principalCents).toBe(70_000);
  });
  it('0% do CDI não rende', () => {
    const r = caixinhaBalance([{ date: '2026-11-23', amountCents: 5000 }], rates, 0);
    expect(r).toMatchObject({ totalCents: 5000, yieldCents: 0 });
  });
});
