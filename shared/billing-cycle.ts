import { addDays, makeDate, parseIso, type IsoDate } from './dates';

/**
 * O diferencial do app: despesas de cartão contam pelo CICLO da fatura,
 * e o mês de referência de uma fatura é o mês do VENCIMENTO.
 *
 * Premissa: uma compra feita no próprio dia do fechamento entra na fatura
 * que fecha naquele dia (ciclo 04/11 → 03/12 inclui o dia 03/12).
 * Confirmar com dados reais de cada banco na Fase 1.
 */

export type CardDays = { closingDay: number; dueDay: number };

export type Bill = {
  /** Primeiro dia do ciclo (dia seguinte ao fechamento anterior) */
  cycleStart: IsoDate;
  /** Dia do fechamento */
  closeDate: IsoDate;
  /** Dia do vencimento (sem ajuste de dia útil) */
  dueDate: IsoDate;
  /** Mês de referência = mês do vencimento, "AAAA-MM" */
  reference: string;
};

function shiftMonth(year: number, month1: number, delta: number): [number, number] {
  const idx = year * 12 + (month1 - 1) + delta;
  return [Math.floor(idx / 12), (idx % 12) + 1];
}

/** Fatura cujo fechamento cai no mês informado. */
export function billClosingIn(year: number, month1: number, card: CardDays): Bill {
  const closeDate = makeDate(year, month1, card.closingDay);
  const [py, pm] = shiftMonth(year, month1, -1);
  const cycleStart = addDays(makeDate(py, pm, card.closingDay), 1);
  // Vencimento depois do fechamento no mesmo mês; senão, no mês seguinte.
  const [dy, dm] = card.dueDay > card.closingDay ? [year, month1] : shiftMonth(year, month1, 1);
  const dueDate = makeDate(dy, dm, card.dueDay);
  return { cycleStart, closeDate, dueDate, reference: dueDate.slice(0, 7) };
}

/** Em qual fatura cai uma compra feita nesta data. */
export function billForPurchase(purchase: IsoDate, card: CardDays): Bill {
  const dt = parseIso(purchase);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const thisMonth = billClosingIn(y, m, card);
  if (purchase <= thisMonth.closeDate) return thisMonth;
  const [ny, nm] = shiftMonth(y, m, 1);
  return billClosingIn(ny, nm, card);
}

/**
 * Número da parcela que cai na fatura `reference` ("AAAA-MM").
 * A Pluggy devolve só o total de parcelas e a data da compra (ADR-01),
 * então o número atual é calculado aqui. Fora do intervalo → null.
 */
export function installmentNumber(
  purchase: IsoDate,
  totalInstallments: number,
  reference: string,
  card: CardDays,
): number | null {
  const first = billForPurchase(purchase, card).reference;
  const [fy, fm] = first.split('-').map(Number) as [number, number];
  const [ry, rm] = reference.split('-').map(Number) as [number, number];
  const n = (ry - fy) * 12 + (rm - fm) + 1;
  return n >= 1 && n <= totalInstallments ? n : null;
}

/**
 * A fatura aberta hoje: a primeira cujo fechamento é hoje ou depois.
 * (Compra no dia do fechamento ainda entra nela; ver premissa no topo.)
 */
export function openBill(today: IsoDate, card: CardDays): Bill {
  const dt = parseIso(today);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const thisMonth = billClosingIn(y, m, card);
  if (today <= thisMonth.closeDate) return thisMonth;
  const [ny, nm] = shiftMonth(y, m, 1);
  return billClosingIn(ny, nm, card);
}

/** "2026-12" + n meses. */
export function addMonths(reference: string, n: number): string {
  const [y, m] = reference.split('-').map(Number) as [number, number];
  const [ny, nm] = shiftMonth(y, m, n);
  return `${ny}-${String(nm).padStart(2, '0')}`;
}
