/**
 * Transações: lista com busca, fila "Revisar", detalhe e edição.
 * Toda edição sua fica marcada (category_source = 'user', name_user) e a sincronização nunca a desfaz.
 * "Aplicar a semelhantes" grava uma regra pela chave do estabelecimento (merchantKey).
 */
import type { Category, TxDetail, TxListItem, TxListResponse, TxPatch } from '../../shared/api-types';
import { prettyName } from '../../shared/display';
import { merchantKey } from '../../shared/merchant';
import { VISIBLE_FROM } from '../../shared/config';
import type { Env } from '../env';
import { rebuildProjections } from '../sync/projections';

const PAGE = 60;

/** Só cartão (a conta bancária não entra no app), fatura que vence a partir de VISIBLE_FROM. */
const VISIBLE_SQL = `(t.source IN ('card','projected') AND COALESCE(t.bill_reference_user, t.bill_reference) >= '${VISIBLE_FROM}')`;

type Row = {
  id: string;
  source: TxListItem['source'];
  kind: string;
  description_bank: string;
  name_user: string | null;
  name_ai: string | null;
  amount_cents: number;
  purchase_date: string;
  posted_date: string | null;
  bill_reference: string | null;
  bill_reference_user: string | null;
  installment_number: number | null;
  installment_total: number | null;
  holder: TxListItem['holder'];
  needs_review: number;
  pending: number;
  category: string | null;
  category_id: string | null;
  category_source: TxDetail['categorySource'];
  card_id: string | null;
  card_last4: string | null;
  notes: string | null;
  excluded: number;
  excluded_reason: TxDetail['excludedReason'];
  reserve_id: string | null;
  shared_pct: number | null;
  installment_group: string | null;
  currency_code: string | null;
  amount_original_cents: number | null;
  amount_bank_cents: number | null;
  amount_user_cents: number | null;
  origin: string | null;
};

const SELECT = `
  SELECT t.id, t.source, t.kind, t.description_bank, t.name_user, t.name_ai, t.amount_cents, t.purchase_date,
         t.posted_date, t.bill_reference, t.bill_reference_user, t.installment_number, t.installment_total,
         t.holder, t.needs_review, t.pending, c.name AS category, t.category_id, t.category_source,
         t.card_id, t.card_last4, t.notes, t.excluded, t.excluded_reason, t.reserve_id,
         t.shared_pct, t.installment_group, t.currency_code, t.amount_original_cents, t.amount_bank_cents, t.amount_user_cents,
         COALESCE(cc.institution, ac.institution) AS origin
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN cards k ON k.id = t.card_id
    LEFT JOIN connections cc ON cc.id = k.connection_id
    LEFT JOIN accounts a ON a.id = t.account_id
    LEFT JOIN connections ac ON ac.id = a.connection_id`;

function item(r: Row): TxListItem {
  return {
    id: r.id,
    name: r.name_user ?? r.name_ai ?? prettyName(r.description_bank),
    description: r.description_bank,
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
    source: r.source,
    origin: r.origin ?? '',
    billReference: r.bill_reference_user ?? r.bill_reference,
  };
}

export async function listTransactions(
  env: Env,
  opts: { review?: boolean; q?: string; source?: string; offset?: number; category?: string; ref?: string },
): Promise<TxListResponse> {
  // Parcelas previstas aparecem só na fatura, não na lista de transações.
  // Compras do adicional nunca aparecem em lista (só entram no total da fatura).
  const where: string[] = opts.category ? ["t.holder IS NOT 'additional'"] : ["t.source != 'projected'", "t.holder IS NOT 'additional'"];
  const binds: unknown[] = [];
  if (opts.review) where.push('t.needs_review = 1');
  // Filtro do gráfico do Início: compras suas de uma categoria numa fatura (mês do vencimento).
  if (opts.category && opts.ref && /^\d{4}-\d{2}$/.test(opts.ref)) {
    where.push("t.source IN ('card','projected') AND t.kind IN ('expense','refund') AND t.excluded = 0 AND t.holder IS NOT 'additional'");
    where.push('COALESCE(t.bill_reference_user, t.bill_reference) = ?');
    binds.push(opts.ref);
    if (opts.category === 'none') where.push('t.category_id IS NULL');
    else {
      where.push('t.category_id = ?');
      binds.push(opts.category);
    }
  }
  // Antes do primeiro mês visível não aparece nada (ficava numa planilha).
  where.push(VISIBLE_SQL);
  const q = opts.q?.trim();
  if (q) {
    where.push('(t.description_bank LIKE ? OR t.name_user LIKE ? OR t.name_ai LIKE ? OR c.name LIKE ?)');
    const like = `%${q.replace(/[%_]/g, '')}%`;
    binds.push(like, like, like, like);
  }
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const sql = `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY t.purchase_date DESC, t.created_at DESC LIMIT ${PAGE + 1} OFFSET ${offset}`;

  const [rows, count] = await env.DB.batch([
    env.DB.prepare(sql).bind(...binds),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions t WHERE t.needs_review = 1 AND t.source != 'projected' AND t.holder IS NOT 'additional' AND ${VISIBLE_SQL}`),
  ]);
  const list = (rows!.results as Row[]).map(item);
  return {
    items: list.slice(0, PAGE),
    hasMore: list.length > PAGE,
    reviewCount: (count!.results[0] as { n: number }).n,
  };
}

async function loadRow(env: Env, id: string): Promise<Row | null> {
  return env.DB.prepare(`${SELECT} WHERE t.id = ?`).bind(id).first<Row>();
}

/** Outras transações do mesmo estabelecimento (a chave é calculada aqui, não no SQL). */
async function similarIds(env: Env, key: string, exceptId: string): Promise<{ id: string; category_source: string | null; holder: string | null }[]> {
  const rows = await env.DB.prepare('SELECT id, description_bank, category_source, holder FROM transactions WHERE id != ?')
    .bind(exceptId)
    .all<{ id: string; description_bank: string; category_source: string | null; holder: string | null }>();
  return rows.results.filter((r) => merchantKey(r.description_bank) === key);
}

export async function getTransaction(env: Env, id: string): Promise<TxDetail | null> {
  const r = await loadRow(env, id);
  if (!r) return null;
  const key = merchantKey(r.description_bank);
  const [similar, finals] = await Promise.all([
    key ? similarIds(env, key, id) : Promise.resolve([]),
    r.card_id ? env.DB.prepare('SELECT COUNT(*) AS n FROM card_finals WHERE card_id = ?').bind(r.card_id).first<{ n: number }>() : null,
  ]);
  return {
    ...item(r),
    purchaseDate: r.purchase_date,
    postedDate: r.posted_date,
    cardId: r.card_id,
    cardLast4: r.card_last4,
    categoryId: r.category_id,
    categorySource: r.category_source,
    nameSource: r.name_user ? 'user' : r.name_ai ? 'rule' : null,
    billReferenceBank: r.bill_reference,
    billMoved: !!r.bill_reference_user && r.bill_reference_user !== r.bill_reference,
    hasAdditional: (finals?.n ?? 0) > 0,
    merchant: key,
    similarCount: similar.length,
    notes: r.notes,
    excludedReason: r.excluded_reason,
    reserveId: r.reserve_id,
    original: r.currency_code ? { currency: r.currency_code, amountCents: r.amount_original_cents ?? 0 } : null,
    amountBankCents: r.amount_bank_cents ?? r.amount_cents,
    amountEdited: r.amount_user_cents != null,
  };
}

export async function listCategories(env: Env): Promise<Category[]> {
  const rows = await env.DB.prepare('SELECT id, name, color FROM categories WHERE active = 1 ORDER BY sort_order').all<Category>();
  return rows.results;
}

const isRef = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);

/** Aplica a sua edição. Devolve quantas transações semelhantes também mudaram. */
export async function patchTransaction(env: Env, id: string, patch: TxPatch, actor: string): Promise<{ similarUpdated: number } | null> {
  const r = await loadRow(env, id);
  if (!r) return null;

  const sets: string[] = [];
  const binds: unknown[] = [];
  const name = typeof patch.name === 'string' ? patch.name.trim().slice(0, 80) || null : patch.name === null ? null : undefined;

  if (name !== undefined) {
    sets.push('name_user = ?');
    binds.push(name);
  }
  if (patch.categoryId !== undefined) {
    if (patch.categoryId !== null) {
      const ok = await env.DB.prepare('SELECT 1 FROM categories WHERE id = ?').bind(patch.categoryId).first();
      if (!ok) throw new Error('categoria inexistente');
    }
    sets.push("category_id = ?, category_source = 'user'");
    binds.push(patch.categoryId);
  }
  if (patch.holder === 'me' || patch.holder === 'additional') {
    if (r.source !== 'card') throw new Error('só compras de cartão têm adicional');
    sets.push('holder = ?');
    binds.push(patch.holder);
  }
  if (patch.billReference !== undefined) {
    if (r.source !== 'card') throw new Error('só compras de cartão têm fatura');
    if (patch.billReference !== null && !isRef(patch.billReference)) throw new Error('fatura inválida');
    sets.push('bill_reference_user = ?');
    binds.push(patch.billReference);
  }
  if (patch.excluded !== undefined) {
    sets.push('excluded = ?, excluded_reason = ?');
    binds.push(patch.excluded ? 1 : 0, patch.excluded ? 'user' : null);
  }
  if (patch.reserveId !== undefined) {
    sets.push('reserve_id = ?');
    binds.push(patch.reserveId);
  }
  // Casal: numa compra parcelada vale para todas as parcelas (as que já vieram, as previstas e as próximas).
  const sharedStmts: D1PreparedStatement[] = [];
  if (patch.sharedPct !== undefined) {
    const pct = patch.sharedPct;
    if (pct !== null && !(Number.isInteger(pct) && pct >= 1 && pct <= 100)) throw new Error('parte do parceiro inválida');
    if (r.source !== 'card' && r.source !== 'projected') throw new Error('só compras de cartão podem ser do casal');
    if (r.installment_group && r.card_id) {
      sharedStmts.push(
        env.DB.prepare('UPDATE transactions SET shared_pct = ? WHERE card_id = ? AND installment_group = ?').bind(pct, r.card_id, r.installment_group),
        pct === null
          ? env.DB.prepare('DELETE FROM shared_groups WHERE card_id = ? AND group_key = ?').bind(r.card_id, r.installment_group)
          : env.DB.prepare(
              `INSERT INTO shared_groups (card_id, group_key, pct) VALUES (?, ?, ?)
               ON CONFLICT(card_id, group_key) DO UPDATE SET pct = excluded.pct`,
            ).bind(r.card_id, r.installment_group, pct),
      );
    } else {
      sets.push('shared_pct = ?');
      binds.push(pct);
    }
  }
  if (patch.amountCents !== undefined) {
    if (r.source !== 'card') throw new Error('só dá para corrigir o valor de compras do cartão');
    const v = patch.amountCents;
    if (v !== null && !(Number.isInteger(v) && Math.abs(v) <= 100_000_000 && v !== 0)) throw new Error('valor inválido');
    // null volta ao valor do banco. Parcela: as previstas seguem a última parcela real (refeitas abaixo).
    sets.push('amount_user_cents = ?, amount_cents = COALESCE(?, amount_bank_cents, amount_cents)');
    binds.push(v, v);
  }
  if (patch.notes !== undefined) {
    sets.push('notes = ?');
    binds.push(typeof patch.notes === 'string' ? patch.notes.slice(0, 500) : null);
  }
  // Revisada: sai da fila, a não ser que ainda não se saiba de quem é a compra.
  const holderAfter = patch.holder ?? r.holder;
  sets.push('needs_review = ?');
  binds.push(holderAfter === 'unknown' ? 1 : 0);

  const stmts: D1PreparedStatement[] = [env.DB.prepare(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, id)];
  stmts.push(...sharedStmts);
  let similarUpdated = 0;

  if (patch.applyToSimilar) {
    const key = merchantKey(r.description_bank);
    const wantsRule = key && (name !== undefined || (patch.categoryId !== undefined && patch.categoryId !== null));
    if (wantsRule) {
      const ruleCat = patch.categoryId ?? null;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO category_rules (id, pattern, category_id, friendly_name) VALUES (?, ?, ?, ?)
           ON CONFLICT(pattern) DO UPDATE SET
             category_id = COALESCE(excluded.category_id, category_rules.category_id),
             friendly_name = CASE WHEN ? THEN excluded.friendly_name ELSE category_rules.friendly_name END`,
        ).bind(crypto.randomUUID(), key, ruleCat, name ?? null, name !== undefined ? 1 : 0),
      );
      const others = await similarIds(env, key, id);
      for (const o of others) {
        const s: string[] = [];
        const b: unknown[] = [];
        if (name !== undefined) {
          s.push('name_ai = ?');
          b.push(name);
        }
        if (ruleCat && o.category_source !== 'user') {
          s.push("category_id = ?, category_source = 'rule'");
          b.push(ruleCat);
          if (o.holder !== 'unknown') s.push('needs_review = 0');
        }
        if (s.length) {
          stmts.push(env.DB.prepare(`UPDATE transactions SET ${s.join(', ')} WHERE id = ?`).bind(...b, o.id));
          similarUpdated++;
        }
      }
    }

  }

  // O dono é do final do cartão, não da compra: vale sempre para as outras compras e as próximas
  // (senão a sincronização voltaria ao valor antigo).
  if ((patch.holder === 'me' || patch.holder === 'additional') && r.card_id && r.card_last4) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO card_finals (id, institution, last4, holder, card_id)
           SELECT ?, cn.slug, ?, ?, k.id FROM cards k JOIN connections cn ON cn.id = k.connection_id WHERE k.id = ?
         ON CONFLICT(institution, last4) DO UPDATE SET holder = excluded.holder, card_id = excluded.card_id`,
      ).bind(crypto.randomUUID(), r.card_last4, patch.holder, r.card_id),
      env.DB.prepare(
        `UPDATE transactions
            SET needs_review = CASE WHEN holder = 'unknown' AND category_id IS NOT NULL AND category_id != 'outros' THEN 0 ELSE needs_review END,
                holder = ?
          WHERE card_id = ? AND card_last4 = ? AND id != ? AND kind IN ('expense','refund')`,
      ).bind(patch.holder, r.card_id, r.card_last4, id),
    );
  }

  stmts.push(
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(
      actor,
      'transaction.edit',
      JSON.stringify({ id, ...patch, similarUpdated }),
    ),
  );
  // D1 aceita no máximo algumas centenas de comandos por lote; um estabelecimento raramente passa disso.
  for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
  if (patch.amountCents !== undefined && r.installment_group && r.card_id) await rebuildProjections(env, [r.card_id]);
  return { similarUpdated };
}
