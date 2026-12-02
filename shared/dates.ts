/**
 * Datas de calendário sem horário ("2026-12-05"), sempre em UTC.
 * Vencimento e fechamento são DATAS, não instantes: usar Date local faria
 * o fuso empurrar um vencimento para o dia anterior (ADR-05, regra 2).
 */

export type IsoDate = string; // "AAAA-MM-DD"

export function parseIso(d: IsoDate): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`Data inválida: ${d}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function toIso(dt: Date): IsoDate {
  return dt.toISOString().slice(0, 10);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  const dt = parseIso(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return toIso(dt);
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Monta uma data limitando o dia ao último do mês (31 em fevereiro → 28 ou 29). */
export function makeDate(year: number, month1: number, day: number): IsoDate {
  const d = Math.min(Math.max(1, day), daysInMonth(year, month1));
  return toIso(new Date(Date.UTC(year, month1 - 1, d)));
}

/** 0 = domingo … 6 = sábado */
export function weekday(d: IsoDate): number {
  return parseIso(d).getUTCDay();
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / 86_400_000);
}

export type BusinessDayResult = {
  original: IsoDate;
  adjusted: IsoDate;
  moved: boolean;
  /** Motivo da primeira mudança: "sábado", "domingo" ou o nome do feriado. */
  reason?: string;
};

const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/**
 * Vencimento em sábado, domingo ou feriado passa para o próximo dia útil.
 * `holidays` = mapa data → nome (feriados nacionais, ver worker/db/seed).
 * Pix não é ajustado: quem chama decide (`adjust = false`).
 */
export function nextBusinessDay(
  date: IsoDate,
  holidays: ReadonlyMap<IsoDate, string>,
  adjust = true,
): BusinessDayResult {
  let current = date;
  let reason: string | undefined;
  if (adjust) {
    for (;;) {
      const wd = weekday(current);
      const holiday = holidays.get(current);
      if (wd !== 0 && wd !== 6 && !holiday) break;
      reason ??= holiday ? `feriado (${holiday})` : DAY_NAMES[wd];
      current = addDays(current, 1);
    }
  }
  return { original: date, adjusted: current, moved: current !== date, reason };
}
