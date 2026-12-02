/** Formato das respostas da API, compartilhado entre o Worker e as telas. */
import type { ExtraIncomeEntry } from './extra-income';
import type { Cents } from './money';

export type BillStatus = 'open' | 'closed' | 'past';

export type CardSummary = {
  id: string;
  name: string; // "Itaú"
  short: string; // "It"
  color: string;
  closingDay: number | null;
  dueDay: number | null;
  /** Fatura aberta hoje. */
  open: {
    closeDate: string;
    dueDate: string;
    /** Vencimento ajustado para dia útil. */
    adjustedDueDate: string;
    reference: string;
    daysToClose: number;
    mineCents: Cents;
  } | null;
  limitCents: number | null;
  availableCents: number | null;
};

export type MonthBill = {
  cardId: string;
  name: string;
  short: string;
  color: string;
  status: BillStatus;
  closeDate: string | null;
  dueDate: string | null;
  adjustedDueDate: string | null;
  adjustedReason: string | null;
  mineCents: Cents;
  additionalCents: Cents;
  /** Total oficial do banco, quando a fatura já fechou. */
  bankTotalCents: Cents | null;
  /**
   * Fatura fechada: valor do banco menos as compras que ele detalhou. Positivo = compras
   * de antes do período importado; negativo = estornos ou créditos que o banco não detalhou.
   */
  gapCents: Cents | null;
  /** Pendentes que não entraram na fatura fechada (autorizações canceladas ou duplicadas). */
  notBilledCents: Cents;
  /** O cartão tem adicional: a diferença não detalhada não é atribuída a ninguém. */
  hasAdditional: boolean;
  /** O que mostrar como "sua parte": compras suas + diferença (se não houver adicional). */
  totalCents: Cents;
  /** Sua parte informada por você (fatura fechada com diferença não detalhada). */
  mineOverrideCents: Cents | null;
};

/** reservedLeftCents: o que resta das reservas ligadas a esta categoria (null = sem reserva). */
export type CategorySlice = { id: string | null; name: string; color: string; cents: Cents; reservedLeftCents?: Cents | null };

export type HomeResponse = {
  today: string;
  lastSyncAt: string | null;
  reconnect: string[];
  cards: CardSummary[];
  month: {
    reference: string;
    bills: MonthBill[];
    totalMineCents: Cents;
    categories: CategorySlice[];
  };
  accounts: { name: string; balanceCents: Cents | null }[];
  budget: Budget;
  /** Resumo do mês, como na planilha: entradas (renda fixa) e contas fixas daquele mês. */
  summary: {
    incomes: { name: string; day: number; amountCents: Cents; source: string }[];
    /** Parte do parceiro nas compras do casal + extras. */
    partnerCents: Cents;
    fixed: { name: string; method: string; day: number; amountCents: Cents; estimated: boolean }[];
  };
};

export type TxItem = {
  id: string;
  name: string;
  description: string;
  date: string;
  amountCents: Cents;
  kind: string;
  category: string | null;
  installment: string | null; // "2 de 6"
  holder: 'me' | 'additional' | 'unknown' | null;
  needsReview: boolean;
  pending: boolean;
  /** Não conta em nenhum total (estorno não detalhado ou marcado por você). */
  excluded: boolean;
  /** Compra do casal: % que é do parceiro (null = só sua). */
  sharedPct: number | null;
  /** Parcela prevista pelo app (o banco ainda não lançou). */
  projected?: boolean;
};

export type BillResponse = {
  today: string;
  card: CardSummary;
  cards: { id: string; name: string }[];
  timeline: { reference: string; status: BillStatus; mineCents: Cents }[];
  bill: MonthBill & { reference: string; cycleStart: string | null; count: number };
  transactions: TxItem[];
  additional: TxItem[];
  payments: TxItem[];
  /** Pendentes que ficaram de fora da fatura já fechada. */
  notBilled: TxItem[];
};

export type TxListItem = TxItem & {
  source: 'card' | 'account' | 'manual' | 'projected';
  origin: string; // "Itaú" (cartão) ou "Inter" (conta)
  billReference: string | null;
};

export type TxListResponse = { items: TxListItem[]; reviewCount: number; hasMore: boolean };

export type TxDetail = TxListItem & {
  purchaseDate: string;
  postedDate: string | null;
  cardId: string | null;
  cardLast4: string | null;
  categoryId: string | null;
  categorySource: 'rule' | 'pluggy' | 'ai' | 'user' | null;
  nameSource: 'user' | 'rule' | null;
  billReferenceBank: string | null;
  billMoved: boolean;
  /** O cartão tem finais cadastrados (adicional): dá para escolher de quem é. */
  hasAdditional: boolean;
  merchant: string;
  /** Quantas outras transações têm o mesmo estabelecimento. */
  similarCount: number;
  notes: string | null;
  excludedReason: 'stuck_pending' | 'user' | null;
  reserveId: string | null;
  /** Compra em outra moeda: o valor original (o amountCents é o convertido para reais pelo banco). */
  original: { currency: string; amountCents: Cents } | null;
  /** Valor que o banco mandou; amountEdited = você corrigiu o valor. */
  amountBankCents: Cents;
  amountEdited: boolean;
};

export type TxPatch = {
  name?: string | null;
  categoryId?: string | null;
  holder?: 'me' | 'additional';
  billReference?: string | null;
  notes?: string | null;
  excluded?: boolean;
  /** Saldo reservado que esta compra desconta; 'none' = nenhum; null = automático. */
  reserveId?: string | null;
  /** Casal: % do parceiro (1–100); null = só sua. Parcelada: vale para todas as parcelas. */
  sharedPct?: number | null;
  /** Valor corrigido por você; null = volta ao valor do banco. */
  amountCents?: Cents | null;
  applyToSimilar?: boolean;
};

export type Category = { id: string; name: string; color: string | null };

/** Categoria na tela de edição: com a contagem de compras e se está visível. */
export type CategoryAdmin = Category & { active: boolean; count: number };

export type Method = 'boleto' | 'pix' | 'debito_automatico';

/** amountCents = valor do mês pedido; source diz de onde veio (o mês, o mês anterior ou o cadastro). */
export type MonthlyValue = { amountCents: Cents; baseCents: Cents; source: 'month' | 'previous' | 'default'; fromMonth: string | null };

export type Income = MonthlyValue & { id: string; name: string; day: number; accountId: string | null };

export type FixedBill = MonthlyValue & {
  id: string;
  name: string;
  method: Method;
  estimated: boolean;
  dueDay: number;
  accountId: string | null;
};

export type ChecklistItem = {
  id: string;
  origin: 'card_bill' | 'fixed_bill';
  name: string;
  detail: string;
  amountCents: Cents;
  amountNote: string | null;
  dueDate: string;
  adjustedDueDate: string;
  adjustedReason: string | null;
  paidAt: string | null;
  paidSource: 'auto' | 'user' | null;
  cardId: string | null;
  fixedBillId: string | null;
};

export type AccountResponse = {
  today: string;
  month: string;
  /** Só para escolher a conta no cadastro (o saldo não aparece mais na aba). */
  accounts: { id: string; name: string; balanceCents: Cents | null }[];
  incomes: Income[];
  fixedBills: FixedBill[];
  checklist: ChecklistItem[];
  /** Parceiro: parte dele nas compras do casal (faturas que vencem no mês) + extras. */
  partner: { shareCents: Cents; extrasCents: Cents; totalCents: Cents };
  totals: {
    incomeCents: Cents;
    partnerCents: Cents;
    /** Renda fixa + Parceiro. */
    entradasCents: Cents;
    fixedCents: Cents;
    /** Entradas − contas fixas: o que sobra da conta para pagar o cartão. */
    availableCents: Cents;
    checklistCents: Cents;
    paidCents: Cents;
  };
};

/** Orçamento do cartão para o contador do Início, por mês de fatura. */
export type Budget = {
  /** Por mês de fatura: renda e contas fixas daquele mês, faturas e o que ainda resta das reservas. */
  byRef: Record<string, { incomeCents: Cents; fixedCents: Cents; billsCents: Cents; reservedLeftCents: Cents }>;
} | null;

export type Reserve = MonthlyValue & {
  id: string;
  name: string;
  type: 'fixed' | 'flexible';
  linkKind: 'category' | 'merchant' | 'manual';
  linkValue: string | null;
  /** "Categoria Pets", "Loja COBASI", "Só as que você escolher". */
  linkLabel: string;
  spentCents: Cents;
  leftCents: Cents;
  count: number;
};

export type ReservesResponse = {
  reference: string;
  items: Reserve[];
  totals: {
    reservedCents: Cents;
    spentCents: Cents;
    /** O que ainda resta reservar (só a parte positiva de cada reserva). */
    leftCents: Cents;
    flexibleCents: Cents;
    incomeCents: Cents | null;
  };
};

export type InstallmentGroup = {
  /** "cardId|installment_group" */
  key: string;
  cardId: string;
  cardName: string;
  groupKey: string;
  name: string;
  holder: 'me' | 'additional' | 'unknown' | null;
  categoryId: string | null;
  total: number;
  amountCents: Cents;
  purchaseDate: string;
  firstRef: string;
  lastRef: string;
  items: { n: number; ref: string; projected: boolean }[];
  /** Parcelas em faturas que ainda não fecharam. */
  remainingCount: number;
  remainingCents: Cents;
  /** totalCents: o valor total que você informou (a 1ª parcela leva a diferença dos centavos). */
  plan: { id: string; kind: 'manual' | 'fix'; totalCents: number | null } | null;
};

export type InstallmentsResponse = {
  today: string;
  months: { reference: string; mineCents: Cents; additionalCents: Cents; ending: number }[];
  groups: InstallmentGroup[];
  cards: { id: string; name: string; hasAdditional: boolean; closingDay: number | null; dueDay: number | null }[];
};

export type PlanInput = {
  cardId: string;
  /** Presente = correção de um parcelamento que o app acompanha. */
  groupKey?: string | null;
  name: string;
  amountCents: Cents;
  /** Valor total da compra: a 1ª parcela leva a diferença dos centavos. */
  totalCents?: Cents | null;
  total: number;
  purchaseDate?: string | null;
  firstRef: string;
  holder: 'me' | 'additional';
  categoryId?: string | null;
};

export type CaixinhaEntry = { id: string; date: string; description: string; amountCents: Cents };

export type CaixinhaItem = {
  id: string;
  name: string;
  basisPoints: number;
  /** Rendimento em % do CDI (0 = não rende). */
  cdiPct: number;
  active: boolean;
  /** O que você guardou (soma dos movimentos). */
  principalCents: Cents;
  /** Rendimento calculado (bruto, sem IR). */
  yieldCents: Cents;
  totalCents: Cents;
  entries: CaixinhaEntry[];
};

export type CaixinhasResponse = {
  today: string;
  items: CaixinhaItem[];
  /** Último dia com taxa DI do Banco Central. */
  lastRateDate: string | null;
  totals: { principalCents: Cents; yieldCents: Cents; totalCents: Cents };
};

/** Dinheiro a mais das publis (não conta como renda). */
export type PubliItem = { id: string; date: string; description: string; amountCents: Cents };

/** Entrada lançada à mão (receita variável ou extra do parceiro). */
export type ManualIncome = { id: string; description: string; amountCents: Cents };

export type PartnerResponse = {
  month: string;
  items: {
    id: string;
    name: string;
    date: string;
    card: string;
    amountCents: Cents;
    sharedPct: number;
    shareCents: Cents;
    installment: string | null;
    projected: boolean;
  }[];
  extras: ManualIncome[];
  shareCents: Cents;
  extrasCents: Cents;
  totalCents: Cents;
};

/** Cartão → Todos: faturas de todos os cartões que vencem no mês. */
export type AllBillsResponse = {
  today: string;
  reference: string;
  cards: { id: string; name: string }[];
  bills: { cardId: string; name: string; status: BillStatus; adjustedDueDate: string | null; totalCents: Cents }[];
  totalCents: Cents;
  transactions: (TxItem & { cardId: string; origin: string })[];
  reviewCount: number;
};

/** Renda extra (Mais → Renda extra): só para controle, não entra em nenhum outro total. */
export type ExtraIncomeResponse = { today: string; items: ExtraIncomeEntry[] };
