import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Esquema inicial (ADR-05). Regras:
 *  - dinheiro em centavos inteiros (`*_cents`)
 *  - datas de calendário como texto "AAAA-MM-DD"
 *  - campos editáveis guardam o valor do banco E a sua edição (`*_bank` / `*_user`)
 *  - nada de CPF, agência completa ou documentos
 * Gere a migração com: npm run db:generate
 */

const id = () => text('id').primaryKey();
const createdAt = () => text('created_at').notNull().default(sql`(CURRENT_TIMESTAMP)`);

/** Uma conexão do Meu Pluggy = um banco autorizado. */
export const connections = sqliteTable('connections', {
  id: id(),
  pluggyItemId: text('pluggy_item_id').notNull().unique(),
  institution: text('institution').notNull(), // "Nubank", "Itaú"...
  slug: text('slug'), // "itau": liga com card_finals.institution
  status: text('status', { enum: ['ok', 'reconnect', 'error'] }).notNull().default('ok'),
  consentExpiresAt: text('consent_expires_at'),
  lastSyncAt: text('last_sync_at'),
  lastError: text('last_error'),
  createdAt: createdAt(),
});

/** Contas bancárias (lado "Conta"). */
export const accounts = sqliteTable('accounts', {
  id: id(),
  connectionId: text('connection_id').notNull().references(() => connections.id),
  pluggyAccountId: text('pluggy_account_id').notNull().unique(),
  name: text('name').notNull(),
  balanceCents: integer('balance_cents'),
  balanceAt: text('balance_at'),
});

/** Cartões de crédito (lado "Cartão"). */
export const cards = sqliteTable('cards', {
  id: id(),
  connectionId: text('connection_id').notNull().references(() => connections.id),
  pluggyAccountId: text('pluggy_account_id').notNull().unique(),
  last4: text('last4'),
  nicknameBank: text('nickname_bank').notNull(),
  nicknameUser: text('nickname_user'),
  closingDayBank: integer('closing_day_bank'),
  closingDayUser: integer('closing_day_user'),
  dueDayBank: integer('due_day_bank'),
  dueDayUser: integer('due_day_user'),
  limitCents: integer('limit_cents'),
  availableCents: integer('available_cents'),
});

/**
 * Finais de cartão (4 últimos dígitos) e de quem são.
 * Um cartão da Pluggy pode trazer compras de vários plásticos: o seu físico, o seu
 * virtual e os adicionais. Só as compras com holder = 'me' contam nos seus gastos.
 * `institution` + `last4` identificam o final antes da 1ª sincronização; a
 * sincronização preenche `cardId` quando encontra o cartão.
 */
export const cardFinals = sqliteTable(
  'card_finals',
  {
    id: id(),
    institution: text('institution').notNull(), // "itau", "nubank"...
    last4: text('last4').notNull(),
    holder: text('holder', { enum: ['me', 'additional'] }).notNull(),
    holderName: text('holder_name'), // "Familiar"
    cardId: text('card_id').references(() => cards.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('card_finals_unique').on(t.institution, t.last4)],
);

export const categories = sqliteTable('categories', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

/** Correções suas viram regras: "PG *IFOOD" → Delivery (ADR-08, filtro 1). */
export const categoryRules = sqliteTable('category_rules', {
  id: id(),
  pattern: text('pattern').notNull().unique(), // merchantKey() da descrição do banco
  categoryId: text('category_id').references(() => categories.id), // nulo = regra só de nome
  friendlyName: text('friendly_name'),
  createdAt: createdAt(),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: id(),
    /** ID da Pluggy: garante que sincronizar duas vezes não duplica. */
    pluggyId: text('pluggy_id').unique(),
    source: text('source', { enum: ['card', 'account', 'manual', 'projected'] }).notNull(),
    cardId: text('card_id').references(() => cards.id),
    accountId: text('account_id').references(() => accounts.id),
    kind: text('kind', {
      enum: ['expense', 'refund', 'income', 'bill_payment', 'own_transfer', 'redemption', 'reimbursement'],
    }).notNull(),
    descriptionBank: text('description_bank').notNull(), // "PG *IFOOD DL 1029", só leitura
    nameUser: text('name_user'),
    nameAi: text('name_ai'),
    amountCents: integer('amount_cents').notNull(), // positivo = saída; estorno negativo
    purchaseDate: text('purchase_date').notNull(),
    postedDate: text('posted_date'),
    /** Mês de referência da fatura (mês do vencimento), "AAAA-MM". Só cartão. */
    billReference: text('bill_reference'),
    billReferenceUser: text('bill_reference_user'), // "Mover para outra fatura"
    installmentTotal: integer('installment_total'),
    installmentNumber: integer('installment_number'),
    installmentGroup: text('installment_group'), // liga as parcelas da mesma compra
    /** Final do plástico usado (creditCardMetadata.cardNumber) e de quem é. Só cartão. */
    cardLast4: text('card_last4'),
    holder: text('holder', { enum: ['me', 'additional', 'unknown'] }),
    /** Ainda não compensada no banco. Pendentes podem sumir ou trocar de ID na Pluggy. */
    pending: integer('pending', { mode: 'boolean' }).notNull().default(false),
    /**
     * Não conta em nenhum total. 'stuck_pending' = parcela que ficou pendente e nunca entrou
     * numa fatura (compra estornada que o banco continua mostrando); 'user' = você marcou.
     */
    excluded: integer('excluded', { mode: 'boolean' }).notNull().default(false),
    excludedReason: text('excluded_reason', { enum: ['stuck_pending', 'user'] }),
    /** Entrada na conta marcada por você: renda fixa (incomeId), variável ou não conta. */
    /** Compra do casal: % que é do parceiro (null = só sua). */
    sharedPct: integer('shared_pct'),
    /** Compra em outra moeda: código (USD) e valor original; amount_cents é o valor em reais do banco. */
    currencyCode: text('currency_code'),
    amountOriginalCents: integer('amount_original_cents'),
    /** Valor que o banco mandou (sempre atualizado) e o que você corrigiu à mão; amount_cents = o seu, senão o do banco. */
    amountBankCents: integer('amount_bank_cents'),
    amountUserCents: integer('amount_user_cents'),
    incomeKind: text('income_kind', { enum: ['fixed', 'variable', 'ignore'] }),
    incomeId: text('income_id'),
    /** Categoria original da Pluggy ("18020000"), para refazer o mapeamento se mudarmos as regras. */
    pluggyCategoryId: text('pluggy_category_id'),
    categoryId: text('category_id').references(() => categories.id),
    categorySource: text('category_source', { enum: ['rule', 'pluggy', 'ai', 'user'] }),
    aiConfidence: integer('ai_confidence'), // 0–100
    needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
    reserveId: text('reserve_id'),
    notes: text('notes'),
    createdAt: createdAt(),
  },
  (t) => [
    index('tx_bill_idx').on(t.cardId, t.billReference),
    index('tx_date_idx').on(t.purchaseDate),
  ],
);

/** Faturas fechadas, como o banco informa (GET /bills). Dão o dia de fechamento real. */
export const cardBills = sqliteTable(
  'card_bills',
  {
    id: id(),
    pluggyBillId: text('pluggy_bill_id').notNull().unique(),
    cardId: text('card_id').notNull().references(() => cards.id),
    reference: text('reference').notNull(), // "AAAA-MM" do vencimento
    closingDate: text('closing_date'),
    dueDate: text('due_date').notNull(),
    totalCents: integer('total_cents').notNull(),
    minimumCents: integer('minimum_cents'),
  },
  (t) => [index('card_bills_ref_idx').on(t.cardId, t.reference)],
);

/** Saldos reservados do cartão (mercado, areia, remédio). */
export const reserves = sqliteTable('reserves', {
  id: id(),
  name: text('name').notNull(),
  monthlyCents: integer('monthly_cents').notNull(),
  type: text('type', { enum: ['fixed', 'flexible'] }).notNull(),
  linkKind: text('link_kind', { enum: ['category', 'merchant', 'manual'] }).notNull(),
  linkValue: text('link_value'), // id da categoria ou padrão do estabelecimento
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

/** Renda fixa (salário etc.). Conta pelo mês do calendário em que entra. */
export const incomes = sqliteTable('incomes', {
  id: id(),
  name: text('name').notNull(),
  amountCents: integer('amount_cents').notNull(),
  day: integer('day').notNull(), // dia do mês em que costuma cair
  accountId: text('account_id').references(() => accounts.id),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
});

/** Contas fixas da conta bancária (boletos e Pix). */
export const fixedBills = sqliteTable('fixed_bills', {
  id: id(),
  name: text('name').notNull(),
  method: text('method', { enum: ['boleto', 'pix', 'debito_automatico'] }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  estimated: integer('estimated', { mode: 'boolean' }).notNull().default(false),
  dueDay: integer('due_day').notNull(),
  accountId: text('account_id').references(() => accounts.id),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

/** Itens do checklist de um mês: faturas (automáticas) e contas fixas. Único lugar do "pago". */
export const checklistItems = sqliteTable(
  'checklist_items',
  {
    id: id(),
    month: text('month').notNull(), // "AAAA-MM"
    origin: text('origin', { enum: ['card_bill', 'fixed_bill', 'manual'] }).notNull(),
    cardId: text('card_id').references(() => cards.id),
    fixedBillId: text('fixed_bill_id').references(() => fixedBills.id),
    name: text('name').notNull(),
    amountCents: integer('amount_cents').notNull(),
    dueDate: text('due_date').notNull(),
    adjustedDueDate: text('adjusted_due_date').notNull(),
    paidAt: text('paid_at'),
    /** 'auto' = o app achou o pagamento nas transações; 'user' = você marcou. */
    paidSource: text('paid_source', { enum: ['auto', 'user'] }),
    /** Transação que pagou este item (quando achada). */
    paidTxId: text('paid_tx_id'),
  },
  (t) => [uniqueIndex('checklist_unique').on(t.month, t.origin, t.cardId, t.fixedBillId)],
);

export const holidays = sqliteTable('holidays', {
  date: text('date').primaryKey(),
  name: text('name').notNull(),
});

/** Camada 10 do ADR-06: rastro de sincronizações, edições e logins. */
export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  at: createdAt(),
  actor: text('actor').notNull(), // e-mail, "cron" ou "webhook"
  action: text('action').notNull(),
  detail: text('detail'),
});

/**
 * Avisos da Pluggy já recebidos. A Pluggy pode repetir o mesmo aviso
 * (tentativas extras), então guardamos o eventId para processar uma vez só.
 */
export const webhookEvents = sqliteTable('webhook_events', {
  eventId: text('event_id').primaryKey(),
  event: text('event').notNull(),
  itemId: text('item_id'),
  receivedAt: createdAt(),
  processedAt: text('processed_at'),
  error: text('error'),
});

/**
 * Sua parte de uma fatura fechada, informada por você, quando o banco não detalhou tudo
 * (ex.: Itaú só compartilha compras a partir de 23/09/2026; parcelas de compras anteriores
 * entram no total da fatura sem detalhe). O adicional vira o restante do valor do banco.
 */
export const billOverrides = sqliteTable(
  'bill_overrides',
  {
    cardId: text('card_id').notNull().references(() => cards.id),
    reference: text('reference').notNull(), // "AAAA-MM"
    mineCents: integer('mine_cents').notNull(),
    updatedAt: createdAt(),
  },
  (t) => [uniqueIndex('bill_overrides_pk').on(t.cardId, t.reference)],
);

/**
 * Valor de um mês específico para renda fixa, conta fixa ou saldo reservado
 * (salário que variou, luz e internet que mudam todo mês).
 * Sem valor no mês, vale o último mês anterior preenchido; sem nenhum, o valor do cadastro.
 */
export const monthlyAmounts = sqliteTable(
  'monthly_amounts',
  {
    kind: text('kind', { enum: ['income', 'fixed', 'reserve'] }).notNull(),
    itemId: text('item_id').notNull(),
    month: text('month').notNull(), // "AAAA-MM"
    amountCents: integer('amount_cents').notNull(),
    updatedAt: createdAt(),
  },
  (t) => [uniqueIndex('monthly_amounts_pk').on(t.kind, t.itemId, t.month)],
);

/**
 * Parcelamentos informados por você.
 * - 'manual': compra que o banco não mostra (Itaú antes de 23/09/2026). Gera todas as parcelas.
 * - 'fix': correção de um parcelamento que o app acompanha (group_key = installment_group):
 *   número de parcelas e fatura da 1ª parcela. As parcelas que o banco não mandou são previstas.
 */
export const installmentPlans = sqliteTable('installment_plans', {
  id: id(),
  cardId: text('card_id').notNull().references(() => cards.id),
  kind: text('kind', { enum: ['manual', 'fix'] }).notNull(),
  groupKey: text('group_key'),
  name: text('name').notNull(),
  amountCents: integer('amount_cents').notNull(), // valor de cada parcela
  /** Valor total da compra, quando você informou: a 1ª parcela leva a diferença dos centavos. */
  totalCents: integer('total_cents'),
  total: integer('total').notNull(),
  purchaseDate: text('purchase_date'),
  firstRef: text('first_ref').notNull(), // fatura da 1ª parcela, "AAAA-MM"
  holder: text('holder', { enum: ['me', 'additional'] }).notNull().default('me'),
  categoryId: text('category_id').references(() => categories.id),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
});

/** Caixinhas: como dividir uma receita, em pontos-base (5000 = 50%). Só informativo. */
export const caixinhas = sqliteTable('caixinhas', {
  id: id(),
  name: text('name').notNull(),
  basisPoints: integer('basis_points').notNull(),
  /** Rendimento: % do CDI (120 = 120% do CDI); 0 = não rende. */
  cdiPct: integer('cdi_pct').notNull().default(120),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
});

/** Regra por pagador para as entradas da conta ("GAIA TECH" = Salário; "Bytedance" = variável). */
export const incomeRules = sqliteTable('income_rules', {
  pattern: text('pattern').primaryKey(), // payerKey() da descrição
  kind: text('kind', { enum: ['fixed', 'variable', 'ignore'] }).notNull(),
  incomeId: text('income_id'),
  createdAt: createdAt(),
});

/**
 * Compras do casal: % que é do parceiro, por compra parcelada (cartão + installment_group).
 * Vale para todas as parcelas, inclusive as que ainda vão chegar ou estão previstas.
 * (Compra à vista guarda o % direto na transação.)
 */
export const sharedGroups = sqliteTable(
  'shared_groups',
  {
    cardId: text('card_id').notNull(),
    groupKey: text('group_key').notNull(),
    pct: integer('pct').notNull(), // 1–100, parte do parceiro
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('shared_groups_pk').on(t.cardId, t.groupKey)],
);

/**
 * Entradas lançadas à mão num mês: 'variable' = receitas variáveis (vídeos, publis);
 * 'partner' = valor extra que o parceiro vai mandar além da parte dele nas compras do casal.
 */
export const manualIncomes = sqliteTable('manual_incomes', {
  id: id(),
  month: text('month').notNull(), // "AAAA-MM"
  kind: text('kind', { enum: ['variable', 'partner'] }).notNull(),
  description: text('description').notNull(),
  amountCents: integer('amount_cents').notNull(),
  createdAt: createdAt(),
});

/** Movimentos das caixinhas, lançados à mão: + guardou, − tirou. O rendimento é calculado (CDI). */
export const caixinhaEntries = sqliteTable('caixinha_entries', {
  id: id(),
  caixinhaId: text('caixinha_id').notNull(),
  date: text('date').notNull(), // "AAAA-MM-DD"
  description: text('description').notNull(),
  amountCents: integer('amount_cents').notNull(),
  createdAt: createdAt(),
});

/** Taxa DI diária (% ao dia), do Banco Central (série SGS 12). */
export const cdiRates = sqliteTable('cdi_rates', {
  date: text('date').primaryKey(),
  rate: real('rate').notNull(),
});

/**
 * Renda extra (Mais → Renda extra): publis, UGC e afiliados, só para controle.
 * Tabela isolada: nenhuma outra tela ou conta do app lê daqui.
 */
export const extraIncomes = sqliteTable('extra_incomes', {
  id: id(),
  date: text('date').notNull(), // "AAAA-MM-DD"
  name: text('name').notNull(),
  source: text('source', { enum: ['publi', 'ugc', 'afiliado', 'monetizacao'] }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  // Previsto: o valor ainda não caiu; `date` é quando deve cair.
  expected: integer('expected', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
});

/** Dinheiro a mais das publis: histórico separado, não entra na renda nem em nenhum total. */
export const publis = sqliteTable('publis', {
  id: id(),
  date: text('date').notNull(), // "AAAA-MM-DD"
  description: text('description').notNull(),
  amountCents: integer('amount_cents').notNull(),
  createdAt: createdAt(),
});
