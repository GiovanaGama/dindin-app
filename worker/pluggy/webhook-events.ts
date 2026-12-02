/**
 * Processa os avisos da Pluggy DEPOIS de responder 2XX (a Pluggy espera no máximo 10 s).
 *
 * Regra de ouro: o aviso só diz "algo mudou no item X". O estado real vem de
 * uma nova leitura na API (GET /items/{id}), nunca do corpo do aviso.
 */
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { connections, webhookEvents } from '../db/schema';
import type { Env } from '../env';
import { getAccounts, getItem, pluggyApiKey, type PluggyItem } from './client';
import { institutionFrom } from './institution';
import { connectionIdForItem, syncConnection } from '../sync/sync-item';

export type PluggyWebhookEvent = {
  event: string;
  eventId: string;
  itemId?: string;
  clientId?: string;
  triggeredBy?: string;
  error?: { code?: string; message?: string };
};

/** Validação mínima do formato, antes de gravar qualquer coisa. */
export function parseEvent(raw: string): PluggyWebhookEvent | null {
  try {
    const e = JSON.parse(raw) as Partial<PluggyWebhookEvent>;
    if (typeof e.event !== 'string' || typeof e.eventId !== 'string') return null;
    if (e.itemId !== undefined && typeof e.itemId !== 'string') return null;
    return e as PluggyWebhookEvent;
  } catch {
    return null;
  }
}

/** Traduz o status da Pluggy para os 3 estados da tela de Conexões. */
export function connectionStatus(item: Pick<PluggyItem, 'status'>): 'ok' | 'reconnect' | 'error' {
  switch (item.status) {
    case 'UPDATED':
    case 'UPDATING':
      return 'ok';
    case 'LOGIN_ERROR':
    case 'WAITING_USER_INPUT':
    case 'WAITING_USER_ACTION':
      return 'reconnect';
    default:
      return 'error';
  }
}

/**
 * Grava o eventId. Devolve false se o aviso já tinha chegado antes (repetição).
 */
export async function registerEvent(env: Env, e: PluggyWebhookEvent): Promise<boolean> {
  const db = drizzle(env.DB);
  const inserted = await db
    .insert(webhookEvents)
    .values({ eventId: e.eventId, event: e.event, itemId: e.itemId ?? null })
    .onConflictDoNothing()
    .returning({ eventId: webhookEvents.eventId });
  return inserted.length > 0;
}

async function refreshConnection(env: Env, itemId: string, lastError?: string) {
  const apiKey = await pluggyApiKey({ clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET });
  const [item, accounts] = await Promise.all([getItem(apiKey, itemId), getAccounts(apiKey, itemId)]);
  // No Meu Pluggy o conector é sempre "MeuPluggy": o banco vem do nome das contas.
  const institution = institutionFrom(item.connector?.name, accounts).name;
  const values = {
    institution,
    status: connectionStatus(item),
    consentExpiresAt: item.consentExpiresAt ?? null,
    lastError: lastError ?? item.error?.code ?? null,
  };
  await drizzle(env.DB)
    .insert(connections)
    .values({
      id: crypto.randomUUID(),
      pluggyItemId: item.id,
      ...values,
    })
    .onConflictDoUpdate({ target: connections.pluggyItemId, set: values });
}

async function markRemoved(env: Env, itemId: string) {
  // Não apaga histórico: só marca a conexão como encerrada.
  await drizzle(env.DB)
    .update(connections)
    .set({ status: 'error', lastError: 'ITEM_DELETED' })
    .where(eq(connections.pluggyItemId, itemId));
}

export async function processEvent(env: Env, e: PluggyWebhookEvent): Promise<void> {
  const db = drizzle(env.DB);
  try {
    switch (e.event) {
      case 'item/created':
      case 'item/updated':
        // Dados novos no Meu Pluggy: atualiza a conexão e já sincroniza.
        if (e.itemId) {
          await refreshConnection(env, e.itemId);
          const id = await connectionIdForItem(env, e.itemId);
          if (id) await syncConnection(env, id, 'webhook');
        }
        break;
      case 'item/login_succeeded':
      case 'item/waiting_user_input':
      case 'item/waiting_user_action':
        if (e.itemId) await refreshConnection(env, e.itemId);
        break;
      case 'item/error':
        if (e.itemId) await refreshConnection(env, e.itemId, e.error?.code);
        break;
      case 'item/deleted':
        if (e.itemId) await markRemoved(env, e.itemId);
        break;
      case 'transactions/created':
      case 'transactions/updated':
      case 'transactions/deleted':
        if (e.itemId) {
          const id = await connectionIdForItem(env, e.itemId);
          if (id) await syncConnection(env, id, 'webhook');
        }
        break;
      default:
        // Eventos que não usamos (pagamentos, status de conector...): só ficam registrados.
        break;
    }
    await db
      .update(webhookEvents)
      .set({ processedAt: sql`(CURRENT_TIMESTAMP)` })
      .where(eq(webhookEvents.eventId, e.eventId));
  } catch (err) {
    console.error('webhook pluggy', e.event, err);
    await db
      .update(webhookEvents)
      .set({ error: String(err).slice(0, 300) })
      .where(eq(webhookEvents.eventId, e.eventId));
  }
}
