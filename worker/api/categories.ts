/**
 * Categorias: adicionar, renomear, trocar a cor, ocultar e mudar a ordem.
 * Ocultar não apaga nada: a categoria só some da lista de escolha; as compras continuam nela.
 */
import type { CategoryAdmin } from '../../shared/api-types';
import type { Env } from '../env';

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30) || 'categoria';

export async function listAllCategories(env: Env): Promise<CategoryAdmin[]> {
  const [cats, counts] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, color, active FROM categories ORDER BY active DESC, sort_order, name'),
    env.DB.prepare("SELECT category_id AS id, COUNT(*) AS n FROM transactions WHERE category_id IS NOT NULL AND source != 'projected' GROUP BY category_id"),
  ]);
  const n = new Map((counts!.results as { id: string; n: number }[]).map((r) => [r.id, r.n]));
  return (cats!.results as { id: string; name: string; color: string | null; active: number }[]).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    active: !!c.active,
    count: n.get(c.id) ?? 0,
  }));
}

async function nameTaken(env: Env, name: string, exceptId?: string) {
  const r = await env.DB.prepare('SELECT id FROM categories WHERE lower(name) = lower(?) AND id != ?').bind(name, exceptId ?? '').first();
  return !!r;
}

export async function addCategory(env: Env, v: { name: string; color: string }, actor: string): Promise<string> {
  if (await nameTaken(env, v.name)) throw new Error('já existe uma categoria com esse nome');
  let id = slug(v.name);
  if (await env.DB.prepare('SELECT 1 FROM categories WHERE id = ?').bind(id).first()) id = `${id}-${crypto.randomUUID().slice(0, 6)}`;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO categories (id, name, color, active, sort_order) VALUES (?, ?, ?, 1, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM categories))').bind(
      id,
      v.name,
      v.color,
    ),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'category.add', JSON.stringify({ id, ...v })),
  ]);
  return id;
}

export async function editCategory(env: Env, id: string, v: { name?: string; color?: string; active?: boolean }, actor: string) {
  const cur = await env.DB.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
  if (!cur) throw new Error('categoria inexistente');
  if (v.name && (await nameTaken(env, v.name, id))) throw new Error('já existe uma categoria com esse nome');
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (v.name !== undefined) sets.push('name = ?'), binds.push(v.name);
  if (v.color !== undefined) sets.push('color = ?'), binds.push(v.color);
  if (v.active !== undefined) sets.push('active = ?'), binds.push(v.active ? 1 : 0);
  if (!sets.length) return;
  await env.DB.batch([
    env.DB.prepare(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'category.edit', JSON.stringify({ id, ...v })),
  ]);
}

/** Nova ordem: a lista de ids na ordem em que devem aparecer. */
export async function orderCategories(env: Env, ids: string[], actor: string) {
  await env.DB.batch([
    ...ids.map((id, i) => env.DB.prepare('UPDATE categories SET sort_order = ? WHERE id = ?').bind(i + 1, id)),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'category.order', JSON.stringify(ids)),
  ]);
}

/**
 * Apaga uma categoria. As compras, regras de loja e parcelamentos dela vão para `to`
 * (outra categoria) ou ficam sem categoria (e voltam para "Revisar"). Reserva ligada à
 * categoria passa para a nova; sem nova, a reserva é desativada.
 */
export async function deleteCategory(env: Env, id: string, to: string | null, actor: string) {
  if (to === id) throw new Error('escolha outra categoria para as compras');
  const cur = await env.DB.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
  if (!cur) throw new Error('categoria inexistente');
  if (to && !(await env.DB.prepare('SELECT 1 FROM categories WHERE id = ?').bind(to).first())) throw new Error('categoria de destino inexistente');
  await env.DB.batch([
    to
      ? env.DB.prepare('UPDATE transactions SET category_id = ? WHERE category_id = ?').bind(to, id)
      : env.DB.prepare("UPDATE transactions SET category_id = NULL, category_source = NULL, needs_review = CASE WHEN kind IN ('expense','refund') THEN 1 ELSE needs_review END WHERE category_id = ?").bind(id),
    env.DB.prepare('UPDATE category_rules SET category_id = ? WHERE category_id = ?').bind(to, id),
    env.DB.prepare('UPDATE installment_plans SET category_id = ? WHERE category_id = ?').bind(to, id),
    to
      ? env.DB.prepare("UPDATE reserves SET link_value = ? WHERE link_kind = 'category' AND link_value = ?").bind(to, id)
      : env.DB.prepare("UPDATE reserves SET active = 0 WHERE link_kind = 'category' AND link_value = ?").bind(id),
    env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'category.delete', JSON.stringify({ id, to })),
  ]);
}
