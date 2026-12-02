/**
 * Saldos reservados do cartão (areia dos gatos, remédio, mercado).
 *
 * Contam pelo mês da FATURA, como o resto do cartão. Cada compra sua desconta de no máximo
 * uma reserva: primeiro a que você escolheu na compra (reserve_id); senão, a primeira reserva
 * ligada à loja; senão, a ligada à categoria. Compras do adicional e o que "não conta" ficam de fora.
 */
import type { Reserve, ReservesResponse } from '../../shared/api-types';
import { merchantKey } from '../../shared/merchant';
import { amountFor } from '../../shared/monthly';
import type { Env } from '../env';
import { budgetBase, monthlyEntries } from './account';
import { MINE_SQL } from './income';
import { memo } from '../memo';

type ReserveRow = {
  id: string;
  name: string;
  monthly_cents: number;
  type: Reserve['type'];
  link_kind: Reserve['linkKind'];
  link_value: string | null;
};

type TxRow = { id: string; description_bank: string; category_id: string | null; reserve_id: string | null; amount_cents: number };

/** Texto da loja como fica na chave ("Cobasi" → "COBASI"). */
export const normalizeStore = (s: string) => merchantKey(s);

/** Qual reserva cada compra desconta. Função pura (testada). */
export function assignReserves(reserves: readonly ReserveRow[], txs: readonly TxRow[]): Map<string, string> {
  const ids = new Set(reserves.map((r) => r.id));
  const byStore = reserves.filter((r) => r.link_kind === 'merchant' && r.link_value);
  const byCat = reserves.filter((r) => r.link_kind === 'category' && r.link_value);
  const out = new Map<string, string>();
  for (const t of txs) {
    if (t.reserve_id === 'none') continue; // você tirou esta compra das reservas
    if (t.reserve_id && ids.has(t.reserve_id)) {
      out.set(t.id, t.reserve_id);
      continue;
    }
    const key = merchantKey(t.description_bank);
    const store = byStore.find((r) => key.includes(r.link_value!));
    if (store) {
      out.set(t.id, store.id);
      continue;
    }
    const cat = byCat.find((r) => r.link_value === t.category_id);
    if (cat) out.set(t.id, cat.id);
  }
  return out;
}

export async function reservesView(env: Env, reference: string): Promise<ReservesResponse> {
  return memo(env, `reservesView|${reference}`, async () => {
  const [res, txs, cats] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, monthly_cents, type, link_kind, link_value FROM reserves WHERE active = 1 ORDER BY type, name'),
    env.DB.prepare(
      // Compra do casal: só a sua parte desconta da reserva.
      `SELECT t.id, t.description_bank, t.category_id, t.reserve_id, ${MINE_SQL} AS amount_cents FROM transactions t
        WHERE t.source IN ('card','projected') AND t.kind IN ('expense','refund') AND t.excluded = 0
          AND t.holder IS NOT 'additional' AND COALESCE(t.bill_reference_user, t.bill_reference) = ?`,
    ).bind(reference),
    env.DB.prepare('SELECT id, name FROM categories'),
  ]);
  const reserves = res!.results as ReserveRow[];
  const monthly = await monthlyEntries(env);
  const catName = new Map((cats!.results as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const assigned = assignReserves(reserves, txs!.results as TxRow[]);

  const spent = new Map<string, { cents: number; n: number }>();
  for (const t of txs!.results as TxRow[]) {
    const r = assigned.get(t.id);
    if (!r) continue;
    const s = spent.get(r) ?? { cents: 0, n: 0 };
    s.cents += t.amount_cents;
    s.n++;
    spent.set(r, s);
  }

  const items: Reserve[] = reserves.map((r) => {
    const a = amountFor(reference, r.monthly_cents, monthly.get(`reserve|${r.id}`) ?? []);
    const s = spent.get(r.id) ?? { cents: 0, n: 0 };
    return {
      id: r.id,
      name: r.name,
      type: r.type,
      linkKind: r.link_kind,
      linkValue: r.link_value,
      linkLabel:
        r.link_kind === 'category'
          ? `Categoria ${catName.get(r.link_value ?? '') ?? '?'}`
          : r.link_kind === 'merchant'
            ? `Loja ${r.link_value ?? ''}`
            : 'Só as compras que você escolher',
      amountCents: a.amountCents,
      baseCents: r.monthly_cents,
      source: a.source,
      fromMonth: a.fromMonth,
      spentCents: s.cents,
      leftCents: a.amountCents - s.cents,
      count: s.n,
    };
  });

  const base = await budgetBase(env, reference);
  return {
    reference,
    items,
    totals: {
      reservedCents: items.reduce((s, i) => s + i.amountCents, 0),
      spentCents: items.reduce((s, i) => s + i.spentCents, 0),
      leftCents: items.reduce((s, i) => s + Math.max(0, i.leftCents), 0),
      flexibleCents: items.filter((i) => i.type === 'flexible').reduce((s, i) => s + i.amountCents, 0),
      incomeCents: base?.incomeCents ?? null,
    },
  };
  });
}

export type ReserveInput = {
  name: string;
  amountCents: number;
  type: Reserve['type'];
  linkKind: Reserve['linkKind'];
  linkValue: string | null;
};

export async function saveReserve(env: Env, id: string | null, v: ReserveInput, actor: string) {
  const newId = id ?? crypto.randomUUID();
  const link = v.linkKind === 'merchant' && v.linkValue ? normalizeStore(v.linkValue) : v.linkKind === 'manual' ? null : v.linkValue;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO reserves (id, name, monthly_cents, type, link_kind, link_value) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type,
         link_kind = excluded.link_kind, link_value = excluded.link_value`,
    ).bind(newId, v.name, v.amountCents, v.type, v.linkKind, link),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'reserve.save', JSON.stringify({ id: newId, ...v })),
  ]);
  return newId;
}
