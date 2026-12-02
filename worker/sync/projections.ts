/**
 * Parcelas previstas: o que falta de cada compra parcelada, nas faturas seguintes.
 *
 * Por que existe: o Mercado Pago só lança as parcelas no fechamento; o Itaú só compartilha
 * compras desde 23/09/2026, então parcelas de compras anteriores não aparecem.
 * - Compra que o app acompanha: parcelas k+1..N depois da última parcela conhecida.
 * - Com a sua correção ('fix'): número de parcelas e fatura da 1ª valem; só faltantes são previstas.
 * - Parcelamento seu ('manual'): todas as parcelas, a partir da fatura da 1ª.
 * As previstas são refeitas do zero a cada sincronização e a cada edição sua.
 */
import { addMonths } from '../../shared/billing-cycle';
import type { Env } from '../env';

export type TrackedGroup = {
  cardId: string;
  groupKey: string;
  numbers: number[]; // parcelas reais que o banco mandou
  lastNumber: number;
  lastRef: string;
  total: number;
  amountCents: number;
  description: string;
  nameUser: string | null;
  nameAi: string | null;
  purchaseDate: string;
  holder: string | null;
  cardLast4: string | null;
  categoryId: string | null;
  categorySource: string | null;
  pluggyCategoryId: string | null;
};

export type Plan = {
  id: string;
  cardId: string;
  kind: 'manual' | 'fix';
  groupKey: string | null;
  name: string;
  amountCents: number;
  /** Valor total da compra (opcional): a 1ª parcela leva a diferença dos centavos. */
  totalCents?: number | null;
  total: number;
  firstRef: string;
  purchaseDate: string | null;
  holder: 'me' | 'additional';
  categoryId: string | null;
};

export type ProjectedRow = {
  id: string;
  cardId: string;
  groupKey: string;
  n: number;
  total: number;
  ref: string;
  amountCents: number;
  description: string;
  nameUser: string | null;
  nameAi: string | null;
  purchaseDate: string;
  holder: string | null;
  cardLast4: string | null;
  categoryId: string | null;
  categorySource: string | null;
  pluggyCategoryId: string | null;
};

/**
 * Valor da parcela n de um parcelamento seu. Com o total informado, divide como os bancos:
 * todas iguais (centavos para baixo) e a 1ª leva a diferença (R$ 1.000 em 3x = 333,34 + 333,33 + 333,33).
 */
export function planParcel(p: Pick<Plan, 'amountCents' | 'totalCents' | 'total'>, n: number): number {
  if (p.totalCents == null || p.totalCents <= 0) return p.amountCents;
  const base = Math.floor(p.totalCents / p.total);
  return n === 1 ? p.totalCents - base * (p.total - 1) : base;
}

export function projectInstallments(groups: readonly TrackedGroup[], plans: readonly Plan[]): ProjectedRow[] {
  const out: ProjectedRow[] = [];
  const fixes = new Map(plans.filter((p) => p.kind === 'fix' && p.groupKey).map((p) => [`${p.cardId}|${p.groupKey}`, p]));

  for (const g of groups) {
    const fix = fixes.get(`${g.cardId}|${g.groupKey}`);
    const have = new Set(g.numbers);
    const total = fix?.total ?? g.total;
    const refOf = (n: number) => (fix ? addMonths(fix.firstRef, n - 1) : addMonths(g.lastRef, n - g.lastNumber));
    const from = fix ? 1 : g.lastNumber + 1;
    for (let n = from; n <= total; n++) {
      if (have.has(n)) continue;
      out.push({
        id: `proj:${g.cardId}:${g.groupKey}:${n}`,
        cardId: g.cardId,
        groupKey: g.groupKey,
        n,
        total,
        ref: refOf(n),
        amountCents: fix ? planParcel(fix, n) : g.amountCents,
        description: g.description,
        nameUser: g.nameUser,
        nameAi: g.nameAi,
        purchaseDate: fix?.purchaseDate ?? g.purchaseDate,
        holder: fix?.holder ?? g.holder,
        cardLast4: g.cardLast4,
        categoryId: fix?.categoryId ?? g.categoryId,
        categorySource: fix?.categoryId ? 'user' : g.categorySource,
        pluggyCategoryId: g.pluggyCategoryId,
      });
    }
  }

  for (const p of plans) {
    if (p.kind !== 'manual') continue;
    for (let n = 1; n <= p.total; n++) {
      out.push({
        id: `plan:${p.id}:${n}`,
        cardId: p.cardId,
        groupKey: `plan:${p.id}`,
        n,
        total: p.total,
        ref: addMonths(p.firstRef, n - 1),
        amountCents: planParcel(p, n),
        description: p.name,
        nameUser: p.name,
        nameAi: null,
        purchaseDate: p.purchaseDate ?? `${p.firstRef}-01`,
        holder: p.holder,
        cardLast4: null,
        categoryId: p.categoryId,
        categorySource: p.categoryId ? 'user' : null,
        pluggyCategoryId: null,
      });
    }
  }
  return out;
}

type BaseRow = {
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
  holder: string | null;
  card_last4: string | null;
  category_id: string | null;
  category_source: string | null;
  pluggy_category_id: string | null;
  excluded: number;
};

/** Refaz as parcelas previstas dos cartões indicados (ou de todos). */
export async function rebuildProjections(env: Env, cardIds?: readonly string[]): Promise<number> {
  const cardFilter = cardIds?.length ? `AND card_id IN (${cardIds.map(() => '?').join(',')})` : '';
  const binds = cardIds ?? [];
  const [rows, plans] = await env.DB.batch([
    env.DB.prepare(
      `SELECT card_id, installment_group, installment_number, installment_total, bill_reference, amount_cents,
              description_bank, name_user, name_ai, purchase_date, holder, card_last4, category_id, category_source,
              pluggy_category_id, excluded
         FROM transactions
        WHERE source = 'card' AND kind = 'expense' AND installment_group IS NOT NULL AND installment_total > 1 ${cardFilter}`,
    ).bind(...binds),
    env.DB.prepare(
      `SELECT id, card_id, kind, group_key, name, amount_cents, total_cents, total, first_ref, purchase_date, holder, category_id
         FROM installment_plans WHERE active = 1 ${cardFilter}`,
    ).bind(...binds),
  ]);

  // Agrupa por compra; ignora compras com alguma parcela "não conta" (estornada).
  const byGroup = new Map<string, { last: BaseRow; numbers: number[]; excluded: boolean }>();
  for (const r of rows!.results as BaseRow[]) {
    const k = `${r.card_id}|${r.installment_group}`;
    const g = byGroup.get(k);
    if (!g) byGroup.set(k, { last: r, numbers: [r.installment_number], excluded: !!r.excluded });
    else {
      g.numbers.push(r.installment_number);
      g.excluded ||= !!r.excluded;
      if (r.installment_number > g.last.installment_number) g.last = r;
    }
  }
  const groups: TrackedGroup[] = [];
  for (const g of byGroup.values()) {
    if (g.excluded || !g.last.bill_reference) continue;
    const l = g.last;
    groups.push({
      cardId: l.card_id,
      groupKey: l.installment_group,
      numbers: g.numbers,
      lastNumber: l.installment_number,
      lastRef: l.bill_reference!,
      total: l.installment_total,
      amountCents: l.amount_cents,
      description: l.description_bank,
      nameUser: l.name_user,
      nameAi: l.name_ai,
      purchaseDate: l.purchase_date,
      holder: l.holder,
      cardLast4: l.card_last4,
      categoryId: l.category_id,
      categorySource: l.category_source,
      pluggyCategoryId: l.pluggy_category_id,
    });
  }
  const planList: Plan[] = (
    plans!.results as {
      id: string;
      card_id: string;
      kind: Plan['kind'];
      group_key: string | null;
      name: string;
      amount_cents: number;
      total_cents: number | null;
      total: number;
      first_ref: string;
      purchase_date: string | null;
      holder: Plan['holder'];
      category_id: string | null;
    }[]
  ).map((p) => ({
    id: p.id,
    cardId: p.card_id,
    kind: p.kind,
    groupKey: p.group_key,
    name: p.name,
    amountCents: p.amount_cents,
    totalCents: p.total_cents,
    total: p.total,
    firstRef: p.first_ref,
    purchaseDate: p.purchase_date,
    holder: p.holder,
    categoryId: p.category_id,
  }));

  const projected = projectInstallments(groups, planList);
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(`DELETE FROM transactions WHERE source = 'projected' ${cardFilter}`).bind(...binds),
  ];
  for (const p of projected) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO transactions (id, source, card_id, kind, description_bank, name_user, name_ai, amount_cents, purchase_date,
           bill_reference, installment_total, installment_number, installment_group, card_last4, holder, category_id,
           category_source, needs_review, pending, excluded, pluggy_category_id)
         VALUES (?, 'projected', ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
         ON CONFLICT(id) DO NOTHING`,
      ).bind(
        p.id,
        p.cardId,
        p.description,
        p.nameUser,
        p.nameAi,
        p.amountCents,
        p.purchaseDate,
        p.ref,
        p.total,
        p.n,
        p.groupKey,
        p.cardLast4,
        p.holder,
        p.categoryId,
        p.categorySource,
        p.pluggyCategoryId,
      ),
    );
  }
  // Compras do casal: o % marcado vale para todas as parcelas, inclusive as previstas e as que
  // o banco acabou de lançar.
  stmts.push(
    env.DB.prepare(
      `UPDATE transactions
          SET shared_pct = (SELECT g.pct FROM shared_groups g WHERE g.card_id = transactions.card_id AND g.group_key = transactions.installment_group)
        WHERE installment_group IS NOT NULL ${cardFilter}
          AND EXISTS (SELECT 1 FROM shared_groups g WHERE g.card_id = transactions.card_id AND g.group_key = transactions.installment_group)`,
    ).bind(...binds),
  );
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  return projected.length;
}
