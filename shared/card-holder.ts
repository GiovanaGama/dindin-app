/**
 * De quem é cada compra no cartão: sua ou de um adicional.
 *
 * O banco manda os 4 últimos dígitos do plástico usado em cada compra.
 * Você marca uma vez cada final como seu ou do adicional; o resto é automático.
 */
import type { Cents } from './money';

export type Holder = 'me' | 'additional' | 'unknown';
export type CardFinal = { last4: string; holder: 'me' | 'additional' };

/**
 * - Cartão sem nenhum final cadastrado: tudo é seu (cartões sem adicional).
 * - Final cadastrado: usa o dono cadastrado.
 * - Cartão com finais cadastrados mas final novo/ausente: 'unknown' (o app pergunta).
 */
export function holderFor(last4: string | null | undefined, finals: readonly CardFinal[]): Holder {
  if (finals.length === 0) return 'me';
  if (!last4) return 'unknown';
  return finals.find((f) => f.last4 === last4)?.holder ?? 'unknown';
}

/**
 * 'unknown' conta como seu até você responder: é melhor o orçamento sobrar
 * do que esconder um gasto seu. A compra também vai para "Revisar".
 */
export function countsAsMine(holder: Holder): boolean {
  return holder !== 'additional';
}

/** Divide a fatura: o total que o banco cobra, a sua parte e a do adicional. */
export function splitBill(items: readonly { amountCents: Cents; holder: Holder }[]) {
  let mine = 0;
  let additional = 0;
  for (const i of items) {
    if (countsAsMine(i.holder)) mine += i.amountCents;
    else additional += i.amountCents;
  }
  return { totalCents: mine + additional, mineCents: mine, additionalCents: additional };
}
