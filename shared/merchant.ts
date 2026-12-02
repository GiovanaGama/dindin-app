/**
 * Chave de estabelecimento: liga compras da mesma loja mesmo com descrições
 * um pouco diferentes ("PG *IFOOD DL 1029" e "PG *IFOOD DL 2211" → "PG IFOOD DL").
 * É o que vira regra quando você corrige uma categoria ou um nome.
 */
import { CITY_TAIL } from './display';

export function merchantKey(description: string): string {
  return description
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\bPARC(ELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/g, ' ')
    // o que vem depois de vários espaços costuma ser cidade/país, salvo prefixo curto ("EC     *MP*LOJA")
    .split(/\s{2,}/)
    .reduce((acc, part) => (acc.replace(/[^A-Z]/g, '').length < 4 ? `${acc} ${part}`.trim() : acc), '')
    .replace(/\d+/g, ' ')
    .replace(/[^A-Z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(CITY_TAIL, '') // cidade grudada: "ALIEXPRESSSAO PAULOBRA"
    .replace(/\s+BR$/, '')
    .trim()
    .slice(0, 28)
    .trim();
}
