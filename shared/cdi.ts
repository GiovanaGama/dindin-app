/**
 * Saldo de uma caixinha com rendimento em % do CDI.
 * Cada dia útil com taxa DI publicada rende: saldo × taxaDI% × (pct/100).
 * Dinheiro guardado num dia já rende a taxa daquele dia. Valor bruto (sem IR).
 */
export type Entry = { date: string; amountCents: number };
export type Rate = { date: string; rate: number }; // rate em % ao dia (ex.: 0.050788)

export function caixinhaBalance(entries: readonly Entry[], rates: readonly Rate[], cdiPct: number) {
  const es = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const principalCents = es.reduce((s, e) => s + e.amountCents, 0);
  let bal = 0;
  let i = 0;
  let lastRate: string | null = null;
  if (cdiPct > 0) {
    for (const r of rates) {
      while (i < es.length && es[i]!.date <= r.date) bal += es[i++]!.amountCents;
      if (i === 0) continue; // ainda não tinha nada guardado
      bal *= 1 + (r.rate / 100) * (cdiPct / 100);
      lastRate = r.date;
    }
  }
  while (i < es.length) bal += es[i++]!.amountCents;
  const totalCents = Math.round(bal);
  return { principalCents, yieldCents: cdiPct > 0 ? totalCents - principalCents : 0, totalCents: cdiPct > 0 ? totalCents : principalCents, lastRateDate: lastRate };
}
