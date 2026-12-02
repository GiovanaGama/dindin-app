/**
 * Saldo de uma caixinha com rendimento em % do CDI.
 * Cada dia útil com taxa DI publicada rende: saldo × taxaDI% × (pct/100).
 * Dinheiro guardado num dia já rende a taxa daquele dia. Valor bruto (sem IR).
 */
export type Entry = { date: string; amountCents: number };
export type Rate = { date: string; rate: number }; // rate em % ao dia (ex.: 0.050788)

/** CDI anual (% a.a., ex.: 13.65) → taxa DI diária em % ao dia, base 252 dias úteis, 6 casas (como o BC publica). */
export function dailyFromAnnual(annualPct: number): number {
  return Math.round(((1 + annualPct / 100) ** (1 / 252) - 1) * 100 * 1e6) / 1e6;
}

/**
 * Plano B quando o Banco Central não responde: a mesma taxa diária em cada dia útil
 * de `from` a `to` (sem sábado, domingo e feriado). O CDI só muda nas reuniões do Copom.
 */
export function fillBusinessDays(from: string, to: string, dailyRate: number, holidays: ReadonlySet<string>): Rate[] {
  const out: Rate[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays.has(iso)) out.push({ date: iso, rate: dailyRate });
  }
  return out;
}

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
