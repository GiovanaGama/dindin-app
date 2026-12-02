/**
 * Caixinhas: quanto você guarda em cada uma (lançado à mão), o rendimento em % do CDI
 * (calculado com a taxa DI do Banco Central) e a calculadora de divisão por %.
 * O app nunca move dinheiro: os movimentos são só anotações suas.
 * Publis: histórico separado do dinheiro a mais das publis (não conta como renda).
 */
import type { CaixinhaItem, CaixinhasResponse, PubliItem } from '../../shared/api-types';
import { caixinhaBalance, type Rate } from '../../shared/cdi';
import { addDays } from '../../shared/dates';
import type { Env } from '../env';
import { todayBr } from './views';

type Row = { id: string; name: string; basis_points: number; cdi_pct: number; active: number };
type EntryRow = { id: string; caixinha_id: string; date: string; description: string; amount_cents: number };

export async function caixinhasView(env: Env): Promise<CaixinhasResponse> {
  const [rows, ents, rates] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, basis_points, cdi_pct, active FROM caixinhas ORDER BY sort_order, created_at'),
    env.DB.prepare('SELECT id, caixinha_id, date, description, amount_cents FROM caixinha_entries ORDER BY date DESC, created_at DESC'),
    env.DB.prepare('SELECT date, rate FROM cdi_rates ORDER BY date'),
  ]);
  const entries = ents!.results as EntryRow[];
  const rateList = rates!.results as Rate[];
  const items: CaixinhaItem[] = (rows!.results as Row[]).map((r) => {
    const mine = entries.filter((e) => e.caixinha_id === r.id);
    const b = caixinhaBalance(
      mine.map((e) => ({ date: e.date, amountCents: e.amount_cents })),
      rateList,
      r.cdi_pct,
    );
    return {
      id: r.id,
      name: r.name,
      basisPoints: r.basis_points,
      cdiPct: r.cdi_pct,
      active: !!r.active,
      principalCents: b.principalCents,
      yieldCents: b.yieldCents,
      totalCents: b.totalCents,
      entries: mine.map((e) => ({ id: e.id, date: e.date, description: e.description, amountCents: e.amount_cents })),
    };
  });
  const sum = (k: 'principalCents' | 'yieldCents' | 'totalCents') => items.reduce((s, i) => s + i[k], 0);
  return {
    today: todayBr(),
    items,
    lastRateDate: rateList.at(-1)?.date ?? null,
    totals: { principalCents: sum('principalCents'), yieldCents: sum('yieldCents'), totalCents: sum('totalCents') },
  };
}

/** Substitui a lista inteira. Caixinha que sumiu da lista é apagada; se já tem movimentos, só é pausada. */
export async function saveCaixinhas(
  env: Env,
  items: { id: string | null; name: string; basisPoints: number; cdiPct: number; active: boolean }[],
  actor: string,
) {
  const withIds = items.map((i) => ({ ...i, id: i.id ?? crypto.randomUUID() }));
  const keep = withIds.map((i) => i.id);
  const notIn = keep.length ? `id NOT IN (${keep.map(() => '?').join(',')})` : '1 = 1';
  await env.DB.batch([
    env.DB.prepare(`UPDATE caixinhas SET active = 0 WHERE ${notIn} AND id IN (SELECT caixinha_id FROM caixinha_entries)`).bind(...keep),
    env.DB.prepare(`DELETE FROM caixinhas WHERE ${notIn} AND id NOT IN (SELECT caixinha_id FROM caixinha_entries)`).bind(...keep),
    ...withIds.map((i, n) =>
      env.DB.prepare(
        `INSERT INTO caixinhas (id, name, basis_points, cdi_pct, active, sort_order) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, basis_points = excluded.basis_points, cdi_pct = excluded.cdi_pct,
           active = excluded.active, sort_order = excluded.sort_order`,
      ).bind(i.id, i.name, i.basisPoints, i.cdiPct, i.active ? 1 : 0, n),
    ),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'caixinhas.save', JSON.stringify(withIds)),
  ]);
}

/** Lança um ou mais movimentos (a calculadora lança um por caixinha de uma vez). */
export async function addEntries(
  env: Env,
  list: { caixinhaId: string; date: string; description: string; amountCents: number }[],
  actor: string,
) {
  const ids = await env.DB.prepare(`SELECT id FROM caixinhas WHERE id IN (${list.map(() => '?').join(',')})`)
    .bind(...list.map((l) => l.caixinhaId))
    .all<{ id: string }>();
  const ok = new Set(ids.results.map((r) => r.id));
  if (list.some((l) => !ok.has(l.caixinhaId))) throw new Error('caixinha inexistente');
  await env.DB.batch([
    ...list.map((l) =>
      env.DB.prepare('INSERT INTO caixinha_entries (id, caixinha_id, date, description, amount_cents) VALUES (?, ?, ?, ?, ?)').bind(
        crypto.randomUUID(),
        l.caixinhaId,
        l.date,
        l.description,
        l.amountCents,
      ),
    ),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'caixinha.entries', JSON.stringify(list)),
  ]);
  await updateCdi(env).catch((err) => console.error('cdi', err));
}

export async function removeEntry(env: Env, id: string, actor: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM caixinha_entries WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'caixinha.entry.remove', id),
  ]);
}

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Busca as taxas DI que faltam no Banco Central (série SGS 12), desde o primeiro movimento.
 * Só roda se há movimento e falta taxa (a do dia útil anterior sai na manhã seguinte).
 */
export async function updateCdi(env: Env): Promise<number> {
  const info = await env.DB.prepare(
    'SELECT (SELECT MIN(date) FROM caixinha_entries) AS first, (SELECT MIN(date) FROM cdi_rates) AS minr, (SELECT MAX(date) FROM cdi_rates) AS maxr',
  ).first<{ first: string | null; minr: string | null; maxr: string | null }>();
  if (!info?.first) return 0;
  const yesterday = addDays(todayBr(), -1);
  let from: string;
  if (!info.minr || info.first < info.minr) from = info.first;
  else if (info.maxr! < yesterday) from = addDays(info.maxr!, 1);
  else return 0;
  if (from > yesterday) return 0;
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${br(from)}&dataFinal=${br(todayBr())}`;
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'dindin' } });
  if (!res.ok) throw new Error(`BCB ${res.status}`);
  const data = (await res.json()) as { data: string; valor: string }[];
  if (!Array.isArray(data) || !data.length) return 0;
  const rows = data
    .map((d) => ({ date: `${d.data.slice(6, 10)}-${d.data.slice(3, 5)}-${d.data.slice(0, 2)}`, rate: Number(d.valor) }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && Number.isFinite(d.rate) && d.rate >= 0 && d.rate < 1);
  for (let i = 0; i < rows.length; i += 100) {
    await env.DB.batch(
      rows.slice(i, i + 100).map((r) => env.DB.prepare('INSERT INTO cdi_rates (date, rate) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET rate = excluded.rate').bind(r.date, r.rate)),
    );
  }
  return rows.length;
}

// ---- publis ----

export async function publisView(env: Env): Promise<PubliItem[]> {
  const rows = await env.DB.prepare('SELECT id, date, description, amount_cents AS amountCents FROM publis ORDER BY date DESC, created_at DESC').all<PubliItem>();
  return rows.results;
}

export async function addPubli(env: Env, v: { date: string; description: string; amountCents: number }, actor: string) {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO publis (id, date, description, amount_cents) VALUES (?, ?, ?, ?)').bind(id, v.date, v.description, v.amountCents),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'publi.add', JSON.stringify({ id, ...v })),
  ]);
  return id;
}

export async function removePubli(env: Env, id: string, actor: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM publis WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'publi.remove', id),
  ]);
}
