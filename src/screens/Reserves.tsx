import { Fragment } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { ReservesResponse } from '../../shared/api-types';
import { monthName } from '../../shared/display';
import { getJson, usePrefetchMonths } from '../api';
import { LoadError, Loading, MonthTabs, Top, brlBig, money } from '../ui/kit';

export function useReserves(ref?: string) {
  return useQuery({
    queryKey: ['reserves', ref ?? 'auto'],
    queryFn: () => getJson<ReservesResponse>(`/api/reserves${ref ? `?ref=${ref}` : ''}`),
    placeholderData: (prev) => prev,
  });
}

const LINK: Record<string, string> = { category: 'cat.', merchant: 'loja', manual: 'escolhidas' };

/** Saldos reservados do cartão, pelo mês da fatura. */
export function Reserves() {
  const [params, setParams] = useSearchParams();
  const ref = params.get('mes') ?? undefined;
  const q = useReserves(ref);
  usePrefetchMonths(q.data?.reference, (m) => ['reserves', m], (m) => `/api/reserves?ref=${m}`);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="as reservas" />;

  const d = q.data;
  const t = d.totals;
  const month = d.reference;
  const go = (m: string) => setParams({ mes: m }, { replace: true });
  const share = t.incomeCents ? Math.round((t.reservedCents / t.incomeCents) * 100) : null;

  return (
    <>
      <Top sub={`cartão · fatura de ${monthName(month)}`} title="Saldos reservados" />

      <main className="main">
        <MonthTabs label="Mês da fatura" value={month} base={new Date().toISOString().slice(0, 7)} from={-1} to={4} onChange={go} />

        <div className="hl lav" role="group" aria-label="Ainda reservado">
          <span className="l">Ainda reservado em {monthName(month)}</span>
          <span className="v">{brlBig(t.leftCents)}</span>
          <span className="chips2">
            <span>reservado {money(t.reservedCents)}</span>
            <span>usado {money(t.spentCents)}</span>
            {share != null && <span>{share}% da renda fixa</span>}
          </span>
        </div>

        {d.items.length === 0 ? (
          <p className="note">Separe dinheiro do cartão para gastos certos: areia dos gatos (loja Cobasi), remédio (você escolhe as compras), mercado (categoria Mercado).</p>
        ) : (
          (['fixed', 'flexible'] as const).map((type) => {
            const list = d.items.filter((r) => r.type === type);
            if (!list.length) return null;
            return (
              <Fragment key={type}>
                <div className="b-ttl">
                  <h2>{type === 'fixed' ? 'Fixas' : 'Flexíveis'}</h2>
                  <span>{type === 'fixed' ? 'não dá para cortar' : `dá para cortar · ${money(t.flexibleCents)}`}</span>
                </div>
                <section className="b-rows" aria-label={type === 'fixed' ? 'Reservas fixas' : 'Reservas flexíveis'}>
                  {list.map((r) => {
                    const pct = r.amountCents > 0 ? Math.min(100, (r.spentCents / r.amountCents) * 100) : 0;
                    return (
                      <Link key={r.id} className="b-r" to={`/reservas/${r.id}?mes=${month}`} style={{ alignItems: 'start' }}>
                        <span className="b-bk">{r.name.slice(0, 2)}</span>
                        <span className="mid" style={{ gap: 4 }}>
                          <span className="t">{r.name}</span>
                          <span className="s">
                            {LINK[r.linkKind]} {r.linkKind === 'manual' ? '' : r.linkLabel.replace(/^(Categoria|Loja) /, '')} · usou {money(r.spentCents)} de {money(r.amountCents)}
                          </span>
                          <span className="b-stack" style={{ height: 8, marginTop: 2 }} aria-hidden="true">
                            <span style={{ width: `${pct}%`, background: r.leftCents < 0 ? 'var(--out)' : 'var(--pri)' }} />
                          </span>
                        </span>
                        <span className={`v ${r.leftCents < 0 ? 'neg' : 'pos'}`}>
                          {money(r.leftCents)}
                          <span style={{ display: 'block', font: '600 11px Nunito, sans-serif', color: 'var(--tx2)' }}>resta</span>
                        </span>
                      </Link>
                    );
                  })}
                </section>
              </Fragment>
            );
          })
        )}

        <p className="help">Cada compra desconta de uma reserva só: a escolhida na compra; senão a da loja; senão a da categoria. O que resta sai do "livre para gastar".</p>
        <Link className="btn btn-o" to={`/reservas/nova?mes=${month}`}>
          Adicionar reserva
        </Link>
      </main>
    </>
  );
}
