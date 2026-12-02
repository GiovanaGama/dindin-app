import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { InstallmentsResponse } from '../../shared/api-types';
import { monthShort } from '../../shared/display';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { Bk, LoadError, Loading, Top, brlBig, money } from '../ui/kit';
import { CardFilters } from './AllBills';

export function useInstallments() {
  return useQuery({ queryKey: ['installments'], queryFn: () => getJson<InstallmentsResponse>('/api/installments') });
}

export function Installments() {
  const q = useInstallments();
  const [showDone, setShowDone] = useState(false);
  const [card, setCard] = useState('');

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="os parcelamentos" />;

  const d = q.data;
  const max = Math.max(1, ...d.months.map((m) => m.mineCents));
  const list = d.groups.filter((g) => (showDone || g.remainingCount > 0) && (!card || g.cardId === card));
  const totalLeft = d.groups.filter((g) => g.holder !== 'additional').reduce((s, g) => s + g.remainingCents, 0);

  return (
    <>
      <Top
        sub="cartão de crédito"
        title="Parcelamentos"
        right={
          <Link className="iconbtn" to="/parcelamentos/novo" aria-label="Adicionar parcelamento">
            <Icon name="plus" />
          </Link>
        }
      />

      <main className="main">
        <div className="hl" role="group" aria-label="Falta pagar">
          <span className="l">Falta pagar em parcelas</span>
          <span className="v">{brlBig(totalLeft)}</span>
          <span className="chips2">
            <span>sua parte, com as previstas</span>
          </span>
        </div>

        <div className="b-ttl">
          <h2>Próximas faturas</h2>
          <span>sua parte</span>
        </div>
        <section className="b-card" aria-label="Parcelas por mês" style={{ gap: 2, padding: 10 }}>
          {d.months.map((m, i) => (
            <div key={m.reference} className="b-cat" style={{ cursor: 'default' }}>
              <span className="n">
                {monthShort(m.reference)}
                {m.ending ? <span style={{ fontWeight: 600, color: 'var(--tx2)' }}> · {m.ending} terminam</span> : null}
              </span>
              <span className="v">{money(m.mineCents)}</span>
              <span className="bar">
                <span style={{ width: `${(m.mineCents / max) * 100}%`, background: i === 0 ? 'var(--pri)' : '#C9B9F0' }} />
              </span>
            </div>
          ))}
        </section>

        <CardFilters cards={d.cards} current={card || null} onPick={(id) => setCard(id ?? '')} />

        <div className="b-ttl">
          <h2>
            {showDone ? 'Todos' : 'Em andamento'} · {list.length}
          </h2>
          <button type="button" onClick={() => setShowDone((v) => !v)}>
            {showDone ? 'só em andamento' : 'ver quitados'}
          </button>
        </div>
        <section className="b-rows" aria-label="Compras parceladas">
          {list.length === 0 && (
            <p className="help" style={{ padding: 16 }}>
              Nenhum parcelamento aqui.
            </p>
          )}
          {list.map((g) => {
            const current = g.total - g.remainingCount + (g.remainingCount ? 1 : 0);
            const projected = g.items.some((i) => i.projected);
            return (
              <Link key={g.key} className="b-r" to={`/parcelamentos/editar?key=${encodeURIComponent(g.key)}`}>
                <Bk name={g.cardName} />
                <span className="mid">
                  <span className="t">{g.name}</span>
                  <span className="s">
                    {g.total}x {money(g.amountCents)} · {g.remainingCount ? `parcela ${Math.min(current, g.total)} de ${g.total}` : 'quitado'}
                  </span>
                  {(g.plan || projected) && (
                    <span className="pls">
                      {g.plan && <span className="pill p-pri">{g.plan.kind === 'manual' ? 'sua' : 'corrigida'}</span>}
                      {projected && <span className="pill p-proj">prevista</span>}
                    </span>
                  )}
                </span>
                <span className={`v${g.holder === 'additional' ? ' mut' : ''}`}>
                  {g.remainingCount ? money(g.remainingCents) : '—'}
                  <span style={{ display: 'block', font: '600 11px Nunito, sans-serif', color: 'var(--tx2)' }}>falta</span>
                </span>
              </Link>
            );
          })}
        </section>
        <p className="help">Toque numa compra para corrigir a data, o número de parcelas ou o valor. "sua" = você cadastrou; "prevista" = o banco ainda não lançou.</p>
        <Link className="btn btn-o" to="/parcelamentos/novo">
          Adicionar parcelamento que o banco não mostra
        </Link>
      </main>
    </>
  );
}
