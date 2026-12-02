/**
 * Tradução de uma transação da Pluggy para o formato do dindin. Funções puras, sem banco.
 *
 * Convenções observadas nos dados reais (27/11/2026):
 *  - Cartão: amount > 0 é compra; amount < 0 é crédito (pagamento de fatura, estorno).
 *  - Conta:  amount < 0 é saída; amount > 0 é entrada.
 *  - No dindin, amountCents > 0 é sempre saída de dinheiro; estornos e entradas ficam negativos.
 *  - Datas da Pluggy vêm em UTC; o dia que vale é o de Brasília (UTC−3, sem horário de verão).
 */
import { holderFor, type CardFinal, type Holder } from '../../shared/card-holder';

export type Kind = 'expense' | 'refund' | 'income' | 'bill_payment' | 'own_transfer' | 'redemption' | 'reimbursement';

export type PluggyTx = {
  id: string;
  description: string;
  amount: number;
  /** Compra em outra moeda: o valor convertido para reais pelo banco (vem junto com currencyCode). */
  amountInAccountCurrency?: number | null;
  currencyCode?: string | null;
  date: string;
  status?: string; // POSTED | PENDING
  type: 'DEBIT' | 'CREDIT';
  operationType?: string | null;
  category?: string | null;
  categoryId?: string | null;
  creditCardMetadata?: {
    cardNumber?: string | null;
    purchaseDate?: string | null;
    totalInstallments?: number | null;
    installmentNumber?: number | null;
    billForecastDate?: string | null; // "AAAA-MM"
  } | null;
};

/** "2026-11-22T02:10:00Z" → "2026-11-21" (dia em Brasília). */
export function brDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso.slice(0, 10);
  return new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Valor em reais. Compra em dólar (ou outra moeda) vem com amount na moeda original e
 * amountInAccountCurrency já convertido pelo banco: usamos o convertido, com o sinal do original.
 */
export function brlAmount(tx: Pick<PluggyTx, 'amount' | 'amountInAccountCurrency' | 'currencyCode'>): number {
  if (tx.currencyCode && tx.currencyCode !== 'BRL' && tx.amountInAccountCurrency != null) {
    return Math.sign(tx.amount || 1) * Math.abs(tx.amountInAccountCurrency);
  }
  return tx.amount;
}

/** Moeda original (só quando não é real) e o valor nela, em centavos. */
function original(tx: PluggyTx): { currencyCode: string | null; amountOriginalCents: number | null } {
  if (!tx.currencyCode || tx.currencyCode === 'BRL') return { currencyCode: null, amountOriginalCents: null };
  return { currencyCode: tx.currencyCode, amountOriginalCents: Math.abs(toCents(tx.amount)) };
}

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

const startsWith = (id: string | null | undefined, prefix: string) => !!id && id.startsWith(prefix);

export function kindForCard(tx: PluggyTx): Kind {
  const op = tx.operationType ?? '';
  if (op === 'PAGAMENTO_FATURA' || tx.categoryId === '05100000') return 'bill_payment';
  if (op === 'ESTORNO') return 'refund';
  // Inter e Itaú não marcam PAGAMENTO_FATURA: o pagamento vem como crédito na
  // categoria "Transfers" (05...) ou com descrição de pagamento.
  if (tx.amount < 0 && (startsWith(tx.categoryId, '05') || /\bPAGTO\b|PAGAMENTO (COM SALDO|DE FATURA|RECEBIDO)/i.test(tx.description))) {
    return 'bill_payment';
  }
  return tx.amount < 0 ? 'refund' : 'expense';
}

export function kindForAccount(tx: PluggyTx): Kind {
  const op = tx.operationType ?? '';
  const cat = tx.categoryId;
  const isIn = tx.amount > 0;
  if (cat === '05100000') return 'bill_payment'; // pagamento de fatura saindo da conta
  if (op === 'RESGATE_APLIC_FINANCEIRA' || startsWith(cat, '03')) return isIn ? 'redemption' : 'own_transfer';
  if (
    op === 'TRANSFERENCIA_SALDO_RESERVADO' ||
    op === 'TRANSFERENCIA_MESMA_INSTITUICAO' ||
    startsWith(cat, '04') || // mesma titularidade
    cat === '05060000' // transferência interna
  ) {
    return 'own_transfer';
  }
  return isIn ? 'income' : 'expense';
}

/**
 * Categorias da Pluggy → as 17 do dindin. A mais específica ganha (prefixo mais longo).
 * `generic` = categoria vaga demais ("Shopping", "Other"): vai para Revisar.
 */
const CATEGORY_MAP: [prefix: string, ours: string, generic?: true][] = [
  ['10', 'mercado'],
  ['1102', 'delivery'],
  ['11', 'alimentacao'],
  ['0803', 'pets'],
  ['1802', 'farmacia'],
  ['18', 'saude'],
  ['0703', 'saude'],
  ['0804', 'roupas'],
  ['17', 'moradia'],
  ['19', 'transporte'],
  ['12', 'viagens'],
  ['09', 'assinaturas'],
  ['0701', 'assinaturas'],
  ['0704', 'lazer'],
  ['0807', 'lazer'],
  ['0702', 'educacao'],
  ['0806', 'educacao'],
  ['15', 'impostos'], // inclui IOF (15030000)
  ['16', 'impostos'], // tarifas do cartão
  ['0201', 'impostos'], // juros e atraso
  ['20', 'impostos'], // seguros
  ['0808', 'trabalho'],
  ['0103', 'trabalho'],
  ['08', 'outros', true],
  ['07', 'outros', true],
  ['99', 'outros', true],
];

export function categoryFor(pluggyCategoryId: string | null | undefined): { id: string; generic: boolean } | null {
  if (!pluggyCategoryId) return null;
  let best: (typeof CATEGORY_MAP)[number] | undefined;
  for (const row of CATEGORY_MAP) {
    if (pluggyCategoryId.startsWith(row[0]) && (!best || row[0].length > best[0].length)) best = row;
  }
  return best ? { id: best[1], generic: !!best[2] } : null;
}

/** "RD SAUDE ONLI PARC 01/02 SAO PAULO" e "... PARC 02/02 ..." viram a mesma chave. */
export function installmentGroupKey(cardKey: string, tx: PluggyTx): string | null {
  const m = tx.creditCardMetadata;
  if (!m?.totalInstallments || m.totalInstallments < 2) return null;
  const desc = tx.description
    .toUpperCase()
    .replace(/\bPARC(ELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/g, '')
    .replace(/\d{1,2}\s*\/\s*\d{1,2}/g, '') // também grudado: "MN15UBE01/08"
    .replace(/\s+/g, ' ')
    .trim();
  const purchase = m.purchaseDate ? brDate(m.purchaseDate) : '';
  return `${cardKey}|${purchase}|${m.totalInstallments}|${desc}`;
}

export type MappedTx = {
  pluggyId: string;
  kind: Kind;
  descriptionBank: string;
  amountCents: number;
  purchaseDate: string;
  postedDate: string;
  billReference: string | null;
  installmentTotal: number | null;
  installmentNumber: number | null;
  installmentGroup: string | null;
  cardLast4: string | null;
  holder: Holder | null;
  categoryId: string | null;
  pluggyCategoryId: string | null;
  needsReview: boolean;
  pending: boolean;
  /** Compra em outra moeda: código (USD) e valor original em centavos. */
  currencyCode: string | null;
  amountOriginalCents: number | null;
};

const SPENDING: Kind[] = ['expense', 'refund'];

export function mapCardTx(tx: PluggyTx, cardKey: string, finals: readonly CardFinal[]): MappedTx {
  const m = tx.creditCardMetadata ?? {};
  const kind = kindForCard(tx);
  // Pagamento de fatura não é de ninguém: o Itaú às vezes põe o final de um adicional nele.
  const holder = SPENDING.includes(kind) ? holderFor(m.cardNumber, finals) : null;
  const cat = SPENDING.includes(kind) ? categoryFor(tx.categoryId) : null;
  return {
    pluggyId: tx.id,
    kind,
    descriptionBank: tx.description,
    amountCents: toCents(brlAmount(tx)),
    purchaseDate: brDate(m.purchaseDate ?? tx.date),
    postedDate: brDate(tx.date),
    billReference: m.billForecastDate ?? null,
    installmentTotal: m.totalInstallments && m.totalInstallments > 1 ? m.totalInstallments : null,
    installmentNumber: m.totalInstallments && m.totalInstallments > 1 ? (m.installmentNumber ?? null) : null,
    installmentGroup: installmentGroupKey(cardKey, tx),
    cardLast4: m.cardNumber ?? null,
    holder,
    categoryId: cat?.id ?? null,
    pluggyCategoryId: tx.categoryId ?? null,
    needsReview: SPENDING.includes(kind) && (!cat || cat.generic || holder === 'unknown'),
    pending: tx.status === 'PENDING',
    ...original(tx),
  };
}

export function mapAccountTx(tx: PluggyTx): MappedTx {
  const kind = kindForAccount(tx);
  const cat = kind === 'expense' ? categoryFor(tx.categoryId) : null;
  return {
    pluggyId: tx.id,
    kind,
    descriptionBank: tx.description,
    amountCents: -toCents(brlAmount(tx)),
    purchaseDate: brDate(tx.date),
    postedDate: brDate(tx.date),
    billReference: null,
    installmentTotal: null,
    installmentNumber: null,
    installmentGroup: null,
    cardLast4: null,
    holder: null,
    categoryId: cat?.id ?? null,
    pluggyCategoryId: tx.categoryId ?? null,
    needsReview: kind === 'expense' && (!cat || cat.generic),
    pending: tx.status === 'PENDING',
    ...original(tx),
  };
}

/** Dia do mês de uma data ISO da Pluggy ("2026-11-19T00:00:00.000Z" → 19). */
export function dayOf(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = Number(iso.slice(8, 10));
  return d >= 1 && d <= 31 ? d : null;
}
