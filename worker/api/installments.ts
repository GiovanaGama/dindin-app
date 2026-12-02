/**
 * Parcelamentos: todas as compras parceladas, o que falta e o compromisso dos próximos meses.
 * Você pode corrigir um parcelamento (nº de parcelas, fatura da 1ª) ou adicionar um que o
 * banco não mostra. Depois de cada edição, as parcelas previstas são refeitas.
 */
import type { InstallmentGroup, InstallmentsResponse, PlanInput } from '../../shared/api-types';
import { addMonths, openBill } from '../../shared/billing-cycle';
import { prettyName } from '../../shared/display';
import type { Env } from '../env';
import { rebuildProjections } from '../sync/projections';
import { loadCommon, todayBr } from './views';

type Row = {
  id: string;
  source: string;
  card_id: string;
  installment_group: string;
  installment_number: number;
  installment_total: number;
  bill_reference: string | null;
  amount_cents: number;
  description_bank: string;
  name_user: string | null;
  name_ai: string | null;
  purchase_date: string;
  holder: InstallmentGroup['holder'];
  category_id: string | null;
};

export async function installmentsView(env: Env): Promise<InstallmentsResponse> {
  const today = todayBr();
  const common = await loadCommon(env);
  const [rows, plans] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, source, card_id, installment_group, installment_number, installment_total,
              COALESCE(bill_reference_user, bill_reference) AS bill_reference,
              amount_cents, description_bank, name_user, name_ai, purchase_date, holder, category_id
         FROM transactions
        WHERE source IN ('card','projected') AND kind = 'expense' AND excluded = 0
          AND installment_group IS NOT NULL AND installment_total > 1
        ORDER BY installment_number`,
    ),
    env.DB.prepare('SELECT id, kind, card_id, group_key, total_cents FROM installment_plans WHERE active = 1'),
  ]);

  const cardName = new Map(common.cards.map((c) => [c.id, c.institution]));
  // Fatura aberta de cada cartão: dali em diante, a parcela ainda vai ser cobrada.
  const openRef = new Map<string, string>();
  for (const c of common.cards) {
    const closingDay = c.closing_day_user ?? c.closing_day_bank;
    const dueDay = c.due_day_user ?? c.due_day_bank;
    openRef.set(c.id, closingDay && dueDay ? openBill(today, { closingDay, dueDay }).reference : today.slice(0, 7));
  }
  const planBy = new Map<string, { id: string; kind: 'manual' | 'fix'; totalCents: number | null }>();
  for (const p of plans!.results as { id: string; kind: 'manual' | 'fix'; card_id: string; group_key: string | null; total_cents: number | null }[]) {
    planBy.set(`${p.card_id}|${p.kind === 'manual' ? `plan:${p.id}` : p.group_key}`, { id: p.id, kind: p.kind, totalCents: p.total_cents });
  }

  const groups = new Map<string, InstallmentGroup>();
  for (const r of rows!.results as Row[]) {
    if (!r.bill_reference) continue;
    const key = `${r.card_id}|${r.installment_group}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        cardId: r.card_id,
        cardName: cardName.get(r.card_id) ?? '',
        groupKey: r.installment_group,
        name: r.name_user ?? r.name_ai ?? prettyName(r.description_bank),
        holder: r.holder,
        categoryId: r.category_id,
        total: r.installment_total,
        amountCents: r.amount_cents,
        purchaseDate: r.purchase_date,
        firstRef: r.bill_reference,
        lastRef: r.bill_reference,
        items: [],
        remainingCount: 0,
        remainingCents: 0,
        plan: planBy.get(key) ?? null,
      };
      groups.set(key, g);
    }
    if (g.items.some((i) => i.n === r.installment_number)) continue; // parcela repetida pelo banco
    g.items.push({ n: r.installment_number, ref: r.bill_reference, projected: r.source === 'projected' });
    g.total = Math.max(g.total, r.installment_total);
    if (r.bill_reference < g.firstRef) g.firstRef = r.bill_reference;
    if (r.bill_reference > g.lastRef) g.lastRef = r.bill_reference;
    if (r.bill_reference >= (openRef.get(r.card_id) ?? '')) {
      g.remainingCount++;
      g.remainingCents += r.amount_cents;
    }
  }

  // Parcelamentos do adicional não aparecem.
  const list = [...groups.values()].filter((g) => g.holder !== 'additional').sort((a, b) => b.remainingCents - a.remainingCents || b.lastRef.localeCompare(a.lastRef));

  // Próximos 6 meses a partir da fatura aberta mais próxima.
  const start = [...openRef.values()].sort()[0] ?? today.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(start, i)).map((reference) => {
    let mine = 0;
    let additional = 0;
    let ending = 0;
    for (const g of list) {
      for (const it of g.items) {
        if (it.ref !== reference) continue;
        if (g.holder === 'additional') additional += g.amountCents;
        else mine += g.amountCents;
        if (it.n === g.total) ending++;
      }
    }
    return { reference, mineCents: mine, additionalCents: additional, ending };
  });

  return {
    today,
    months,
    groups: list,
    cards: common.cards.map((c) => ({
      id: c.id,
      name: c.institution,
      hasAdditional: common.withAdditional.has(c.id),
      closingDay: c.closing_day_user ?? c.closing_day_bank,
      dueDay: c.due_day_user ?? c.due_day_bank,
    })),
  };
}

/** Cria ou atualiza um parcelamento seu (manual) ou a correção de um que o app acompanha. */
export async function savePlan(env: Env, id: string | null, v: PlanInput, actor: string): Promise<string> {
  const kind = v.groupKey ? 'fix' : 'manual';
  let planId = id;
  if (!planId && kind === 'fix') {
    const existing = await env.DB.prepare("SELECT id FROM installment_plans WHERE kind = 'fix' AND card_id = ? AND group_key = ? AND active = 1")
      .bind(v.cardId, v.groupKey)
      .first<{ id: string }>();
    planId = existing?.id ?? null;
  }
  planId ??= crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO installment_plans (id, card_id, kind, group_key, name, amount_cents, total_cents, total, purchase_date, first_ref, holder, category_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET card_id = excluded.card_id, name = excluded.name, amount_cents = excluded.amount_cents,
         total_cents = excluded.total_cents,
         total = excluded.total, purchase_date = excluded.purchase_date, first_ref = excluded.first_ref,
         holder = excluded.holder, category_id = excluded.category_id, active = 1`,
    ).bind(planId, v.cardId, kind, v.groupKey ?? null, v.name, v.amountCents, v.totalCents ?? null, v.total, v.purchaseDate ?? null, v.firstRef, v.holder, v.categoryId ?? null),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'installment.save', JSON.stringify({ id: planId, ...v })),
  ]);
  await rebuildProjections(env, [v.cardId]);
  return planId;
}

export async function removePlan(env: Env, id: string, actor: string) {
  const p = await env.DB.prepare('SELECT card_id FROM installment_plans WHERE id = ?').bind(id).first<{ card_id: string }>();
  if (!p) return;
  await env.DB.batch([
    env.DB.prepare('UPDATE installment_plans SET active = 0 WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'installment.remove', id),
  ]);
  await rebuildProjections(env, [p.card_id]);
}
