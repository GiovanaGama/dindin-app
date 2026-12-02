/**
 * Cliente mínimo da Pluggy para o Worker.
 *
 * Usa fetch direto em vez do pacote `pluggy-sdk`: o SDK foi feito para Node,
 * e aqui só precisamos de duas chamadas. Menos dependências = menos superfície.
 * As credenciais ficam só no servidor (secrets do Worker / .dev.vars).
 */
const API = 'https://api.pluggy.ai';

export type PluggyCredentials = { clientId?: string; clientSecret?: string };

export class PluggyConfigError extends Error {}

/** Troca Client ID + Secret por uma API key de curta duração (POST /auth). */
export async function pluggyApiKey({ clientId, clientSecret }: PluggyCredentials): Promise<string> {
  if (!clientId || !clientSecret) {
    throw new PluggyConfigError('PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET não configurados');
  }
  const res = await fetch(`${API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`Pluggy /auth → ${res.status}`);
  const body = (await res.json()) as { apiKey: string };
  return body.apiKey;
}

/**
 * Cria um Connect Token (POST /connect_token) para abrir o Pluggy Connect no navegador.
 * O token só serve para conectar/atualizar itens; não lê dados.
 */
export async function createConnectToken(
  creds: PluggyCredentials,
  options: { clientUserId?: string; itemId?: string } = {},
): Promise<string> {
  const apiKey = await pluggyApiKey(creds);
  const res = await fetch(`${API}/connect_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-KEY': apiKey },
    body: JSON.stringify({
      ...(options.itemId ? { itemId: options.itemId } : {}),
      options: options.clientUserId ? { clientUserId: options.clientUserId } : {},
    }),
  });
  if (!res.ok) throw new Error(`Pluggy /connect_token → ${res.status}`);
  const body = (await res.json()) as { accessToken: string };
  return body.accessToken;
}

/** Item da Pluggy (só os campos que usamos). */
export type PluggyItem = {
  id: string;
  status: string; // UPDATED, UPDATING, LOGIN_ERROR, OUTDATED, WAITING_USER_INPUT...
  executionStatus?: string;
  consentExpiresAt?: string | null;
  lastUpdatedAt?: string | null;
  connector?: { id: number; name: string };
  error?: { code?: string; message?: string } | null;
};

/** GET /items/{id}: a fonte confiável sobre o estado de uma conexão. */
export async function getItem(apiKey: string, itemId: string): Promise<PluggyItem> {
  const res = await fetch(`${API}/items/${encodeURIComponent(itemId)}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new Error(`Pluggy /items/${itemId} → ${res.status}`);
  return (await res.json()) as PluggyItem;
}

export type PluggyAccount = { id: string; type: string; subtype?: string; name: string };

/** GET /accounts?itemId=: contas e cartões de uma conexão. */
export async function getAccounts(apiKey: string, itemId: string): Promise<PluggyAccount[]> {
  const res = await fetch(`${API}/accounts?itemId=${encodeURIComponent(itemId)}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new Error(`Pluggy /accounts?itemId=${itemId} → ${res.status}`);
  return ((await res.json()) as { results: PluggyAccount[] }).results;
}

export type PluggyFullAccount = PluggyAccount & {
  balance?: number | null;
  creditData?: {
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
    balanceDueDate?: string | null;
    balanceCloseDate?: string | null;
  } | null;
};

/** GET /accounts?itemId= com os campos de saldo e limite. */
export async function getFullAccounts(apiKey: string, itemId: string): Promise<PluggyFullAccount[]> {
  return (await getAccounts(apiKey, itemId)) as PluggyFullAccount[];
}

/** GET /v2/transactions de uma conta, paginando por `next`. Datas "AAAA-MM-DD". */
export async function getTransactions<T = unknown>(apiKey: string, accountId: string, from: string, to: string): Promise<T[]> {
  const out: T[] = [];
  let url: string | null =
    `${API}/v2/transactions?accountId=${encodeURIComponent(accountId)}&dateFrom=${from}&dateTo=${to}`;
  for (let guard = 0; url && guard < 20; guard++) {
    const res: Response = await fetch(url, { headers: { 'X-API-KEY': apiKey } });
    if (!res.ok) throw new Error(`Pluggy /v2/transactions → ${res.status}`);
    const page = (await res.json()) as { results: T[]; next?: string | null };
    out.push(...page.results);
    url = page.next ? (page.next.startsWith('http') ? page.next : `${API}${page.next.startsWith('/') ? '' : '/'}${page.next}`) : null;
  }
  return out;
}

export type PluggyBill = {
  id: string;
  dueDate: string;
  billClosingDate?: string | null;
  totalAmount: number;
  minimumPaymentAmount?: number | null;
};

/** GET /bills?accountId=: só faturas fechadas. */
export async function getBills(apiKey: string, accountId: string): Promise<PluggyBill[]> {
  const res = await fetch(`${API}/bills?accountId=${encodeURIComponent(accountId)}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new Error(`Pluggy /bills → ${res.status}`);
  return ((await res.json()) as { results: PluggyBill[] }).results;
}
