/**
 * Dinheiro sempre em CENTAVOS inteiros (ADR-05, regra 1).
 * R$ 1.640,20 = 164020. Nada de float em soma de dinheiro.
 */

export type Cents = number;

export function formatBRL(cents: Cents): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '− ' : ''}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

/** Aceita "1.250,75", "1250,75", "1250.75" ou "R$ 1.250,75". Inválido → null. */
export function parseBRL(input: string): Cents | null {
  let s = input.replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  // "3.500" sem vírgula é três mil e quinhentos, não três e meio.
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  return Number.isFinite(v) && s !== '' ? Math.round(v * 100) : null;
}

/**
 * Divide `total` centavos pelas porcentagens, garantindo que a soma bate
 * ao centavo: os centavos que sobram do arredondamento vão para quem tem
 * a maior fração (método do maior resto). Empate → ordem original.
 */
export function largestRemainder(total: Cents, percents: readonly number[]): Cents[] {
  const exact = percents.map((p) => (total * p) / 100);
  const base = exact.map((e) => Math.floor(e));
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, r: e - Math.floor(e) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    base[i] = (base[i] ?? 0) + 1;
    left -= 1;
  }
  return base;
}
