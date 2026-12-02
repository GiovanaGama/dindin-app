/**
 * "Rodada" de fechamentos: os 5 cartões fecham em sequência ao longo do mês
 * (BB dia 19, Itaú 24, Inter 30, Nubank 6, Mercado Pago 8).
 *
 * Quem já fechou nesta rodada aparece como "Virou" e fica assim até TODOS fecharem.
 * Quando o último fecha, a rodada termina e todos voltam a contar os dias para o próximo fechamento.
 *
 * O primeiro da rodada é o cartão que vem depois do maior intervalo entre fechamentos
 * (de 8 a 19 são 11 dias sem fechar nada, então a rodada começa no BB).
 */
import { billClosingIn, openBill, type CardDays } from './billing-cycle';
import { daysBetween, parseIso, type IsoDate } from './dates';

export type RoundCard = { id: string } & CardDays;

export type RoundItem =
  | { id: string; state: 'turned'; closedOn: IsoDate }
  | { id: string; state: 'open'; closeDate: IsoDate; days: number };

/** Último fechamento que já aconteceu (antes de hoje). No dia do fechamento a fatura ainda está aberta. */
export function lastClose(today: IsoDate, card: CardDays): IsoDate {
  const open = openBill(today, card);
  const dt = parseIso(open.closeDate);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  return billClosingIn(py, pm, card).closeDate;
}

/** Ordem da rodada pelos dias de fechamento, começando depois do maior intervalo. */
export function roundOrder<T extends { closingDay: number }>(cards: readonly T[]): T[] {
  const sorted = [...cards].sort((a, b) => a.closingDay - b.closingDay);
  if (sorted.length < 2) return sorted;
  let start = 0;
  let biggest = -1;
  sorted.forEach((c, i) => {
    const prev = sorted[(i - 1 + sorted.length) % sorted.length]!;
    const gap = (c.closingDay - prev.closingDay + 31) % 31 || 31;
    if (gap > biggest) {
      biggest = gap;
      start = i;
    }
  });
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

export function closingRound(today: IsoDate, cards: readonly RoundCard[]): RoundItem[] {
  const order = roundOrder(cards);
  if (!order.length) return [];
  const first = order[0]!;
  const roundStart = lastClose(today, first);
  // Rodada completa: todos já fecharam desde o primeiro. Aí todos voltam a contar.
  const complete = order.length > 1 && order.every((c) => lastClose(today, c) >= roundStart);

  return order.map((c) => {
    const closedOn = lastClose(today, c);
    if (!complete && closedOn >= roundStart) return { id: c.id, state: 'turned', closedOn };
    const closeDate = openBill(today, c).closeDate;
    return { id: c.id, state: 'open', closeDate, days: daysBetween(today, closeDate) };
  });
}
