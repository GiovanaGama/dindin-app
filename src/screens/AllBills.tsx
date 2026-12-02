import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AllBillsResponse, TxListResponse } from '../../shared/api-types';
import { monthName, monthShort } from '../../shared/display';
import { getJson, usePrefetchMonths } from '../api';
import { Icon } from '../ui/icons';
import { LoadError, Loading, MonthTabs, Top, bankColor, bankShort, brlBig, money } from '../ui/kit';
import { TxList } from '../ui/TxList';

/** Filtro de cartões com pontinho da cor do banco (Todos + um por cartão). */
export function CardFilters({ cards, current, onPick }: { cards: { id: string; name: string }[]; current: string | null; onPick: (id: string | null) => void }) {
  return (
    <div className="b-filters" role="group" aria-label="Cartão">
      <button className="b-fc" type="button" aria-pressed={current == null} onClick={() => onPick(null)}>
        Todos
      </button>
      {cards.map((c) => (
        <button key={c.id} className="b-fc" type="button" aria-pressed={current === c.id} onClick={() => onPick(c.id)}>
          <i className="b-dot" style={{ background: bankColor(c.name), marginRight: 0 }} />
          {bankShort(c.name)}
        </button>
      ))}
    </div>
  );
}

/** Cartão → Todos: todas as compras das faturas que vencem no mês, com filtro por cartão e busca. */
export function AllBills() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const ref = params.get('ref') ?? undefined;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const all = useQuery({
    queryKey: ['bill', 'all', ref ?? 'auto'],
    queryFn: () => getJson<AllBillsResponse>(`/api/cards/all${ref ? `?ref=${ref}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const search = useQuery({
    queryKey: ['transactions', 'search', q],
    queryFn: () => getJson<TxListResponse>(`/api/transactions?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
  });

  usePrefetchMonths(all.data?.reference, (m) => ['bill', 'all', m], (m) => `/api/cards/all?ref=${m}`);

  if (all.isPending) return <Loading />;
  if (all.isError || !all.data) return <LoadError what="as faturas" />;
  const d = all.data;
  const month = d.reference;
  const searching = q.length >= 2;
  const total = Math.max(1, d.bills.reduce((s, b) => s + Math.max(0, b.totalCents), 0));

  return (
    <>
      <Top
        sub={`faturas que vencem em ${monthName(month)}`}
        title="Cartão"
        right={
          <Link className="iconbtn" to="/parcelamentos" aria-label="Parcelamentos">
            <Icon name="layers" />
          </Link>
        }
      />
      <main className="main">
        <CardFilters cards={d.cards} current={null} onPick={(id) => id && navigate(`/cartao/${id}?ref=${month}`)} />
        <MonthTabs label="Mês do vencimento" value={month} base={d.today.slice(0, 7)} from={-1} to={4} onChange={(m) => setParams({ ref: m }, { replace: true })} />

        <label className="b-search">
          <span className="sr">Buscar</span>
          <Icon name="search" />
          <input type="search" inputMode="search" placeholder="Buscar loja, nome ou categoria" value={text} onChange={(e) => setText(e.target.value)} />
          {d.reviewCount > 0 && (
            <Link className="pill p-warn" to="/transacoes?revisar=1" style={{ height: 30, padding: '0 12px', flexShrink: 0 }}>
              {d.reviewCount} para revisar
            </Link>
          )}
        </label>

        {searching ? (
          <>
            <div className="b-ttl">
              <h2>Busca em todos os meses</h2>
              <span>{search.data?.items.length ?? '…'}</span>
            </div>
            {search.isPending ? (
              <p className="help">Buscando…</p>
            ) : (
              <TxList
                list={search.data?.items ?? []}
                card
                empty="Nada encontrado."
                extra={(t) => (t.billReference && t.billReference !== month ? <span className="pill p-warn">fatura de {monthShort(t.billReference)}</span> : null)}
              />
            )}
          </>
        ) : (
          <>
            <section className="b-card" aria-label={`Total de ${monthName(month)}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ font: '700 13px Nunito, sans-serif', color: 'var(--tx2)' }}>Total de {monthName(month)}</span>
                <span className="b-big">{brlBig(d.totalCents)}</span>
              </div>
              <div className="b-stack" role="img" aria-label={d.bills.map((b) => `${b.name} ${money(b.totalCents)}`).join(', ')}>
                {d.bills.map((b) => (
                  <span key={b.cardId} style={{ width: `${(Math.max(0, b.totalCents) / total) * 100}%`, background: bankColor(b.name) }} />
                ))}
              </div>
              <div className="b-legend">
                {d.bills.map((b) => (
                  <Link key={b.cardId} to={`/cartao/${b.cardId}?ref=${month}`} style={{ color: 'inherit' }}>
                    <i style={{ background: bankColor(b.name) }} />
                    {bankShort(b.name)} {money(b.totalCents)}
                  </Link>
                ))}
              </div>
            </section>

            <div className="b-ttl">
              <h2>Compras</h2>
              <span>{d.transactions.length}</span>
            </div>
            <TxList list={d.transactions} card byDay empty="Nenhuma compra nas faturas deste mês ainda." />
            <p className="help">A busca procura em todos os meses; compra de outra fatura aparece marcada. Toque num banco para ver a fatura dele.</p>
          </>
        )}
      </main>
    </>
  );
}
