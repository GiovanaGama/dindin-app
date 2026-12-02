/**
 * Sincroniza UMA conexão (um banco): contas, cartões, faturas fechadas e transações.
 *
 * Uma conexão por execução, de propósito: no plano grátis cada execução do Worker
 * pode fazer só 50 chamadas (Pluggy + banco somadas). Uma conexão usa ~15.
 * Todas as gravações vão em db.batch(), que conta como 1 consulta.
 *
 * Regra das edições: o que você mudou (categoria, nome, fatura) nunca é sobrescrito.
 */
import { and, eq, gte, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { drizzle } from 'drizzle-orm/d1';
import { accounts, auditLog, cardBills, cardFinals, cards, categories, categoryRules, connections, transactions } from '../db/schema';
import { merchantKey } from '../../shared/merchant';
import { rebuildProjections } from './projections';
import type { Env } from '../env';
import { getBills, getFullAccounts, getItem, getTransactions, pluggyApiKey } from '../pluggy/client';
import { institutionFrom } from '../pluggy/institution';
import { connectionStatus } from '../pluggy/webhook-events';
import { dayOf, mapAccountTx, mapCardTx, toCents, type MappedTx, type PluggyTx } from './map';

/** Primeira sincronização olha 1 ano para trás (parcelas de compras antigas vêm com a data da compra); as seguintes, 10 dias antes da última. */
const INITIAL_DAYS = 365;
const OVERLAP_DAYS = 10;
const CHUNK = 200;

const daysAgo = (from: Date, n: number) => new Date(from.getTime() - n * 86_400_000).toISOString().slice(0, 10);

export type SyncResult = {
  institution: string;
  from: string;
  to: string;
  accounts: number;
  cards: number;
  bills: number;
  transactions: number;
  removedPending: number;
};

export async function syncConnection(env: Env, connectionId: string, actor = 'cron'): Promise<SyncResult> {
  const db = drizzle(env.DB);
  const conn = (await db.select().from(connections).where(eq(connections.id, connectionId)))[0];
  if (!conn) throw new Error(`conexão ${connectionId} não existe`);

  const apiKey = await pluggyApiKey({ clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET });
  const [item, pAccounts] = await Promise.all([getItem(apiKey, conn.pluggyItemId), getFullAccounts(apiKey, conn.pluggyItemId)]);
  const inst = institutionFrom(item.connector?.name, pAccounts);

  const now = new Date();
  const to = daysAgo(now, -1); // amanhã, para não perder nada do dia por fuso
  const from = conn.lastSyncAt ? daysAgo(new Date(conn.lastSyncAt), OVERLAP_DAYS) : daysAgo(now, INITIAL_DAYS);

  const bankAccs = pAccounts.filter((a) => a.type === 'BANK');
  const creditAccs = pAccounts.filter((a) => a.type === 'CREDIT');

  // ---- leituras na Pluggy (em paralelo) ----
  const [billsByCard, txByAccount] = await Promise.all([
    Promise.all(creditAccs.map((a) => getBills(apiKey, a.id))),
    Promise.all(pAccounts.map((a) => fetchTx(apiKey, a.id, from, to, now))),
  ]);

  // ---- finais de cartão (adicionais) deste banco ----
  const [finals, rules, catRows] = await Promise.all([
    db.select().from(cardFinals).where(eq(cardFinals.institution, inst.slug)),
    db.select().from(categoryRules),
    db.select({ id: categories.id }).from(categories),
  ]);
  // Categoria que você apagou não volta pela sincronização: a compra fica sem categoria (Revisar).
  const catIds = new Set(catRows.map((c) => c.id));
  const ruleByKey = new Map(rules.map((r) => [r.pattern, r]));

  // ---- contas e cartões ----
  const writes: BatchItem<'sqlite'>[] = [];

  writes.push(
    db
      .update(connections)
      .set({
        institution: inst.name,
        slug: inst.slug,
        status: connectionStatus(item),
        consentExpiresAt: item.consentExpiresAt ?? conn.consentExpiresAt,
        lastSyncAt: now.toISOString(),
        lastError: null,
      })
      .where(eq(connections.id, conn.id)),
  );

  for (const a of bankAccs) {
    const values = {
      connectionId: conn.id,
      name: a.subtype === 'SAVINGS_ACCOUNT' ? `${inst.name} poupança` : inst.name,
      balanceCents: a.balance == null ? null : toCents(a.balance),
      balanceAt: now.toISOString(),
    };
    writes.push(
      db.insert(accounts).values({ id: a.id, pluggyAccountId: a.id, ...values }).onConflictDoUpdate({ target: accounts.pluggyAccountId, set: values }),
    );
  }

  let billCount = 0;
  creditAccs.forEach((a, i) => {
    const bills = [...(billsByCard[i] ?? [])].sort((x, y) => y.dueDate.localeCompare(x.dueDate));
    const latest = bills[0];
    const cd = a.creditData ?? {};
    const values = {
      connectionId: conn.id,
      nicknameBank: a.name,
      closingDayBank: dayOf(latest?.billClosingDate) ?? dayOf(cd.balanceCloseDate),
      dueDayBank: dayOf(cd.balanceDueDate) ?? dayOf(latest?.dueDate),
      limitCents: cd.creditLimit == null ? null : toCents(cd.creditLimit),
      availableCents: cd.availableCreditLimit == null ? null : toCents(cd.availableCreditLimit),
    };
    writes.push(db.insert(cards).values({ id: a.id, pluggyAccountId: a.id, ...values }).onConflictDoUpdate({ target: cards.pluggyAccountId, set: values }));

    for (const b of bills) {
      const bv = {
        cardId: a.id,
        reference: b.dueDate.slice(0, 7),
        closingDate: b.billClosingDate ? b.billClosingDate.slice(0, 10) : null,
        dueDate: b.dueDate.slice(0, 10),
        totalCents: toCents(b.totalAmount),
        minimumCents: b.minimumPaymentAmount == null ? null : toCents(b.minimumPaymentAmount),
      };
      writes.push(db.insert(cardBills).values({ id: b.id, pluggyBillId: b.id, ...bv }).onConflictDoUpdate({ target: cardBills.pluggyBillId, set: bv }));
      billCount++;
    }
  });

  // Liga os finais cadastrados ao cartão do banco (ex.: os 4 finais do Itaú).
  if (creditAccs.length === 1 && finals.some((f) => !f.cardId)) {
    writes.push(db.update(cardFinals).set({ cardId: creditAccs[0]!.id }).where(and(eq(cardFinals.institution, inst.slug), isNull(cardFinals.cardId))));
  }

  // ---- transações ----
  const seen = new Set<string>();
  let txCount = 0;
  pAccounts.forEach((a, i) => {
    const isCard = a.type === 'CREDIT';
    for (const raw of txByAccount[i] ?? []) {
      const m = applyRule(isCard ? mapCardTx(raw, inst.slug, finals) : mapAccountTx(raw), ruleByKey);
      if (m.categoryId && !catIds.has(m.categoryId)) {
        m.categoryId = null;
        m.categorySource = null;
        if (m.kind === 'expense' || m.kind === 'refund') m.needsReview = true;
      }
      seen.add(m.pluggyId);
      txCount++;
      writes.push(upsertTx(db, m, isCard ? { cardId: a.id } : { accountId: a.id }));
    }
  });

  // Pendentes que sumiram da Pluggy (viraram outra transação ou foram canceladas).
  const ids = pAccounts.map((a) => a.id);
  const pendingLocal = ids.length
    ? await db
        .select({ id: transactions.id, pluggyId: transactions.pluggyId })
        .from(transactions)
        .where(
          and(
            eq(transactions.pending, true),
            gte(transactions.postedDate, from),
            or(inArray(transactions.cardId, ids), inArray(transactions.accountId, ids)),
          ),
        )
    : [];
  const stale = pendingLocal.filter((t) => t.pluggyId && !seen.has(t.pluggyId)).map((t) => t.id);
  if (stale.length) writes.push(db.delete(transactions).where(inArray(transactions.id, stale)));

  // Parcela "fantasma": compra estornada que o banco continua mandando como pendente
  // (ex.: uma assinatura com 2 pendentes por mês que nunca entram na fatura).
  // Critério: uma parcela da compra ficou pendente dentro de uma fatura que já FECHOU
  // (está em card_bills). Aí nenhuma parcela pendente dela conta, nem as futuras.
  // Parcelas futuras lançadas de antemão (Inter) não são afetadas: as anteriores entraram.
  if (creditAccs.length) {
    const cardIds = creditAccs.map((a) => a.id);
    const inClosedBill = sql`bill_reference IN (SELECT reference FROM card_bills cb WHERE cb.card_id = transactions.card_id)`;
    writes.push(
      // Recalcula do zero a cada sincronização (a marca do usuário, 'user', não é tocada).
      db
        .update(transactions)
        .set({ excluded: false, excludedReason: null })
        .where(and(inArray(transactions.cardId, cardIds), eq(transactions.excludedReason, 'stuck_pending'))),
      db
        .update(transactions)
        .set({ excluded: true, excludedReason: 'stuck_pending', needsReview: false })
        .where(
          and(
            inArray(transactions.cardId, cardIds),
            eq(transactions.pending, true),
            eq(transactions.excluded, false),
            or(
              inClosedBill,
              sql`${transactions.installmentGroup} IN (
                    SELECT installment_group FROM transactions x
                     WHERE x.pending = 1 AND x.installment_group IS NOT NULL
                       AND x.bill_reference IN (SELECT reference FROM card_bills cb WHERE cb.card_id = x.card_id))`,
            ),
          ),
        ),
    );
  }

  const result: SyncResult = {
    institution: inst.name,
    from,
    to,
    accounts: bankAccs.length,
    cards: creditAccs.length,
    bills: billCount,
    transactions: txCount,
    removedPending: stale.length,
  };
  writes.push(db.insert(auditLog).values({ actor, action: 'sync.connection', detail: JSON.stringify(result) }));

  for (let i = 0; i < writes.length; i += CHUNK) {
    const chunk = writes.slice(i, i + CHUNK) as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];
    await db.batch(chunk);
  }
  // Parcelas previstas (ver projections.ts): refeitas depois de gravar as reais.
  if (creditAccs.length) await rebuildProjections(env, creditAccs.map((a) => a.id));
  return result;
}

/**
 * Busca as transações. Alguns bancos recusam (403) um período longo, como o Mercado Pago
 * com 1 ano na conta: aí tenta de novo com 90 dias.
 */
async function fetchTx(apiKey: string, accountId: string, from: string, to: string, now: Date): Promise<PluggyTx[]> {
  try {
    return await getTransactions<PluggyTx>(apiKey, accountId, from, to);
  } catch (err) {
    const short = daysAgo(now, 90);
    if (!String(err).includes('403') || from >= short) throw err;
    return getTransactions<PluggyTx>(apiKey, accountId, short, to);
  }
}

/** Coluna mantém o valor atual se você já editou (categoria por você, regra ou IA). */
const keepIfEdited = (col: SQL, incoming: string): SQL =>
  sql`CASE WHEN ${transactions.categorySource} IN ('user','rule','ai') THEN ${col} ELSE excluded.${sql.raw(incoming)} END`;

type RuleRow = typeof categoryRules.$inferSelect;
type RuledTx = MappedTx & { categorySource: 'rule' | 'pluggy' | null; nameAuto: string | null };

/** Suas regras (de categoria e de nome) valem mais que a categoria da Pluggy. */
function applyRule(m: MappedTx, rules: Map<string, RuleRow>): RuledTx {
  const rule = rules.get(merchantKey(m.descriptionBank));
  const spending = m.kind === 'expense' || m.kind === 'refund';
  if (!rule) return { ...m, categorySource: m.categoryId ? 'pluggy' : null, nameAuto: null };
  const useCat = !!rule.categoryId && spending;
  return {
    ...m,
    categoryId: useCat ? rule.categoryId : m.categoryId,
    categorySource: useCat ? 'rule' : m.categoryId ? 'pluggy' : null,
    nameAuto: rule.friendlyName ?? null,
    needsReview: useCat ? m.holder === 'unknown' : m.needsReview,
  };
}

function upsertTx(db: ReturnType<typeof drizzle>, m: RuledTx, link: { cardId?: string; accountId?: string }) {
  const values = {
    id: m.pluggyId,
    pluggyId: m.pluggyId,
    source: link.cardId ? ('card' as const) : ('account' as const),
    cardId: link.cardId ?? null,
    accountId: link.accountId ?? null,
    kind: m.kind,
    descriptionBank: m.descriptionBank,
    amountCents: m.amountCents,
    purchaseDate: m.purchaseDate,
    postedDate: m.postedDate,
    billReference: m.billReference,
    installmentTotal: m.installmentTotal,
    installmentNumber: m.installmentNumber,
    installmentGroup: m.installmentGroup,
    cardLast4: m.cardLast4,
    holder: m.holder,
    categoryId: m.categoryId,
    categorySource: m.categorySource,
    nameAi: m.nameAuto,
    pluggyCategoryId: m.pluggyCategoryId,
    needsReview: m.needsReview,
    pending: m.pending,
    currencyCode: m.currencyCode,
    amountOriginalCents: m.amountOriginalCents,
    amountBankCents: m.amountCents,
  };
  return db
    .insert(transactions)
    .values(values)
    .onConflictDoUpdate({
      target: transactions.pluggyId,
      set: {
        kind: m.kind,
        descriptionBank: m.descriptionBank,
        // Valor corrigido por você nunca é desfeito pela sincronização.
        amountCents: sql`CASE WHEN ${transactions.amountUserCents} IS NOT NULL THEN ${transactions.amountUserCents} ELSE excluded.amount_cents END`,
        amountBankCents: m.amountCents,
        purchaseDate: m.purchaseDate,
        postedDate: m.postedDate,
        billReference: m.billReference,
        installmentTotal: m.installmentTotal,
        installmentNumber: m.installmentNumber,
        installmentGroup: m.installmentGroup,
        cardLast4: m.cardLast4,
        holder: m.holder,
        pluggyCategoryId: m.pluggyCategoryId,
        pending: m.pending,
        currencyCode: m.currencyCode,
        amountOriginalCents: m.amountOriginalCents,
        nameAi: sql`COALESCE(excluded.name_ai, ${transactions.nameAi})`,
        categoryId: keepIfEdited(sql`${transactions.categoryId}`, 'category_id'),
        categorySource: keepIfEdited(sql`${transactions.categorySource}`, 'category_source'),
        needsReview: keepIfEdited(sql`${transactions.needsReview}`, 'needs_review'),
      },
    });
}

/** Conexão há mais tempo sem sincronizar (nunca sincronizadas primeiro), se passou de `minHours`. */
export async function stalestConnection(env: Env, minHours = 0): Promise<string | null> {
  const cutoff = new Date(Date.now() - minHours * 3600_000).toISOString();
  const db = drizzle(env.DB);
  const rows = await db
    .select({ id: connections.id })
    .from(connections)
    .where(and(sql`${connections.lastError} IS NOT 'ITEM_DELETED'`, or(isNull(connections.lastSyncAt), sql`${connections.lastSyncAt} < ${cutoff}`)))
    .orderBy(sql`${connections.lastSyncAt} IS NOT NULL`, connections.lastSyncAt)
    .limit(1);
  return rows[0]?.id ?? null;
}

/** Usado pelo webhook: o aviso traz o itemId da Pluggy. */
export async function connectionIdForItem(env: Env, itemId: string): Promise<string | null> {
  const rows = await drizzle(env.DB).select({ id: connections.id }).from(connections).where(eq(connections.pluggyItemId, itemId));
  return rows[0]?.id ?? null;
}

