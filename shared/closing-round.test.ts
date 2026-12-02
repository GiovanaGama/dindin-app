import { describe, expect, it } from 'vitest';
import { closingRound, roundOrder, type RoundCard } from './closing-round';

// Os seus cartões (fechamento / vencimento), como vêm das faturas do banco.
const cards: RoundCard[] = [
  { id: 'nubank', closingDay: 6, dueDay: 13 },
  { id: 'mp', closingDay: 8, dueDay: 13 },
  { id: 'bb', closingDay: 19, dueDay: 2 },
  { id: 'itau', closingDay: 24, dueDay: 9 },
  { id: 'inter', closingDay: 30, dueDay: 7 },
];

const view = (today: string) =>
  closingRound(today, cards).map((i) => (i.state === 'turned' ? `${i.id}:virou ${i.closedOn.slice(5)}` : `${i.id}:${i.days}d`));

describe('rodada de fechamentos', () => {
  it('começa no BB, depois do maior intervalo sem fechamentos (8 → 19)', () => {
    expect(roundOrder(cards).map((c) => c.id)).toEqual(['bb', 'itau', 'inter', 'nubank', 'mp']);
  });

  it('27/11: BB e Itaú viraram; os outros contam os dias', () => {
    expect(view('2026-11-27')).toEqual(['bb:virou 11-19', 'itau:virou 11-24', 'inter:3d', 'nubank:9d', 'mp:11d']);
  });

  it('07/12: só falta o Mercado Pago', () => {
    expect(view('2026-12-07')).toEqual(['bb:virou 11-19', 'itau:virou 11-24', 'inter:virou 11-30', 'nubank:virou 12-06', 'mp:1d']);
  });

  it('no dia do fechamento ainda não virou (compras do dia entram nela)', () => {
    expect(view('2026-12-08').at(-1)).toBe('mp:0d');
  });

  it('09/12: todos viraram, a rodada recomeça e todos voltam a contar', () => {
    expect(view('2026-12-09')).toEqual(['bb:10d', 'itau:15d', 'inter:21d', 'nubank:28d', 'mp:30d']);
  });

  it('20/12: o BB virou de novo e abre a próxima rodada', () => {
    expect(view('2026-12-20')).toEqual(['bb:virou 12-19', 'itau:4d', 'inter:10d', 'nubank:17d', 'mp:19d']);
  });
});
