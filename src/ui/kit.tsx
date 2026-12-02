/** Peças do visual de planilha usadas em várias telas. */
import type { ReactNode } from 'react';
import { VISIBLE_FROM } from '../../shared/config';
import { Icon } from './icons';

const TAGS: Record<string, { cls: string; short: string }> = {
  'Banco do Brasil': { cls: 't-bb', short: 'BB' },
  Inter: { cls: 't-inter', short: 'Inter' },
  Itaú: { cls: 't-itau', short: 'Itaú' },
  'Mercado Pago': { cls: 't-mp', short: 'MP' },
  Nubank: { cls: 't-nu', short: 'Nubank' },
};

/** Etiqueta colorida do cartão, como a coluna "Cartão" da planilha. */
export function CardTag({ name, compact }: { name: string; compact?: boolean }) {
  const t = TAGS[name] ?? { cls: 't-conta', short: name };
  return (
    <span className={`tag ${t.cls}`} style={compact ? { minWidth: 0 } : undefined} title={name}>
      {t.short}
    </span>
  );
}

const BK: Record<string, { cls: string; short: string; color: string }> = {
  'Banco do Brasil': { cls: 'k-bb', short: 'BB', color: '#F5D20F' },
  Inter: { cls: 'k-inter', short: 'Inter', color: '#F25500' },
  Itaú: { cls: 'k-itau', short: 'Itaú', color: '#141414' },
  'Mercado Pago': { cls: 'k-mp', short: 'MP', color: '#0369A1' },
  Nubank: { cls: 'k-nu', short: 'Nu', color: '#7E22CE' },
};

/** Quadradinho suave com a sigla do banco (visual novo). */
export function Bk({ name }: { name: string }) {
  const b = BK[name] ?? { cls: '', short: name.slice(0, 2) };
  return (
    <span className={`b-bk ${b.cls}`} title={name} aria-hidden="true">
      {b.short}
    </span>
  );
}

/** Cor forte do banco (pontinhos e barra empilhada). */
export const bankColor = (name: string) => BK[name]?.color ?? '#9AA1AD';
export const bankShort = (name: string) => TAGS[name]?.short ?? name;

/** Valor com R$ e sinal na frente: "− R$ 1.818,29". */
export function brlBig(cents: number): string {
  return `${cents < 0 ? '− ' : ''}R$ ${money(Math.abs(cents))}`;
}

export function Top({ title, sub, back, right }: { title: ReactNode; sub?: ReactNode; back?: ReactNode; right?: ReactNode }) {
  return (
    <header className="top">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
        {back}
        {sub && <p className="sub">{sub}</p>}
        <h1>{title}</h1>
      </div>
      {right && <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>{right}</div>}
    </header>
  );
}

export function Sec({ title, right }: { title: ReactNode; right?: ReactNode }) {
  return (
    <div className="sec">
      <h2>{title}</h2>
      {right}
    </div>
  );
}

/** Setas de mês anterior / próximo, para o cabeçalho. */
export function MonthArrows({ prevLabel, nextLabel, onPrev, onNext }: { prevLabel: string; nextLabel: string; onPrev: () => void; onNext: () => void }) {
  return (
    <>
      <button className="iconbtn" type="button" aria-label={prevLabel} onClick={onPrev}>
        <Icon name="left" />
      </button>
      <button className="iconbtn" type="button" aria-label={nextLabel} onClick={onNext}>
        <Icon name="right" />
      </button>
    </>
  );
}

export function Loading() {
  return <p className="loading">Carregando…</p>;
}

export function LoadError({ what }: { what: string }) {
  return (
    <p className="alert err" role="alert" style={{ marginTop: 16 }}>
      Não foi possível carregar {what}. Tente de novo.
    </p>
  );
}

/** "1.234,56" sem "R$", como na planilha. Negativo com "− ". */
export function money(cents: number): string {
  const neg = cents < 0;
  const c = Math.abs(Math.round(cents));
  const int = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '− ' : ''}${int},${String(c % 100).padStart(2, '0')}`;
}

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Abas de mês (em vez de setas). `from`..`to` = deslocamento a partir do mês atual.
 * Mostra o ano só quando muda ("jan 27").
 */
export function MonthTabs({
  value,
  base,
  onChange,
  label,
  from = -2,
  to = 3,
}: {
  value: string;
  base: string;
  onChange: (ref: string) => void;
  label: string;
  from?: number;
  to?: number;
}) {
  const [by, bm] = base.split('-').map(Number) as [number, number];
  // Nunca antes do primeiro mês visível; mantém a mesma quantidade de abas.
  const [vy, vm] = VISIBLE_FROM.split('-').map(Number) as [number, number];
  const startIdx = Math.max(by * 12 + (bm - 1) + from, vy * 12 + (vm - 1));
  const refs: string[] = [];
  for (let n = 0; n <= to - from; n++) {
    const idx = startIdx + n;
    refs.push(`${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`);
  }
  if (!refs.includes(value)) refs.push(value), refs.sort();
  return (
    <nav className="mtabs" aria-label={label}>
      {refs.map((r) => {
        const [y, m] = r.split('-').map(Number) as [number, number];
        return (
          <button key={r} type="button" className="mtab" aria-current={r === value} onClick={() => onChange(r)}>
            {MONTHS_SHORT[m - 1]}
            {y !== by && <span className="s">{String(y).slice(2)}</span>}
          </button>
        );
      })}
    </nav>
  );
}
