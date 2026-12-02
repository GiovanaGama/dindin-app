/**
 * Fase 1: conhecer os seus dados reais antes de escrever telas.
 *
 * Lê contas, transações e faturas de cada item do Meu Pluggy e salva em ./data
 * (pasta ignorada pelo Git). Roda SÓ no seu computador.
 *
 * Uso:
 *   1. cp .env.example .env.local   e preencha
 *   2. npm run pluggy:explorar
 *
 * Detalhes da API confirmados no guia da comunidade (out/2026):
 *  - transações só por /v2/transactions?accountId=&dateFrom=&dateTo= (paginando por `next`)
 *  - GET /items não funciona no Meu Pluggy: use os IDs do Dashboard
 *  - /bills lista só faturas fechadas
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';

const API = 'https://api.pluggy.ai';

try {
  loadEnvFile('.env.local');
} catch {
  console.error('Crie o arquivo .env.local a partir de .env.example.');
  process.exit(1);
}

const clientId = process.env.PLUGGY_CLIENT_ID;
const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
const itemIds = (process.env.PLUGGY_ITEM_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const dias = Number(process.env.PLUGGY_DIAS ?? 90);

if (!clientId || !clientSecret || itemIds.length === 0) {
  console.error('Preencha PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS no .env.local.');
  process.exit(1);
}

async function auth(): Promise<string> {
  const res = await fetch(`${API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`Falha no login da Pluggy: ${res.status}`);
  const body = (await res.json()) as { apiKey: string };
  return body.apiKey;
}

async function get<T>(apiKey: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

type Page<T> = { results: T[]; next?: string | null };
type Account = { id: string; type: string; subtype?: string; name: string };

const hoje = new Date();
const de = new Date(hoje.getTime() - dias * 86_400_000).toISOString().slice(0, 10);
const ate = hoje.toISOString().slice(0, 10);

async function todasTransacoes(apiKey: string, accountId: string) {
  const out: unknown[] = [];
  let path: string | null = `/v2/transactions?accountId=${accountId}&dateFrom=${de}&dateTo=${ate}`;
  while (path) {
    const page: Page<unknown> = await get(apiKey, path);
    out.push(...page.results);
    path = page.next ? (page.next.startsWith('http') ? page.next.replace(API, '') : page.next) : null;
  }
  return out;
}

async function main() {
  const apiKey = await auth();
  await mkdir('data', { recursive: true });

  for (const itemId of itemIds) {
    const item = await get<Record<string, unknown>>(apiKey, `/items/${itemId}`);
    const accounts = await get<Page<Account>>(apiKey, `/accounts?itemId=${itemId}`);
    const dump: Record<string, unknown> = { item, accounts: accounts.results, transacoes: {}, faturas: {} };

    for (const acc of accounts.results) {
      (dump.transacoes as Record<string, unknown>)[acc.id] = await todasTransacoes(apiKey, acc.id);
      if (acc.type === 'CREDIT') {
        (dump.faturas as Record<string, unknown>)[acc.id] = await get(apiKey, `/bills?accountId=${acc.id}`).catch(
          (e: Error) => ({ erro: e.message }),
        );
      }
    }

    const file = `data/item-${itemId}.json`;
    await writeFile(file, JSON.stringify(dump, null, 2));
    const nTx = Object.values(dump.transacoes as Record<string, unknown[]>).reduce((a, l) => a + l.length, 0);
    console.log(`${file}: ${accounts.results.length} contas, ${nTx} transações, consentimento até ${String(item.consentExpiresAt ?? '?')}`);
  }

  console.log('\nAbra os arquivos em ./data e confira: parcelas, estornos, pagamento de fatura e transferências.');
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
