import { describe, expect, it } from 'vitest';
import { entriesOfMonth, monthlyTotals, monthsEndingAt, type ExtraIncomeEntry } from './extra-income';

const e = (id: string, date: string, source: ExtraIncomeEntry['source'], amountCents: number, expected = false): ExtraIncomeEntry => ({
  id,
  date,
  name: id,
  source,
  amountCents,
  expected,
});

const list = [
  e('a', '2026-11-14', 'afiliado', 24510),
  e('b', '2026-11-18', 'publi', 120000),
  e('c', '2026-11-26', 'ugc', 45000),
  e('d', '2026-10-10', 'publi', 180000),
  e('e', '2026-05-02', 'publi', 9999), // fora dos meses pedidos
];

describe('renda extra', () => {
  it('lista os últimos meses atravessando o ano', () => {
    expect(monthsEndingAt('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('soma por mês e por origem; mês vazio fica zero', () => {
    const t = monthlyTotals(list, ['2026-10', '2026-11', '2026-12']);
    expect(t.map((m) => m.totalCents)).toEqual([180000, 189510, 0]);
    expect(t[1]!.count).toBe(3);
    expect(t[1]!.bySource).toEqual({ publi: 120000, ugc: 45000, afiliado: 24510, monetizacao: 0 });
    expect(t[2]!.count).toBe(0);
  });

  it('monetização soma na própria origem', () => {
    const t = monthlyTotals([...list, e('m', '2026-11-05', 'monetizacao', 31250)], ['2026-11']);
    expect(t[0]!.bySource.monetizacao).toBe(31250);
    expect(t[0]!.totalCents).toBe(189510 + 31250);
  });

  it('previsto fica à parte do que já caiu', () => {
    const t = monthlyTotals([...list, e('p1', '2026-11-20', 'publi', 150000, true), e('p2', '2026-11-28', 'ugc', 60000, true)], ['2026-11']);
    expect(t[0]!.totalCents).toBe(189510);
    expect(t[0]!.count).toBe(3);
    expect(t[0]!.bySource.publi).toBe(120000);
    expect(t[0]!.expectedCents).toBe(210000);
    expect(t[0]!.expectedCount).toBe(2);
    expect(t[0]!.expectedUntil).toBe('2026-11-28');
    expect(monthlyTotals(list, ['2026-11'])[0]!.expectedUntil).toBeNull();
  });

  it('entradas do mês da mais recente para a mais antiga', () => {
    expect(entriesOfMonth(list, '2026-11').map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
});
