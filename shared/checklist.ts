/**
 * Checklist de pagamentos do mês: faturas dos cartões (automáticas) e contas fixas da conta.
 * Funções puras: datas de vencimento e reconhecimento do pagamento nas transações.
 */
import { addDays, daysInMonth, makeDate, nextBusinessDay, type IsoDate } from './dates';

export type Method = 'boleto' | 'pix' | 'debito_automatico';

/** Vencimento de uma conta fixa no mês. Pix não é ajustado (dá para pagar no fim de semana). */
export function fixedDue(month: string, dueDay: number, method: Method, holidays: ReadonlyMap<IsoDate, string>) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const due = makeDate(y, m, Math.min(dueDay, daysInMonth(y, m)));
  return nextBusinessDay(due, holidays, method !== 'pix');
}

export type PayTx = { id: string; amountCents: number; date: IsoDate };

/**
 * Pagamento de fatura: soma dos pagamentos no cartão entre o fechamento e uns dias depois do
 * vencimento. Paga se cobrir o valor (com R$ 1 de folga para arredondamento do banco).
 * `payments` vêm do cartão, com amountCents negativo (crédito na fatura).
 */
export function billPaid(amountCents: number, closeDate: IsoDate, adjustedDue: IsoDate, payments: readonly PayTx[]): PayTx | null {
  if (amountCents <= 0) return null;
  const inWindow = payments
    .filter((p) => p.date >= closeDate && p.date <= addDays(adjustedDue, 10))
    .sort((a, b) => a.date.localeCompare(b.date));
  let paid = 0;
  for (const p of inWindow) {
    paid += -p.amountCents;
    if (paid >= amountCents - 100) return p;
  }
  return null;
}

/**
 * Conta fixa: uma saída da conta com o mesmo valor (ou até 15% de diferença, se o valor é
 * estimado, como luz) perto do vencimento. Fica com a mais próxima da data.
 */
export function fixedPaid(
  amountCents: number,
  estimated: boolean,
  adjustedDue: IsoDate,
  outflows: readonly PayTx[],
  alreadyUsed: ReadonlySet<string> = new Set(),
): PayTx | null {
  const from = addDays(adjustedDue, -12);
  const to = addDays(adjustedDue, 7);
  const tol = estimated ? Math.round(amountCents * 0.15) : 0;
  const hits = outflows.filter(
    (t) => !alreadyUsed.has(t.id) && t.date >= from && t.date <= to && Math.abs(t.amountCents - amountCents) <= tol,
  );
  const dist = (t: PayTx) => Math.abs(Date.parse(t.date) - Date.parse(adjustedDue));
  return hits.sort((a, b) => dist(a) - dist(b))[0] ?? null;
}
