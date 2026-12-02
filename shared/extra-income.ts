/**
 * Renda extra: publis, UGC, afiliados e monetização lançados à mão, só para controle.
 * Fica 100% à parte: nenhuma outra conta do app (renda, saldo, caixinhas, checklist) lê estes valores.
 */
import { addMonths } from './billing-cycle';
import type { Cents } from './money';

export const EXTRA_SOURCES = ['publi', 'ugc', 'afiliado', 'monetizacao'] as const;
export type ExtraSource = (typeof EXTRA_SOURCES)[number];

export const SOURCE_LABEL: Record<ExtraSource, string> = { publi: 'Publi', ugc: 'UGC', afiliado: 'Afiliado', monetizacao: 'Monetização' };

/** expected = previsto: ainda não caiu; `date` é quando deve cair. */
export type ExtraIncomeEntry = { id: string; date: string; name: string; source: ExtraSource; amountCents: Cents; expected: boolean };

export type ExtraMonth = {
  month: string; // "AAAA-MM"
  /** Só o que já caiu. */
  totalCents: Cents;
  count: number;
  /** Só o que já caiu, por origem. */
  bySource: Record<ExtraSource, Cents>;
  /** Previsto: ainda não caiu. */
  expectedCents: Cents;
  expectedCount: number;
  /** Data do último previsto do mês ("AAAA-MM-DD"), ou null. */
  expectedUntil: string | null;
};

/** Os `n` meses que terminam em `last` (inclusive), do mais antigo para o mais novo. */
export function monthsEndingAt(last: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addMonths(last, i - (n - 1)));
}

/** Por mês pedido: o que caiu (total, quantidade, por origem) e o previsto, à parte. Mês sem entrada = zero. */
export function monthlyTotals(entries: readonly ExtraIncomeEntry[], months: readonly string[]): ExtraMonth[] {
  const map = new Map<string, ExtraMonth>(
    months.map((m) => [
      m,
      { month: m, totalCents: 0, count: 0, bySource: { publi: 0, ugc: 0, afiliado: 0, monetizacao: 0 }, expectedCents: 0, expectedCount: 0, expectedUntil: null },
    ]),
  );
  for (const e of entries) {
    const row = map.get(e.date.slice(0, 7));
    if (!row) continue;
    if (e.expected) {
      row.expectedCents += e.amountCents;
      row.expectedCount += 1;
      if (!row.expectedUntil || e.date > row.expectedUntil) row.expectedUntil = e.date;
      continue;
    }
    row.totalCents += e.amountCents;
    row.count += 1;
    row.bySource[e.source] += e.amountCents;
  }
  return months.map((m) => map.get(m)!);
}

/** Entradas de um mês, da data mais recente para a mais antiga. */
export function entriesOfMonth(entries: readonly ExtraIncomeEntry[], month: string): ExtraIncomeEntry[] {
  return entries.filter((e) => e.date.slice(0, 7) === month).sort((a, b) => b.date.localeCompare(a.date));
}
