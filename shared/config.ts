/**
 * Primeiro mês que o app mostra (mês do vencimento da fatura / mês do calendário na conta).
 * Os meses anteriores ficam guardados no banco e no backup, só não aparecem nas telas:
 * até dezembro/2026 esses dados ficavam numa planilha.
 */
export const VISIBLE_FROM = '2027-01';

/** O mês pedido, mas nunca antes do primeiro mês visível. */
export const clampMonth = (ref: string) => (ref < VISIBLE_FROM ? VISIBLE_FROM : ref);
