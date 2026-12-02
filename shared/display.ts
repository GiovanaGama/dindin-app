/** Textos para a tela. */

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "2026-12" → "dezembro" (ou "dezembro 2026"). */
export function monthName(reference: string, withYear = false): string {
  const [y, m] = reference.split('-').map(Number) as [number, number];
  const name = MONTHS[m - 1] ?? reference;
  return withYear ? `${name} ${y}` : name;
}

export function monthShort(reference: string): string {
  const n = monthName(reference);
  return n.charAt(0).toUpperCase() + n.slice(1, 3);
}

/** "2026-12-07" → "07/12". */
export function ddmm(iso: string | null | undefined): string {
  if (!iso) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "2026-12-07" → "seg 07/12". */
export function weekdayDdmm(iso: string | null | undefined): string {
  if (!iso) return '';
  const wd = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return `${WEEKDAYS[wd]} ${ddmm(iso)}`;
}

/**
 * Nome legível a partir da descrição do banco:
 * "RD SAUDE ONLI PARC 01/02 SAO PAULO   BR" → "Rd Saude Onli"
 * "COBASISAO PAULOBRA" → "Cobasi" (o Itaú gruda cidade e país no fim)
 */
export const CITY_TAIL = /(SAO ?PAULO|UBERLANDI\w*|UBERLA|OSASCO|CURITIBA|RIO DE JANEIRO|BELO HORIZONTE|WIEN)\s*(BRA?|AUT)?$/i;

export function prettyName(description: string): string {
  let s = description
    .replace(/\bPARC(ELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b.*$/i, '')
    .split(/\s{2,}/)
    .reduce((acc, part) => (acc.replace(/[^A-Za-z]/g, '').length < 4 ? `${acc} ${part}`.trim() : acc), '')
    // parcela grudada, às vezes com a cidade cortada antes: "ONLINESAO01/06"
    .replace(/(SAO|SAO P)?\s*\d{2}\/\d{2}$/, '')
    .replace(CITY_TAIL, '')
    .replace(/\s*BRA$/, '')
    .trim();
  if (!s) s = description.trim();
  if (s === s.toUpperCase()) {
    s = s.toLowerCase().replace(/(^|[\s(/-])([a-zà-ú])/g, (_, a: string, b: string) => a + b.toUpperCase());
  }
  return s;
}
