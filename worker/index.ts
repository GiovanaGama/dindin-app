import { Hono } from 'hono';
import type { AppContext, Env } from './env';
import { requireAccess } from './security/access';
import { securityHeaders } from './security/headers';
import { verifyPluggySignature } from './security/webhook';
import { createConnectToken, PluggyConfigError } from './pluggy/client';
import { parseEvent, processEvent, registerEvent } from './pluggy/webhook-events';
import { stalestConnection, syncConnection } from './sync/sync-item';
import { billView, allBillsView, homeView } from './api/views';
import { getTransaction, listCategories, listTransactions, patchTransaction } from './api/transactions';
import { addCategory, deleteCategory, editCategory, listAllCategories, orderCategories } from './api/categories';
import { z } from 'zod';
import { accountView, archive, saveFixed, saveIncome, setMonthlyAmount, setPaid } from './api/account';
import { reservesView, saveReserve } from './api/reserves';
import { todayBr } from './api/views';
import { clampMonth } from '../shared/config';
import { installmentsView, removePlan, savePlan } from './api/installments';
import { addManualIncome, partnerView, removeManualIncome } from './api/income';
import { backupInfo, backupStep } from './backup';
import { addEntries, addPubli, caixinhasView, publisView, removeEntry, removePubli, saveCaixinhas, updateCdi } from './api/caixinhas';
import { withMemo } from './memo';
import { addExtraIncome, extraIncomeView, removeExtraIncome, updateExtraIncome } from './api/extra-income';
import { EXTRA_SOURCES } from '../shared/extra-income';

/**
 * Um único Worker (ADR-04): API, webhook da Pluggy e rotinas agendadas.
 * As telas (build do Vite) são servidas como arquivos estáticos pelo binding ASSETS.
 */
const app = new Hono<AppContext>();

app.use('*', securityHeaders);

// ---- API: tudo atrás do Access + checagem do token ----
const api = new Hono<AppContext>();
api.use('*', requireAccess);
// Cache por requisição (memo.ts): consultas repetidas na mesma tela rodam uma vez só.
api.use('*', async (c, next) => {
  c.env = withMemo(c.env);
  await next();
});

api.get('/health', (c) => c.json({ ok: true }));

api.get('/me', (c) => c.json({ email: c.get('email') }));

// Telas de Início e Fatura.
api.get('/home', async (c) => c.json(await homeView(c.env, c.req.query('ref'))));
api.get('/cards/all', async (c) => c.json(await allBillsView(c.env, c.req.query('ref'))));
api.get('/cards/:id/bill', async (c) => {
  const v = await billView(c.env, c.req.param('id'), c.req.query('ref'));
  return v ? c.json(v) : c.json({ error: 'cartão não encontrado' }, 404);
});

// Transações: lista, Revisar, detalhe e edição.
const txPatch = z
  .object({
    name: z.string().max(80).nullable().optional(),
    categoryId: z.string().max(40).nullable().optional(),
    holder: z.enum(['me', 'additional']).optional(),
    billReference: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    excluded: z.boolean().optional(),
    reserveId: z.string().max(80).nullable().optional(),
    sharedPct: z.number().int().min(1).max(100).nullable().optional(),
    amountCents: z.number().int().min(-100_000_000).max(100_000_000).nullable().optional(),
    applyToSimilar: z.boolean().optional(),
  })
  .strict();

api.get('/categories', async (c) => c.json(await listCategories(c.env)));
// Categorias: tela de edição (todas, inclusive as ocultas), adicionar, editar, ordem.
const catColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
api.get('/categories/all', async (c) => c.json(await listAllCategories(c.env)));
api.post('/categories', async (c) => {
  const v = z.object({ name: z.string().trim().min(1).max(40), color: catColor }).strict().safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  try {
    return c.json({ id: await addCategory(c.env, v.data, c.get('email')) });
  } catch (err) {
    return c.json({ error: String((err as Error).message).slice(0, 120) }, 400);
  }
});
api.put('/categories/order', async (c) => {
  const v = z.array(z.string().max(60)).max(200).safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  await orderCategories(c.env, v.data, c.get('email'));
  return c.json({ ok: true });
});
api.delete('/categories/:id', async (c) => {
  const to = c.req.query('para') || null;
  try {
    await deleteCategory(c.env, c.req.param('id'), to, c.get('email'));
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: String((err as Error).message).slice(0, 120) }, 400);
  }
});
api.put('/categories/:id', async (c) => {
  const v = z
    .object({ name: z.string().trim().min(1).max(40).optional(), color: catColor.optional(), active: z.boolean().optional() })
    .strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  try {
    await editCategory(c.env, c.req.param('id'), v.data, c.get('email'));
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: String((err as Error).message).slice(0, 120) }, 400);
  }
});
api.get('/transactions', async (c) =>
  c.json(
    await listTransactions(c.env, {
      review: c.req.query('review') === '1',
      q: c.req.query('q'),
      source: c.req.query('source'),
      offset: Number(c.req.query('offset') ?? 0),
      category: c.req.query('category'),
      ref: c.req.query('ref'),
    }),
  ),
);
api.get('/transactions/:id', async (c) => {
  const t = await getTransaction(c.env, c.req.param('id'));
  return t ? c.json(t) : c.json({ error: 'transação não encontrada' }, 404);
});
api.patch('/transactions/:id', async (c) => {
  const parsed = txPatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'dados inválidos' }, 400);
  try {
    const r = await patchTransaction(c.env, c.req.param('id'), parsed.data, c.get('email'));
    return r ? c.json(r) : c.json({ error: 'transação não encontrada' }, 404);
  } catch (err) {
    return c.json({ error: String((err as Error).message ?? err).slice(0, 120) }, 400);
  }
});

// Aba Conta: renda, contas fixas e checklist.
const money = z.number().int().min(0).max(100_000_000);
const day = z.number().int().min(1).max(31);
const incomeIn = z.object({ name: z.string().trim().min(1).max(60), amountCents: money, day, accountId: z.string().max(80).nullable().optional() }).strict();
const fixedIn = z
  .object({
    name: z.string().trim().min(1).max(60),
    method: z.enum(['boleto', 'pix', 'debito_automatico']),
    amountCents: money,
    estimated: z.boolean(),
    dueDay: day,
    accountId: z.string().max(80).nullable().optional(),
  })
  .strict();

api.get('/account', async (c) => c.json(await accountView(c.env, c.req.query('month'))));
api.post('/checklist/:id/paid', async (c) => {
  const body = z.object({ paid: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'dados inválidos' }, 400);
  try {
    await setPaid(c.env, c.req.param('id'), body.data.paid, c.get('email'));
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: String((err as Error).message).slice(0, 120) }, 400);
  }
});
for (const [path, schema, save, table] of [
  ['incomes', incomeIn, saveIncome, 'incomes'],
  ['fixed-bills', fixedIn, saveFixed, 'fixed_bills'],
] as const) {
  api.post(`/${path}`, async (c) => {
    const v = schema.safeParse(await c.req.json().catch(() => null));
    if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
    return c.json({ id: await save(c.env, null, v.data as never, c.get('email')) });
  });
  api.put(`/${path}/:id`, async (c) => {
    const v = schema.safeParse(await c.req.json().catch(() => null));
    if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
    return c.json({ id: await save(c.env, c.req.param('id'), v.data as never, c.get('email')) });
  });
  api.delete(`/${path}/:id`, async (c) => {
    await archive(c.env, table, c.req.param('id'), c.get('email'));
    return c.json({ ok: true });
  });
}

// Sua parte de uma fatura fechada (quando o banco não detalhou tudo). null apaga.
api.put('/cards/:id/bill/:ref/mine', async (c) => {
  const ref = c.req.param('ref');
  const body = z.object({ mineCents: z.number().int().min(0).max(100_000_000).nullable() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success || !/^\d{4}-\d{2}$/.test(ref)) return c.json({ error: 'dados inválidos' }, 400);
  const id = c.req.param('id');
  await c.env.DB.batch([
    body.data.mineCents == null
      ? c.env.DB.prepare('DELETE FROM bill_overrides WHERE card_id = ? AND reference = ?').bind(id, ref)
      : c.env.DB.prepare(
          `INSERT INTO bill_overrides (card_id, reference, mine_cents) VALUES (?, ?, ?)
           ON CONFLICT(card_id, reference) DO UPDATE SET mine_cents = excluded.mine_cents, created_at = CURRENT_TIMESTAMP`,
        ).bind(id, ref, body.data.mineCents),
    c.env.DB.prepare('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)').bind(c.get('email'), 'bill.mine', JSON.stringify({ id, ref, ...body.data })),
  ]);
  return c.json({ ok: true });
});

// Saldos reservados e valores por mês.
const reserveIn = z
  .object({
    name: z.string().trim().min(1).max(60),
    amountCents: money,
    type: z.enum(['fixed', 'flexible']),
    linkKind: z.enum(['category', 'merchant', 'manual']),
    linkValue: z.string().trim().max(40).nullable(),
  })
  .strict();
api.get('/reserves', async (c) => {
  const ref = c.req.query('ref');
  return c.json(await reservesView(c.env, clampMonth(ref && /^\d{4}-\d{2}$/.test(ref) ? ref : todayBr().slice(0, 7))));
});
api.post('/reserves', async (c) => {
  const v = reserveIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  return c.json({ id: await saveReserve(c.env, null, v.data, c.get('email')) });
});
api.put('/reserves/:id', async (c) => {
  const v = reserveIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  return c.json({ id: await saveReserve(c.env, c.req.param('id'), v.data, c.get('email')) });
});
api.delete('/reserves/:id', async (c) => {
  await archive(c.env, 'reserves', c.req.param('id'), c.get('email'));
  return c.json({ ok: true });
});
api.put('/amounts/:kind/:id/:month', async (c) => {
  const kind = c.req.param('kind');
  const month = c.req.param('month');
  const body = z.object({ amountCents: money.nullable() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success || !['income', 'fixed', 'reserve'].includes(kind) || !/^\d{4}-\d{2}$/.test(month)) {
    return c.json({ error: 'dados inválidos' }, 400);
  }
  await setMonthlyAmount(c.env, kind as 'income', c.req.param('id'), month, body.data.amountCents, c.get('email'));
  return c.json({ ok: true });
});

// Parceiro (compras do casal + extras) e receitas variáveis lançadas à mão.
const isMonth = (m: string | undefined): m is string => !!m && /^\d{4}-\d{2}$/.test(m);
api.get('/partner', async (c) => {
  const m = c.req.query('month');
  if (!isMonth(m)) return c.json({ error: 'mês inválido' }, 400);
  return c.json(await partnerView(c.env, m));
});
api.post('/manual-incomes', async (c) => {
  const v = z
    .object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      kind: z.literal('partner'),
      description: z.string().trim().min(1).max(80),
      amountCents: z.number().int().min(1).max(100_000_000),
    })
    .strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  return c.json({ id: await addManualIncome(c.env, v.data, c.get('email')) });
});
api.delete('/manual-incomes/:id', async (c) => {
  await removeManualIncome(c.env, c.req.param('id'), c.get('email'));
  return c.json({ ok: true });
});

// Parcelamentos: lista, próximos meses, correção e parcelamento seu.
const planIn = z
  .object({
    cardId: z.string().max(80),
    groupKey: z.string().max(200).nullable().optional(),
    name: z.string().trim().min(1).max(60),
    amountCents: money,
    totalCents: money.nullable().optional(),
    total: z.number().int().min(2).max(48),
    purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    firstRef: z.string().regex(/^\d{4}-\d{2}$/),
    holder: z.enum(['me', 'additional']),
    categoryId: z.string().max(40).nullable().optional(),
  })
  .strict();
api.get('/installments', async (c) => c.json(await installmentsView(c.env)));
api.post('/installment-plans', async (c) => {
  const v = planIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  return c.json({ id: await savePlan(c.env, null, v.data, c.get('email')) });
});
api.put('/installment-plans/:id', async (c) => {
  const v = planIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  return c.json({ id: await savePlan(c.env, c.req.param('id'), v.data, c.get('email')) });
});
api.delete('/installment-plans/:id', async (c) => {
  await removePlan(c.env, c.req.param('id'), c.get('email'));
  return c.json({ ok: true });
});

// Caixinhas: a lista inteira é salva de uma vez (nome, % em pontos-base, ativa).
const caixinhasIn = z
  .array(
    z.object({
      id: z.string().max(80).nullable(),
      name: z.string().trim().min(1).max(40),
      basisPoints: z.number().int().min(0).max(10_000),
      cdiPct: z.number().int().min(0).max(300),
      active: z.boolean(),
    }),
  )
  .max(20);
api.get('/caixinhas', async (c) => c.json(await caixinhasView(c.env)));
api.put('/caixinhas', async (c) => {
  const v = caixinhasIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  await saveCaixinhas(c.env, v.data, c.get('email'));
  return c.json(await caixinhasView(c.env));
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const centsIn = z.number().int().min(-100_000_000).max(100_000_000).refine((v) => v !== 0);
api.post('/caixinhas/entries', async (c) => {
  const v = z
    .array(z.object({ caixinhaId: z.string().max(80), date: isoDate, description: z.string().trim().min(1).max(80), amountCents: centsIn }).strict())
    .min(1)
    .max(20)
    .safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  try {
    await addEntries(c.env, v.data, c.get('email'));
  } catch (err) {
    return c.json({ error: String((err as Error).message).slice(0, 120) }, 400);
  }
  return c.json(await caixinhasView(c.env));
});
api.delete('/caixinhas/entries/:id', async (c) => {
  await removeEntry(c.env, c.req.param('id'), c.get('email'));
  return c.json(await caixinhasView(c.env));
});
api.get('/publis', async (c) => c.json(await publisView(c.env)));
api.post('/publis', async (c) => {
  const v = z
    .object({ date: isoDate, description: z.string().trim().min(1).max(80), amountCents: z.number().int().min(1).max(100_000_000) })
    .strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  await addPubli(c.env, v.data, c.get('email'));
  return c.json(await publisView(c.env));
});
api.delete('/publis/:id', async (c) => {
  await removePubli(c.env, c.req.param('id'), c.get('email'));
  return c.json(await publisView(c.env));
});

// Renda extra (Mais → Renda extra): publis, UGC e afiliados. Só para controle, isolada do resto.
const extraIn = z
  .object({
    date: isoDate,
    name: z.string().trim().min(1).max(80),
    source: z.enum(EXTRA_SOURCES),
    amountCents: z.number().int().min(1).max(100_000_000),
    expected: z.boolean().default(false),
  })
  .strict();
api.get('/extra-income', async (c) => c.json(await extraIncomeView(c.env)));
api.post('/extra-income', async (c) => {
  const v = extraIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  await addExtraIncome(c.env, v.data, c.get('email'));
  return c.json(await extraIncomeView(c.env));
});
api.put('/extra-income/:id', async (c) => {
  const v = extraIn.safeParse(await c.req.json().catch(() => null));
  if (!v.success) return c.json({ error: 'dados inválidos' }, 400);
  if (!(await updateExtraIncome(c.env, c.req.param('id'), v.data, c.get('email')))) return c.json({ error: 'entrada não encontrada' }, 404);
  return c.json(await extraIncomeView(c.env));
});
api.delete('/extra-income/:id', async (c) => {
  await removeExtraIncome(c.env, c.req.param('id'), c.get('email'));
  return c.json(await extraIncomeView(c.env));
});

// Backup do banco no R2: estado e um passo (o app chama em sequência no botão).
api.get('/backup', async (c) => c.json(await backupInfo(c.env)));
api.post('/backup/step', async (c) => c.json(await backupStep(c.env, new Date(), true)));

// Conexões e quando cada uma sincronizou.
api.get('/connections', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT c.id, c.institution, c.status, c.consent_expires_at, c.last_sync_at, c.last_error,
            (SELECT count(*) FROM transactions t
              WHERE t.account_id IN (SELECT id FROM accounts WHERE connection_id = c.id)
                 OR t.card_id IN (SELECT id FROM cards WHERE connection_id = c.id)) AS transactions
       FROM connections c ORDER BY c.institution`,
  ).all();
  return c.json(rows.results);
});

// Sincronizar um banco agora (botão "Atualizar" da tela de Conexões).
api.post('/sync/:connectionId', async (c) => {
  try {
    return c.json(await syncConnection(c.env, c.req.param('connectionId'), c.get('email')));
  } catch (err) {
    console.error('sync manual', err);
    return c.json({ error: String(err).slice(0, 200) }, 502);
  }
});

// Connect Token para abrir o Pluggy Connect no navegador (conectar ou reconectar um banco).
// O clientUserId vem do login do Access, não do corpo da requisição.
api.post('/pluggy/connect-token', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { itemId?: unknown };
  const itemId = typeof body.itemId === 'string' ? body.itemId : undefined;
  try {
    const accessToken = await createConnectToken(
      { clientId: c.env.PLUGGY_CLIENT_ID, clientSecret: c.env.PLUGGY_CLIENT_SECRET },
      { clientUserId: c.get('email'), itemId },
    );
    return c.json({ accessToken });
  } catch (err) {
    if (err instanceof PluggyConfigError) return c.json({ error: err.message }, 503);
    console.error(err);
    return c.json({ error: 'falha ao falar com a Pluggy' }, 502);
  }
});

app.route('/api', api);

// ---- Webhook da Pluggy: fora do Access, exige assinatura ----
app.post('/webhooks/pluggy', async (c) => {
  const raw = await c.req.text();
  const ok = await verifyPluggySignature(raw, c.req.header('X-Pluggy-Signature'), c.env.PLUGGY_WEBHOOK_SECRET);
  if (!ok) return c.json({ error: 'assinatura inválida' }, 401);

  const event = parseEvent(raw);
  if (!event) return c.json({ error: 'formato inválido' }, 400);

  // Aviso de outra aplicação da Pluggy: responde 2XX para não haver novas tentativas, e ignora.
  if (event.clientId && event.clientId !== c.env.PLUGGY_CLIENT_ID) return c.json({ received: true, ignored: true });

  // Mesmo aviso repetido (a Pluggy tenta de novo em caso de falha): processa uma vez só.
  const isNew = await registerEvent(c.env, event);

  // Responde já (limite de 10 s da Pluggy) e processa em segundo plano.
  if (isNew) c.executionCtx.waitUntil(processEvent(c.env, event));
  return c.json({ received: true });
});

app.notFound((c) => c.json({ error: 'não encontrado' }, 404));

export default {
  fetch: app.fetch,

  /**
   * Rotina a cada 15 minutos (wrangler.jsonc > triggers.crons): sincroniza a conexão
   * mais antiga, se ela tiver mais de 4 horas. Uma por vez cabe no plano grátis;
   * um banco novo entra em até 15 min e cada banco atualiza umas 6 vezes por dia.
   * TODO: consentimentos que vencem em 30 dias, lembretes do checklist, backup no R2.
   */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        const id = await stalestConnection(env, 4).catch((err) => (console.error('cron sync', err), null));
        if (id) await syncConnection(env, id, 'cron').catch((err) => console.error('cron sync', err));
        // Backup semanal: um pedaço por execução (domingo, ou se o último tiver mais de 7 dias).
        await backupStep(env).catch((err) => console.error('backup', err));
        // Taxa DI do Banco Central para o rendimento das caixinhas (só quando falta; no máximo 1x por hora).
        if (new Date().getUTCMinutes() < 15) await updateCdi(env).catch((err) => console.error('cdi', err));
      })().catch((err) => console.error('cron sync', err)),
    );
  },
} satisfies ExportedHandler<Env>;
