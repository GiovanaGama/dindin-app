/**
 * Entradas de um mês, sem nada automático da conta bancária:
 * - renda fixa: o valor cadastrado para o mês;
 * - Parceiro: a parte dele nas compras do casal das faturas que vencem no mês + extras lançados à mão;
 * (O dinheiro das publis fica à parte, nas Caixinhas, e não conta como renda.)
 */
import type { ManualIncome, PartnerResponse } from '../../shared/api-types';
import { prettyName } from '../../shared/display';
import { amountFor } from '../../shared/monthly';
import type { Env } from '../env';
import { monthlyEntries } from './account';
import { memo } from '../memo';

/** Parte do parceiro numa linha de transação (SQL), em centavos. */
export const PARTNER_SQL = 'CAST(ROUND(t.amount_cents * t.shared_pct / 100.0) AS INTEGER)';
/** Sua parte numa linha de transação (SQL): o valor inteiro menos a parte do parceiro. */
export const MINE_SQL = '(t.amount_cents - COALESCE(CAST(ROUND(t.amount_cents * t.shared_pct / 100.0) AS INTEGER), 0))';

const CASAL_WHERE = `t.shared_pct IS NOT NULL AND t.source IN ('card','projected') AND t.kind IN ('expense','refund')
  AND t.excluded = 0 AND t.holder IS NOT 'additional' AND COALESCE(t.bill_reference_user, t.bill_reference) = ?`;

export type MonthIncome = {
  fixed: { id: string; name: string; day: number; plannedCents: number; source: string }[];
  partnerShareCents: number;
  partnerExtrasCents: number;
  partnerCents: number;
  partnerExtras: ManualIncome[];
  /** Renda fixa + Parceiro. */
  entradasCents: number;
};

export async function monthIncome(env: Env, month: string): Promise<MonthIncome> {
  return memo(env, `monthIncome|${month}`, async () => {
  const [inc, share, manual] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, amount_cents, day FROM incomes WHERE active = 1 ORDER BY day'),
    env.DB.prepare(`SELECT COALESCE(SUM(${PARTNER_SQL}), 0) AS cents FROM transactions t WHERE ${CASAL_WHERE}`).bind(month),
    env.DB.prepare("SELECT id, description, amount_cents AS amountCents FROM manual_incomes WHERE month = ? AND kind = 'partner' ORDER BY created_at").bind(month),
  ]);
  const monthly = await monthlyEntries(env);
  const fixed = (inc!.results as { id: string; name: string; amount_cents: number; day: number }[]).map((r) => {
    const a = amountFor(month, r.amount_cents, monthly.get(`income|${r.id}`) ?? []);
    return { id: r.id, name: r.name, day: r.day, plannedCents: a.amountCents, source: a.source };
  });
  const partnerExtras = manual!.results as ManualIncome[];
  const sum = (l: ManualIncome[]) => l.reduce((s, r) => s + r.amountCents, 0);
  const partnerShareCents = (share!.results[0] as { cents: number }).cents;
  const partnerExtrasCents = sum(partnerExtras);
  const partnerCents = partnerShareCents + partnerExtrasCents;
  const entradasCents = fixed.reduce((s, f) => s + f.plannedCents, 0) + partnerCents;
  return { fixed, partnerShareCents, partnerExtrasCents, partnerCents, partnerExtras, entradasCents };
  });
}

/** Tela do parceiro: as compras do casal das faturas que vencem no mês e os extras. */
export async function partnerView(env: Env, month: string): Promise<PartnerResponse> {
  const [items, extras] = await env.DB.batch([
    env.DB.prepare(
      `SELECT t.id, t.name_user, t.name_ai, t.description_bank,
              COALESCE(t.posted_date, t.purchase_date) AS date, t.amount_cents AS amountCents, t.shared_pct AS sharedPct,
              ${PARTNER_SQL} AS shareCents, t.installment_number AS n, t.installment_total AS total,
              t.source = 'projected' AS projected, cn.institution AS card
         FROM transactions t LEFT JOIN cards k ON k.id = t.card_id LEFT JOIN connections cn ON cn.id = k.connection_id
        WHERE ${CASAL_WHERE}
        ORDER BY date DESC`,
    ).bind(month),
    env.DB.prepare("SELECT id, description, amount_cents AS amountCents FROM manual_incomes WHERE month = ? AND kind = 'partner' ORDER BY created_at").bind(month),
  ]);
  const list = (items!.results as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    name: (r.name_user as string | null) ?? (r.name_ai as string | null) ?? prettyName(r.description_bank as string),
    date: r.date as string,
    card: (r.card as string | null) ?? '',
    amountCents: r.amountCents as number,
    sharedPct: r.sharedPct as number,
    shareCents: r.shareCents as number,
    installment: r.total && (r.total as number) > 1 ? `${r.n} de ${r.total}` : null,
    projected: !!r.projected,
  }));
  const ex = extras!.results as ManualIncome[];
  const shareCents = list.reduce((s, i) => s + i.shareCents, 0);
  const extrasCents = ex.reduce((s, i) => s + i.amountCents, 0);
  return { month, items: list, extras: ex, shareCents, extrasCents, totalCents: shareCents + extrasCents };
}

export async function addManualIncome(
  env: Env,
  v: { month: string; kind: 'partner'; description: string; amountCents: number },
  actor: string,
) {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO manual_incomes (id, month, kind, description, amount_cents) VALUES (?, ?, ?, ?, ?)').bind(
      id,
      v.month,
      v.kind,
      v.description,
      v.amountCents,
    ),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'manual_income.add', JSON.stringify({ id, ...v })),
  ]);
  return id;
}

export async function removeManualIncome(env: Env, id: string, actor: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM manual_incomes WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'manual_income.remove', id),
  ]);
}
