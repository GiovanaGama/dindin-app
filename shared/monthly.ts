/**
 * Valor de um item (renda, conta fixa, reserva) num mês.
 * Ordem: o valor daquele mês → o último mês anterior preenchido → o valor do cadastro.
 */
export type MonthlySource = 'month' | 'previous' | 'default';

export function amountFor(
  month: string,
  baseCents: number,
  entries: readonly { month: string; amountCents: number }[],
): { amountCents: number; source: MonthlySource; fromMonth: string | null } {
  let prev: { month: string; amountCents: number } | null = null;
  for (const e of entries) {
    if (e.month === month) return { amountCents: e.amountCents, source: 'month', fromMonth: month };
    if (e.month < month && (!prev || e.month > prev.month)) prev = e;
  }
  return prev ? { amountCents: prev.amountCents, source: 'previous', fromMonth: prev.month } : { amountCents: baseCents, source: 'default', fromMonth: null };
}
