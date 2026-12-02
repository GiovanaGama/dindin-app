/**
 * Renda extra: publis, UGC e afiliados lançados à mão, só para controle.
 * Isolada de propósito: só estas funções tocam a tabela extra_incomes, e nada daqui
 * entra na renda, no saldo, nas caixinhas, no checklist ou em qualquer outro total.
 */
import type { ExtraIncomeResponse } from '../../shared/api-types';
import type { ExtraIncomeEntry, ExtraSource } from '../../shared/extra-income';
import type { Env } from '../env';
import { todayBr } from './views';

export type ExtraIncomeInput = { date: string; name: string; source: ExtraSource; amountCents: number; expected: boolean };

export async function extraIncomeView(env: Env): Promise<ExtraIncomeResponse> {
  const rows = await env.DB.prepare(
    'SELECT id, date, name, source, amount_cents AS amountCents, expected FROM extra_incomes ORDER BY date DESC, created_at DESC',
  ).all<Omit<ExtraIncomeEntry, 'expected'> & { expected: number }>();
  return { today: todayBr(), items: rows.results.map((r) => ({ ...r, expected: r.expected === 1 })) };
}

export async function addExtraIncome(env: Env, v: ExtraIncomeInput, actor: string): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO extra_incomes (id, date, name, source, amount_cents, expected) VALUES (?, ?, ?, ?, ?, ?)').bind(id, v.date, v.name, v.source, v.amountCents, v.expected ? 1 : 0),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'extra_income.add', JSON.stringify({ id, ...v })),
  ]);
  return id;
}

/** false = não existe. */
export async function updateExtraIncome(env: Env, id: string, v: ExtraIncomeInput, actor: string): Promise<boolean> {
  const [upd] = await env.DB.batch([
    env.DB.prepare('UPDATE extra_incomes SET date = ?, name = ?, source = ?, amount_cents = ?, expected = ? WHERE id = ?').bind(v.date, v.name, v.source, v.amountCents, v.expected ? 1 : 0, id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'extra_income.edit', JSON.stringify({ id, ...v })),
  ]);
  return (upd?.meta.changes ?? 0) > 0;
}

export async function removeExtraIncome(env: Env, id: string, actor: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM extra_incomes WHERE id = ?').bind(id),
    env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(actor, 'extra_income.remove', id),
  ]);
}
