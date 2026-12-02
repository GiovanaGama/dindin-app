/**
 * Respostas prontas para as telas de Início e Fatura.
 * Regra central: cartão conta pela fatura (mês do vencimento); compras do adicional ficam de fora.
 */
import type { AllBillsResponse, BillResponse, BillStatus, CardSummary, CategorySlice, HomeResponse, MonthBill, TxItem } from '../../shared/api-types';
import { addMonths, billClosingIn, openBill, type CardDays } from '../../shared/billing-cycle';
import { daysBetween, nextBusinessDay } from '../../shared/dates';
import { prettyName } from '../../shared/display';
import type { Env } from '../env';
import { brDate } from '../sync/map';
import { budgetBase, monthSummary } from './account';
import { MINE_SQL } from './income';
import { VISIBLE_FROM, clampMonth } from '../../shared/config';
import { reservesView } from './reserves';
import { memo } from '../memo';

const LOOK: Record<string, { short: string; color: string }> = {
  Nubank: { short: 'Nu', color: '#7A3FB8' },
  Inter: { short: 'In', color: '#A84F0C' },
  Itaú: { short: 'It', color: '#0E7490' },
  'Mercado Pago': { short: 'MP', color: '#3451D1' },
  'Banco do Brasil': { short: 'BB', color: '#6B5A00' },
};

export type CardRow = {
  id: string;
  institution: string;
  closing_day_bank: number | null;
  closing_day_user: number | null;
  due_day_bank: number | null;
  due_day_user: number | null;
  limit_cents: number | null;
  available_cents: number | null;
};

type SumRow = {
  card_id: string;
  ref: string | null;
  mine: number;
  additional: number;
  mine_posted: number;
  additional_posted: number;
  n: number;
};

// Gasto = compra ou estorno que conta (não marcado como "não conta").
const SPEND = "kind IN ('expense','refund') AND excluded = 0";
const REF = 'COALESCE(bill_reference_user, bill_reference)';

export const todayBr = () => brDate(new Date().toISOString());

function days(c: CardRow): CardDays | null {
  const closingDay = c.closing_day_user ?? c.closing_day_bank;
  const dueDay = c.due_day_user ?? c.due_day_bank;
  return closingDay && dueDay ? { closingDay, dueDay } : null;
}

function summary(c: CardRow, today: string, sums?: Map<string, SumRow>, holidays?: ReadonlyMap<string, string>): CardSummary {
  const look = LOOK[c.institution] ?? { short: c.institution.slice(0, 2), color: '#5A6170' };
  const d = days(c);
  const ob = d ? openBill(today, d) : null;
  return {
    id: c.id,
    name: c.institution,
    short: look.short,
    color: look.color,
    closingDay: d?.closingDay ?? null,
    dueDay: d?.dueDay ?? null,
    open: ob
      ? {
          closeDate: ob.closeDate,
          dueDate: ob.dueDate,
          adjustedDueDate: nextBusinessDay(ob.dueDate, holidays ?? new Map()).adjusted,
          reference: ob.reference,
          daysToClose: daysBetween(today, ob.closeDate),
          mineCents: sums?.get(`${c.id}|${ob.reference}`)?.mine ?? 0,
        }
      : null,
    limitCents: c.limit_cents,
    availableCents: c.available_cents,
  };
}

/** A fatura de um cartão que vence no mês `ref`. */
function billFor(ref: string, d: CardDays) {
  const closeMonth = d.dueDay > d.closingDay ? ref : addMonths(ref, -1);
  const [y, m] = closeMonth.split('-').map(Number) as [number, number];
  return billClosingIn(y, m, d);
}

function statusOf(today: string, closeDate: string | null, adjustedDue: string | null): BillStatus {
  if (!closeDate || today <= closeDate) return 'open';
  if (adjustedDue && today > adjustedDue) return 'past';
  return 'closed';
}

export async function loadCommon(env: Env) {
  return memo(env, 'loadCommon', async () => {
  const [cards, sums, bills, hol, fin, ovr] = await env.DB.batch([
    env.DB.prepare(
      `SELECT c.id, cn.institution, c.closing_day_bank, c.closing_day_user, c.due_day_bank, c.due_day_user,
              c.limit_cents, c.available_cents
         FROM cards c JOIN connections cn ON cn.id = c.connection_id ORDER BY cn.institution`,
    ),
    env.DB.prepare(
      `SELECT card_id, ${REF} AS ref,
              SUM(CASE WHEN holder = 'additional' THEN 0 ELSE amount_cents END) AS mine,
              SUM(CASE WHEN holder = 'additional' THEN amount_cents ELSE 0 END) AS additional,
              SUM(CASE WHEN holder = 'additional' OR pending = 1 THEN 0 ELSE amount_cents END) AS mine_posted,
              SUM(CASE WHEN holder = 'additional' AND pending = 0 THEN amount_cents ELSE 0 END) AS additional_posted,
              COUNT(*) AS n
         FROM transactions WHERE source IN ('card','projected') AND ${SPEND} GROUP BY 1, 2`,
    ),
    env.DB.prepare('SELECT card_id, reference, total_cents FROM card_bills'),
    env.DB.prepare('SELECT date, name FROM holidays'),
    env.DB.prepare('SELECT DISTINCT card_id FROM card_finals WHERE card_id IS NOT NULL'),
    env.DB.prepare('SELECT card_id, reference, mine_cents FROM bill_overrides'),
  ]);
  const holidays = new Map((hol!.results as { date: string; name: string }[]).map((h) => [h.date, h.name]));
  const sumMap = new Map((sums!.results as SumRow[]).map((s) => [`${s.card_id}|${s.ref}`, s]));
  // O Mercado Pago já teve duas faturas no mesmo mês (mudou o vencimento): somamos.
  const bankMap = new Map<string, number>();
  for (const b of bills!.results as { card_id: string; reference: string; total_cents: number }[]) {
    const k = `${b.card_id}|${b.reference}`;
    bankMap.set(k, (bankMap.get(k) ?? 0) + b.total_cents);
  }
  const withAdditional = new Set((fin!.results as { card_id: string }[]).map((r) => r.card_id));
  const overrides = new Map((ovr!.results as { card_id: string; reference: string; mine_cents: number }[]).map((o) => [`${o.card_id}|${o.reference}`, o.mine_cents]));
  return { cards: cards!.results as CardRow[], sumMap, bankMap, holidays, withAdditional, overrides };
  });
}

export function monthBill(c: CardRow, ref: string, today: string, common: Awaited<ReturnType<typeof loadCommon>>): MonthBill & { cycleStart: string | null; count: number } {
  const s = summary(c, today);
  const d = days(c);
  const b = d ? billFor(ref, d) : null;
  const adj = b ? nextBusinessDay(b.dueDate, common.holidays) : null;
  const sum = common.sumMap.get(`${c.id}|${ref}`);
  const status = statusOf(today, b?.closeDate ?? null, adj?.adjusted ?? null);
  // Fatura fechada: pendente que ainda não virou lançamento não entrou nela.
  const closed = status !== 'open';
  const bank = common.bankMap.get(`${c.id}|${ref}`) ?? null;
  // Sua parte informada por você vale mais que a soma das compras detalhadas.
  const override = closed && bank != null ? (common.overrides.get(`${c.id}|${ref}`) ?? null) : null;
  const mine = override ?? (closed ? sum?.mine_posted : sum?.mine) ?? 0;
  const additional = override != null ? bank! - override : ((closed ? sum?.additional_posted : sum?.additional) ?? 0);
  // O adicional não existe para você: o valor da fatura é o do banco menos a parte do adicional.
  const bankMine = bank != null ? bank - additional : null;
  const gap = closed && bankMine != null ? bankMine - mine : null;
  const hasAdditional = common.withAdditional.has(c.id);
  return {
    cardId: c.id,
    name: s.name,
    short: s.short,
    color: s.color,
    status,
    closeDate: b?.closeDate ?? null,
    cycleStart: b?.cycleStart ?? null,
    dueDate: b?.dueDate ?? null,
    adjustedDueDate: adj?.adjusted ?? null,
    adjustedReason: adj?.moved ? (adj.reason ?? null) : null,
    mineCents: mine,
    additionalCents: additional,
    bankTotalCents: bankMine,
    gapCents: gap,
    notBilledCents: closed ? (sum?.mine ?? 0) + (sum?.additional ?? 0) - mine - additional : 0,
    hasAdditional,
    totalCents: mine + (gap ?? 0),
    mineOverrideCents: override,
    count: sum?.n ?? 0,
  };
}

/** Mês padrão do Início: o do próximo vencimento a partir de hoje. */
function defaultReference(cards: CardRow[], today: string): string {
  let best: string | null = null;
  for (const c of cards) {
    const d = days(c);
    if (!d) continue;
    const ob = openBill(today, d);
    const prev = billFor(addMonths(ob.reference, -1), d);
    const ref = prev.dueDate >= today ? prev.reference : ob.reference;
    if (!best || ref < best) best = ref;
  }
  return best ?? today.slice(0, 7);
}

export async function homeView(env: Env, refParam?: string): Promise<HomeResponse> {
  const today = todayBr();
  const common = await loadCommon(env);
  const ref = clampMonth(refParam && /^\d{4}-\d{2}$/.test(refParam) ? refParam : defaultReference(common.cards, today));

  const [cats, accs, conns] = await env.DB.batch([
    env.DB.prepare(
      `SELECT t.category_id AS id, COALESCE(c.name, 'Sem categoria') AS name, COALESCE(c.color, '#C5CAD3') AS color,
              SUM(${MINE_SQL}) AS cents
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.source IN ('card','projected') AND t.${SPEND} AND t.holder IS NOT 'additional' AND COALESCE(t.bill_reference_user, t.bill_reference) = ?
        GROUP BY 1 ORDER BY cents DESC`,
    ).bind(ref),
    env.DB.prepare(
      `SELECT cn.institution AS name, SUM(a.balance_cents) AS balanceCents
         FROM accounts a JOIN connections cn ON cn.id = a.connection_id GROUP BY cn.institution ORDER BY balanceCents DESC`,
    ),
    env.DB.prepare('SELECT institution, status, last_sync_at FROM connections'),
  ]);

  const bills = common.cards.map((c) => monthBill(c, ref, today, common)).filter((b) => b.dueDate?.startsWith(ref));
  bills.sort((a, b) => (a.adjustedDueDate ?? '').localeCompare(b.adjustedDueDate ?? ''));
  const connRows = conns!.results as { institution: string; status: string; last_sync_at: string | null }[];
  const syncs = connRows.map((r) => r.last_sync_at).filter(Boolean) as string[];

  // Orçamento do cartão por mês de fatura: só aparece depois que você cadastra a renda fixa.
  const openRefs = [...new Set(common.cards.map((c) => summary(c, today).open?.reference).filter(Boolean) as string[])];
  const byRef: NonNullable<HomeResponse['budget']>['byRef'] = {};
  // Tudo em paralelo (cada consulta repetida roda uma vez só, ver memo.ts).
  const [budgets, monthRes, monthSum] = await Promise.all([
    Promise.all(
      openRefs.map(async (r) => {
        const [base, res] = await Promise.all([budgetBase(env, r), reservesView(env, r)]);
        return { r, base, res };
      }),
    ),
    reservesView(env, ref),
    monthSummary(env, ref),
  ]);
  for (const { r, base, res } of budgets) {
    if (!base) continue;
    const billsCents = common.cards
      .map((c) => monthBill(c, r, today, common))
      .filter((b) => b.dueDate?.startsWith(r))
      .reduce((s, b) => s + b.totalCents, 0);
    byRef[r] = { ...base, billsCents, reservedLeftCents: res.totals.leftCents };
  }

  // Disponível por categoria: reservas ligadas a uma categoria, no mês da fatura.
  const leftByCat = new Map<string, number>();
  for (const r of monthRes.items) {
    if (r.linkKind === 'category' && r.linkValue) leftByCat.set(r.linkValue, (leftByCat.get(r.linkValue) ?? 0) + r.leftCents);
  }

  return {
    today,
    budget: Object.keys(byRef).length ? { byRef } : null,
    lastSyncAt: syncs.length ? syncs.sort()[0]! : null,
    reconnect: connRows.filter((r) => r.status !== 'ok').map((r) => r.institution),
    cards: common.cards.map((c) => summary(c, today, common.sumMap, common.holidays)).sort((a, b) => (a.open?.daysToClose ?? 99) - (b.open?.daysToClose ?? 99)),
    month: {
      reference: ref,
      bills: bills.map(({ cycleStart: _c, count: _n, ...b }) => b),
      totalMineCents: bills.reduce((s, b) => s + b.totalCents, 0),
      categories: (cats!.results as CategorySlice[])
        .filter((c) => c.cents > 0)
        .map((c) => ({ ...c, reservedLeftCents: c.id && leftByCat.has(c.id) ? leftByCat.get(c.id)! : null })),
    },
    accounts: accs!.results as HomeResponse['accounts'],
    summary: monthSum,
  };
}

type TxRow = {
  id: string;
  description_bank: string;
  name_user: string | null;
  name_ai: string | null;
  purchase_date: string;
  posted_date: string | null;
  amount_cents: number;
  kind: string;
  category: string | null;
  installment_number: number | null;
  installment_total: number | null;
  holder: TxItem['holder'];
  needs_review: number;
  pending: number;
  excluded: number;
  source: string;
  shared_pct: number | null;
};

function txItem(r: TxRow): TxItem {
  return {
    id: r.id,
    name: r.name_user ?? r.name_ai ?? prettyName(r.description_bank),
    description: r.description_bank,
    // Parcela: a data que importa é a do lançamento nesta fatura, não a da compra original.
    // Parcela: a data que importa é a do lançamento nesta fatura (prevista: ainda sem data).
    date: r.installment_total ? (r.posted_date ?? r.purchase_date) : r.purchase_date,
    amountCents: r.amount_cents,
    kind: r.kind,
    category: r.category,
    installment: r.installment_total && r.installment_number ? `${r.installment_number} de ${r.installment_total}` : null,
    holder: r.holder,
    needsReview: !!r.needs_review,
    pending: !!r.pending,
    excluded: !!r.excluded,
    sharedPct: r.shared_pct,
    projected: r.source === 'projected',
  };
}

export async function billView(env: Env, cardId: string, refParam?: string): Promise<BillResponse | null> {
  const today = todayBr();
  const common = await loadCommon(env);
  const card = common.cards.find((c) => c.id === cardId);
  if (!card) return null;
  const s = summary(card, today, common.sumMap, common.holidays);
  const ref = clampMonth(refParam && /^\d{4}-\d{2}$/.test(refParam) ? refParam : (s.open?.reference ?? today.slice(0, 7)));

  const rows = (
    await env.DB.prepare(
      `SELECT t.id, t.description_bank, t.name_user, t.name_ai, t.purchase_date, t.posted_date, t.amount_cents, t.kind,
              c.name AS category, t.installment_number, t.installment_total, t.holder, t.needs_review, t.pending, t.excluded, t.source, t.shared_pct
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.card_id = ? AND COALESCE(t.bill_reference_user, t.bill_reference) = ?
        ORDER BY COALESCE(CASE WHEN t.installment_total IS NOT NULL THEN t.posted_date END, t.purchase_date) DESC, t.amount_cents DESC`,
    )
      .bind(cardId, ref)
      .all<TxRow>()
  ).results.map(txItem);

  const spend = (t: TxItem) => (t.kind === 'expense' || t.kind === 'refund') && !t.excluded;
  const counts = (t: TxItem) => spend(t) && !(closed && t.pending);
  // Linha do tempo de 5 meses, sem passar antes do primeiro mês visível.
  let first = addMonths(ref, -2);
  if (first < VISIBLE_FROM) first = VISIBLE_FROM;
  const timeline = [0, 1, 2, 3, 4].map((n) => {
    const r = addMonths(first, n);
    const b = monthBill(card, r, today, common);
    return { reference: r, status: b.status, mineCents: b.totalCents };
  });

  const bill = monthBill(card, ref, today, common);
  const closed = bill.status !== 'open';
  return {
    today,
    card: s,
    cards: common.cards.map((c) => ({ id: c.id, name: c.institution })),
    timeline,
    bill: { ...bill, reference: ref },
    transactions: rows.filter((t) => counts(t) && t.holder !== 'additional'),
    additional: [], // compras do adicional não são mostradas; só o total (bill.additionalCents)
    notBilled: rows.filter((t) => (t.kind === 'expense' || t.kind === 'refund') && !counts(t) && t.holder !== 'additional'),
    payments: rows.filter((t) => t.kind === 'bill_payment'),
  };
}

/** Cartão → Todos: as faturas de todos os cartões que vencem no mês e todas as compras delas. */
export async function allBillsView(env: Env, refParam?: string): Promise<AllBillsResponse> {
  const today = todayBr();
  const common = await loadCommon(env);
  const ref = clampMonth(refParam && /^\d{4}-\d{2}$/.test(refParam) ? refParam : defaultReference(common.cards, today));
  const [rows, review] = await env.DB.batch([
    env.DB.prepare(
      `SELECT t.id, t.card_id, t.description_bank, t.name_user, t.name_ai, t.purchase_date, t.posted_date, t.amount_cents, t.kind,
              c.name AS category, t.installment_number, t.installment_total, t.holder, t.needs_review, t.pending, t.excluded, t.source, t.shared_pct
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.source IN ('card','projected') AND t.kind IN ('expense','refund') AND t.excluded = 0 AND t.holder IS NOT 'additional'
          AND COALESCE(t.bill_reference_user, t.bill_reference) = ?
        ORDER BY COALESCE(CASE WHEN t.installment_total IS NOT NULL THEN t.posted_date END, t.purchase_date) DESC, t.amount_cents DESC`,
    ).bind(ref),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM transactions t WHERE t.needs_review = 1 AND t.source = 'card' AND t.holder IS NOT 'additional'
          AND COALESCE(t.bill_reference_user, t.bill_reference) >= '${VISIBLE_FROM}'`,
    ),
  ]);
  const bills = common.cards.map((c) => monthBill(c, ref, today, common));
  bills.sort((a, b) => (a.adjustedDueDate ?? '').localeCompare(b.adjustedDueDate ?? ''));
  const closed = new Set(bills.filter((b) => b.status !== 'open').map((b) => b.cardId));
  const name = new Map(common.cards.map((c) => [c.id, c.institution]));
  const transactions = (rows!.results as (TxRow & { card_id: string })[])
    // Fatura fechada: pendente que não entrou não conta (igual à tela de um cartão).
    .filter((r) => !(closed.has(r.card_id) && r.pending))
    .map((r) => ({ ...txItem(r), cardId: r.card_id, origin: name.get(r.card_id) ?? '' }));
  const shown = bills.filter((b) => b.dueDate?.startsWith(ref) || b.totalCents !== 0);
  return {
    today,
    reference: ref,
    cards: common.cards.map((c) => ({ id: c.id, name: c.institution })),
    bills: shown.map((b) => ({ cardId: b.cardId, name: b.name, status: b.status, adjustedDueDate: b.adjustedDueDate, totalCents: b.totalCents })),
    totalCents: shown.reduce((s, b) => s + b.totalCents, 0),
    transactions,
    reviewCount: (review!.results[0] as { n: number }).n,
  };
}
