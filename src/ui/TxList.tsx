import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { TxItem } from '../../shared/api-types';
import { ddmm } from '../../shared/display';
import { Bk, money } from './kit';

type Row = TxItem & { origin?: string; billReference?: string | null };
type Props = {
  list: Row[];
  empty?: string;
  /** Mostra o quadradinho do banco (lista com vários cartões). */
  card?: boolean;
  /** Nome do banco quando a lista é de um cartão só. */
  bank?: string;
  extra?: (t: Row) => ReactNode;
  amount?: (t: Row) => number;
  /** Agrupa por dia, como na proposta. */
  byDay?: boolean;
  /** Acrescentado ao link da compra (ex.: "?revisar=1"). */
  linkQuery?: string;
};

const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${WD[d.getUTCDay()]}, ${iso.slice(8, 10)} ${MO[d.getUTCMonth()]}`;
}

function Line({ t, props }: { t: Row; props: Props }) {
  const name = t.kind === 'refund' && t.amountCents < 0 ? `Estorno · ${t.name}` : t.name;
  const bank = t.origin || props.bank;
  const ex = props.extra?.(t);
  const hasTags = !!(t.installment || t.sharedPct != null || t.needsReview || t.pending || ex);
  const body = (
    <>
      {bank ? <Bk name={bank} /> : <span className="b-bk">{t.projected ? '—' : ddmm(t.date)}</span>}
      <span className="mid">
        <span className="t">{name}</span>
        <span className="s">
          {!props.byDay && !t.projected ? `${ddmm(t.date)} · ` : ''}
          {t.category ?? 'sem categoria'}
        </span>
        {hasTags && (
          <span className="pls">
            {ex}
            {t.installment && <span className={`pill${t.projected ? ' p-proj' : ''}`}>{t.projected ? `prevista ${t.installment.replace(' de ', '/')}` : t.installment.replace(' de ', '/')}</span>}
            {t.sharedPct != null && <span className="pill p-lav">casal {t.sharedPct}%</span>}
            {t.needsReview && <span className="pill p-warn">revisar</span>}
            {t.pending && <span className="pill p-proj">pendente</span>}
          </span>
        )}
      </span>
      <span className={`v${t.amountCents < 0 ? ' pos' : ''}${t.projected ? ' mut' : ''}`}>{money(props.amount ? props.amount(t) : t.amountCents)}</span>
    </>
  );
  return t.projected ? (
    <div className="b-r" style={{ cursor: 'default' }}>
      {body}
    </div>
  ) : (
    <Link className="b-r" to={`/transacoes/${t.id}${props.linkQuery ?? ''}`}>
      {body}
    </Link>
  );
}

/** Lista de compras em linhas (banco · nome · categoria · valor), no visual novo. */
export function TxList(props: Props) {
  const { list, empty, byDay } = props;
  if (!list.length) return <p className="help">{empty ?? 'Nada por aqui.'}</p>;
  if (!byDay) {
    return (
      <section className="b-rows">
        {list.map((t) => (
          <Line key={t.id} t={t} props={props} />
        ))}
      </section>
    );
  }
  const groups: { label: string; items: Row[] }[] = [];
  for (const t of list) {
    const label = t.projected ? 'previstas' : dayLabel(t.date);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(t);
    else groups.push({ label, items: [t] });
  }
  return (
    <>
      {groups.map((g) => (
        <div key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p className="b-dayh">{g.label}</p>
          <section className="b-rows">
            {g.items.map((t) => (
              <Line key={t.id} t={t} props={props} />
            ))}
          </section>
        </div>
      ))}
    </>
  );
}
