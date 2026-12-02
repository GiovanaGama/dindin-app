/**
 * Aba Conta: saldo, renda fixa, contas fixas e o checklist de pagamentos do mês.
 *
 * O checklist é montado na hora a partir das faturas e das contas fixas, e só o "pago"
 * fica guardado (checklist_items). IDs determinísticos: "2026-12:card:<id>", "2026-12:fixed:<id>".
 */
import type { AccountResponse, ChecklistItem, FixedBill, Income, Method } from '../../shared/api-types';
import { fixedDue } from '../../shared/checklist';
import { amountFor } from '../../shared/monthly';
import { monthIncome } from './income';
import { clampMonth } from '../../shared/config';
import type { Env } from '../env';
import { loadCommon, monthBill, todayBr } from './views';
import { memo } from '../memo';

const METHOD_LABEL: Record<Method, string> = { boleto: 'Boleto', pix: 'Pix', debito_automatico: 'Débito automático' };

type StoredItem = { id: string; paid_at: string | null; paid_source: 'auto' | 'user' | null };

export async function accountView(env: Env, monthParam?: string): Promise<AccountResponse> {
  const today = todayBr();
  const month = clampMonth(monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : today.slice(0, 7));
  const common = await loadCommon(env);

  const [accs, inc, fix, stored] = await env.DB.batch([
    env.DB.prepare(
      `SELECT a.id, cn.institution || CASE WHEN a.name LIKE '%poupança' THEN ' poupança' ELSE '' END AS name, a.balance_cents AS balanceCents
         FROM accounts a JOIN connections cn ON cn.id = a.connection_id ORDER BY a.balance_cents DESC, cn.institution`,
    ),
    env.DB.prepare('SELECT id, name, amount_cents, day, account_id FROM incomes WHERE active = 1 ORDER BY day'),
    env.DB.prepare('SELECT id, name, method, amount_cents, estimated, due_day, account_id FROM fixed_bills WHERE active = 1 ORDER BY due_day'),
    env.DB.prepare('SELECT id, paid_at, paid_source FROM checklist_items WHERE month = ?').bind(month),
  ]);

  const monthly = await monthlyEntries(env);
  const incomes: Income[] = (inc!.results as { id: string; name: string; amount_cents: number; day: number; account_id: string | null }[]).map((r) => {
    const a = amountFor(month, r.amount_cents, monthly.get(`income|${r.id}`) ?? []);
    return {
      id: r.id,
      name: r.name,
      amountCents: a.amountCents,
      baseCents: r.amount_cents,
      source: a.source,
      fromMonth: a.fromMonth,
      day: r.day,
      accountId: r.account_id,
    };
  });
  const fixedBills: FixedBill[] = (
    fix!.results as { id: string; name: string; method: Method; amount_cents: number; estimated: number; due_day: number; account_id: string | null }[]
  ).map((r) => {
    const a = amountFor(month, r.amount_cents, monthly.get(`fixed|${r.id}`) ?? []);
    return {
      id: r.id,
      name: r.name,
      method: r.method,
      amountCents: a.amountCents,
      baseCents: r.amount_cents,
      source: a.source,
      fromMonth: a.fromMonth,
      estimated: !!r.estimated,
      dueDay: r.due_day,
      accountId: r.account_id,
    };
  });
  const storedMap = new Map((stored!.results as StoredItem[]).map((s) => [s.id, s]));
  const accName = new Map((accs!.results as { id: string; name: string }[]).map((a) => [a.id, a.name]));

  const items: ChecklistItem[] = [];

  // ---- faturas que vencem no mês ----
  for (const c of common.cards) {
    const b = monthBill(c, month, today, common);
    if (!b.dueDate?.startsWith(month) || !b.adjustedDueDate || !b.closeDate) continue;
    // Só a sua parte (o adicional não existe para você).
    const amount = b.totalCents;
    if (amount <= 0 && b.status !== 'open') continue;
    const id = `${month}:card:${c.id}`;
    const s = storedMap.get(id);
    // Pago só quando você marca (nada é lido da conta bancária).
    const paidAt = s?.paid_at ?? null;
    const paidSource = s?.paid_source ?? null;
    items.push({
      id,
      origin: 'card_bill',
      name: `Fatura ${b.name}`,
      detail: b.status === 'open' ? `Aberta · fecha ${b.closeDate.slice(8, 10)}/${b.closeDate.slice(5, 7)}` : 'Fechada',
      amountCents: amount,
      amountNote: b.status === 'open' ? 'pode mudar' : null,
      dueDate: b.dueDate,
      adjustedDueDate: b.adjustedDueDate,
      adjustedReason: b.adjustedReason,
      paidAt,
      paidSource,
      cardId: c.id,
      fixedBillId: null,
    });
  }

  // ---- contas fixas ----
  for (const f of fixedBills) {
    const due = fixedDue(month, f.dueDay, f.method, common.holidays);
    const id = `${month}:fixed:${f.id}`;
    const s = storedMap.get(id);
    const paidAt = s?.paid_at ?? null;
    const paidSource = s?.paid_source ?? null;
    items.push({
      id,
      origin: 'fixed_bill',
      name: f.name,
      detail: [METHOD_LABEL[f.method], f.accountId ? `conta ${accName.get(f.accountId) ?? ''}`.trim() : null].filter(Boolean).join(' · '),
      amountCents: f.amountCents,
      amountNote: f.estimated ? 'valor estimado' : null,
      dueDate: due.original,
      adjustedDueDate: due.adjusted,
      adjustedReason: due.moved ? (due.reason ?? null) : null,
      paidAt,
      paidSource,
      cardId: null,
      fixedBillId: f.id,
    });
  }

  items.sort((a, b) => a.adjustedDueDate.localeCompare(b.adjustedDueDate) || a.name.localeCompare(b.name));
  const mi = await monthIncome(env, month);
  const incomeCents = incomes.reduce((s, i) => s + i.amountCents, 0);
  const fixedCents = fixedBills.reduce((s, f) => s + f.amountCents, 0);
  return {
    today,
    month,
    accounts: accs!.results as AccountResponse['accounts'],
    incomes,
    fixedBills,
    checklist: items,
    partner: { shareCents: mi.partnerShareCents, extrasCents: mi.partnerExtrasCents, totalCents: mi.partnerCents },
    totals: {
      incomeCents,
      partnerCents: mi.partnerCents,
      entradasCents: mi.entradasCents,
      fixedCents,
      availableCents: mi.entradasCents - fixedCents,
      checklistCents: items.reduce((s, i) => s + i.amountCents, 0),
      paidCents: items.filter((i) => i.paidAt).reduce((s, i) => s + i.amountCents, 0),
    },
  };
}

/** Marcar ou desmarcar como pago. */
export async function setPaid(env: Env, itemId: string, paid: boolean, actor: string) {
  const m = /^(\d{4}-\d{2}):(card|fixed):(.+)$/.exec(itemId);
  if (!m) throw new Error('item inválido');
  const [, month, kind, ref] = m as unknown as [string, string, 'card' | 'fixed', string];
  const view = await accountView(env, month);
  const it = view.checklist.find((i) => i.id === itemId);
  if (!it) throw new Error('item não está no checklist deste mês');
  const paidAt = paid ? todayBr() : null;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO checklist_items (id, month, origin, card_id, fixed_bill_id, name, amount_cents, due_date, adjusted_due_date, paid_at, paid_source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'user')
       ON CONFLICT(id) DO UPDATE SET paid_at = excluded.paid_at, paid_source = 'user', paid_tx_id = NULL`,
    ).bind(
      itemId,
      month,
      kind === 'card' ? 'card_bill' : 'fixed_bill',
      kind === 'card' ? ref : null,
      kind === 'fixed' ? ref : null,
      it.name,
      it.amountCents,
      it.dueDate,
      it.adjustedDueDate,
      paidAt,
    ),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'checklist.paid', JSON.stringify({ itemId, paid })),
  ]);
}

// ---- cadastro de renda e contas fixas ----

export type IncomeInput = { name: string; amountCents: number; day: number; accountId?: string | null };
export type FixedInput = { name: string; method: Method; amountCents: number; estimated: boolean; dueDay: number; accountId?: string | null };

export async function saveIncome(env: Env, id: string | null, v: IncomeInput, actor: string) {
  const newId = id ?? crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO incomes (id, name, amount_cents, day, account_id) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, amount_cents = excluded.amount_cents, day = excluded.day, account_id = excluded.account_id`,
    ).bind(newId, v.name, v.amountCents, v.day, v.accountId ?? null),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'income.save', JSON.stringify({ id: newId, ...v })),
  ]);
  return newId;
}

export async function saveFixed(env: Env, id: string | null, v: FixedInput, actor: string) {
  const newId = id ?? crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO fixed_bills (id, name, method, amount_cents, estimated, due_day, account_id) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, method = excluded.method, amount_cents = excluded.amount_cents,
         estimated = excluded.estimated, due_day = excluded.due_day, account_id = excluded.account_id`,
    ).bind(newId, v.name, v.method, v.amountCents, v.estimated ? 1 : 0, v.dueDay, v.accountId ?? null),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'fixed.save', JSON.stringify({ id: newId, ...v })),
  ]);
  return newId;
}

/** Remover = desativar (o histórico do checklist continua). */
export async function archive(env: Env, table: 'incomes' | 'fixed_bills' | 'reserves', id: string, actor: string) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${table} SET active = 0 WHERE id = ?`).bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, `${table}.archive`, id),
  ]);
}

/** Todos os valores por mês, agrupados por "tipo|id". */
export async function monthlyEntries(env: Env): Promise<Map<string, { month: string; amountCents: number }[]>> {
  return memo(env, 'monthlyEntries', async () => {
  const rows = await env.DB.prepare('SELECT kind, item_id, month, amount_cents FROM monthly_amounts').all<{
    kind: string;
    item_id: string;
    month: string;
    amount_cents: number;
  }>();
  const map = new Map<string, { month: string; amountCents: number }[]>();
  for (const r of rows.results) {
    const k = `${r.kind}|${r.item_id}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push({ month: r.month, amountCents: r.amount_cents });
  }
  return map;
  });
}

/** Valor de um mês (null apaga e volta a repetir o mês anterior). */
export async function setMonthlyAmount(env: Env, kind: 'income' | 'fixed' | 'reserve', id: string, month: string, cents: number | null, actor: string) {
  await env.DB.batch([
    cents == null
      ? env.DB.prepare('DELETE FROM monthly_amounts WHERE kind = ? AND item_id = ? AND month = ?').bind(kind, id, month)
      : env.DB.prepare(
          `INSERT INTO monthly_amounts (kind, item_id, month, amount_cents) VALUES (?, ?, ?, ?)
           ON CONFLICT(kind, item_id, month) DO UPDATE SET amount_cents = excluded.amount_cents, created_at = CURRENT_TIMESTAMP`,
        ).bind(kind, id, month, cents),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'amount.month', JSON.stringify({ kind, id, month, cents })),
  ]);
}

/** Para o contador do Início: renda e contas fixas de um mês (com os valores daquele mês). */
export async function budgetBase(env: Env, month: string): Promise<{ incomeCents: number; fixedCents: number } | null> {
  return memo(env, `budgetBase|${month}`, async () => {
  const [inc, fix] = await env.DB.batch([
    env.DB.prepare('SELECT id, amount_cents FROM incomes WHERE active = 1'),
    env.DB.prepare('SELECT id, amount_cents FROM fixed_bills WHERE active = 1'),
  ]);
  const incomes = inc!.results as { id: string; amount_cents: number }[];
  const mi = await monthIncome(env, month);
  if (!incomes.length && !mi.entradasCents) return null;
  const monthly = await monthlyEntries(env);
  const sum = (rows: { id: string; amount_cents: number }[], kind: string) =>
    rows.reduce((s, r) => s + amountFor(month, r.amount_cents, monthly.get(`${kind}|${r.id}`) ?? []).amountCents, 0);
  // Entradas = renda fixa + Parceiro + variáveis lançadas.
  return { incomeCents: mi.entradasCents, fixedCents: sum(fix!.results as { id: string; amount_cents: number }[], 'fixed') };
  });
}

/** Entradas e contas fixas de um mês (com os valores daquele mês), para o resumo do Início. */
export async function monthSummary(env: Env, month: string) {
  return memo(env, `monthSummary|${month}`, async () => {
  const [inc, fix] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, amount_cents, day FROM incomes WHERE active = 1 ORDER BY day'),
    env.DB.prepare('SELECT id, name, method, amount_cents, estimated, due_day FROM fixed_bills WHERE active = 1 ORDER BY due_day'),
  ]);
  const monthly = await monthlyEntries(env);
  const mi = await monthIncome(env, month);
  return {
    incomes: (inc!.results as { id: string; name: string; amount_cents: number; day: number }[]).map((r) => {
      const a = amountFor(month, r.amount_cents, monthly.get(`income|${r.id}`) ?? []);
      return { name: r.name, day: r.day, amountCents: a.amountCents, source: a.source };
    }),
    partnerCents: mi.partnerCents,
    fixed: (fix!.results as { id: string; name: string; method: string; amount_cents: number; estimated: number; due_day: number }[]).map((r) => ({
      name: r.name,
      method: r.method,
      day: r.due_day,
      amountCents: amountFor(month, r.amount_cents, monthly.get(`fixed|${r.id}`) ?? []).amountCents,
      estimated: !!r.estimated,
    })),
  };
  });
}
