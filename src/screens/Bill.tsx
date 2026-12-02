import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseBRL } from '../../shared/money';
import type { BillResponse } from '../../shared/api-types';
import { daysBetween } from '../../shared/dates';
import { ddmm, monthShort, weekdayDdmm } from '../../shared/display';
import { getJson, usePrefetchMonths } from '../api';
import { AllBills, CardFilters } from './AllBills';
import { Icon } from '../ui/icons';
import { LoadError, Loading, Top, brlBig, money } from '../ui/kit';
import { TxList } from '../ui/TxList';


/** Valor certo da sua fatura fechada, quando o banco não detalhou tudo (ex.: Itaú). */
function FixTotal({ cardId, reference, current }: { cardId: string; reference: string; current: number | null }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(current != null ? money(current) : '');
  const save = useMutation({
    mutationFn: (mineCents: number | null) =>
      getJson(`/api/cards/${cardId}/bill/${reference}/mine`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mineCents }),
      }),
    onSuccess: () => Promise.all(['bill', 'home', 'account'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const c = parseBRL(value);
        if (c != null && c > 0) save.mutate(c);
      }}
    >
      <div className="row">
        <label className="lbl" htmlFor="fix">
          Valor certo da sua fatura
        </label>
        <div style={{ display: 'flex', gap: 6 }}>
          <input id="fix" className="inp" inputMode="decimal" placeholder="0,00" value={value} style={{ textAlign: 'right' }} onChange={(e) => setValue(e.target.value)} />
          <button className="btn btn-s" type="submit" disabled={save.isPending} style={{ margin: 0, minHeight: 36, padding: '0 12px' }}>
            Salvar
          </button>
        </div>
      </div>
      {current != null && (
        <div className="row full">
          <button className="back" type="button" onClick={() => { setValue(''); save.mutate(null); }}>
            Voltar ao valor calculado
          </button>
        </div>
      )}
    </form>
  );
}

/** Cartão: sem id na URL mostra todos os cartões juntos; com id, a fatura daquele cartão. */
export function Bill() {
  const { id } = useParams();
  return id ? <CardBill cardId={id} /> : <AllBills />;
}

function CardBill({ cardId }: { cardId: string }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const ref = params.get('ref') ?? undefined;

  const q = useQuery({
    queryKey: ['bill', cardId, ref ?? 'auto'],
    queryFn: () => getJson<BillResponse>(`/api/cards/${cardId}/bill${ref ? `?ref=${ref}` : ''}`),
    enabled: !!cardId,
    placeholderData: (prev) => prev,
  });

  usePrefetchMonths(q.data?.bill.reference, (m) => ['bill', cardId, m], (m) => `/api/cards/${cardId}/bill?ref=${m}`);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="esta fatura" />;

  const d = q.data;
  const b = d.bill;
  const go = (card: string, r?: string) => navigate(`/cartao/${card}${r ? `?ref=${r}` : ''}`, { replace: true });
  const toClose = b.closeDate ? daysBetween(d.today, b.closeDate) : null;
  // Com a sua parte informada, o "não detalhado" é a sua parte − as suas compras listadas.
  const listed = d.transactions.reduce((s, t) => s + t.amountCents, 0);
  const gap = b.status === 'open' ? 0 : b.totalCents - listed;

  const statusTxt = b.status === 'open' ? 'aberta' : b.status === 'closed' ? 'fechada' : 'vencida';

  return (
    <>
      <Top
        sub={`vence ${weekdayDdmm(b.adjustedDueDate)} · ${statusTxt}`}
        title={d.card.name}
        right={
          <Link className="iconbtn" to="/parcelamentos" aria-label="Parcelamentos">
            <Icon name="layers" />
          </Link>
        }
      />

      <main className="main">
        <CardFilters cards={d.cards} current={d.card.id} onPick={(id) => (id ? go(id, b.reference) : navigate(`/cartao?ref=${b.reference}`))} />

        <nav className="mtabs" aria-label={`Faturas do ${d.card.name} por mês`}>
          {d.timeline.map((t) => (
            <button key={t.reference} type="button" className="mtab" aria-current={t.reference === b.reference} onClick={() => go(d.card.id, t.reference)} style={{ minWidth: 72 }}>
              {monthShort(t.reference)}
              <span className="s">{Math.round(t.mineCents / 100).toLocaleString('pt-BR')}</span>
            </button>
          ))}
        </nav>

        <section className="hl" aria-label="Sua fatura">
          <span className="l">{b.status === 'open' ? 'Sua fatura até agora' : 'Sua fatura'}</span>
          <span className="v">{brlBig(b.totalCents)}</span>
          <span className="chips2">
            <span>{b.status === 'open' ? `fecha ${ddmm(b.closeDate)} · faltam ${toClose}d` : `fechou ${ddmm(b.closeDate)}`}</span>
            <span>
              vence {weekdayDdmm(b.adjustedDueDate)}
              {b.adjustedReason ? ` (era ${b.adjustedReason})` : ''}
            </span>
            {d.card.availableCents != null && b.status === 'open' && <span>limite livre {money(d.card.availableCents)}</span>}
          </span>
        </section>

        <section className="b-rows" aria-label="Resumo da fatura">
          <div className="b-r" style={{ cursor: 'default' }}>
            <span className="b-bk">{d.transactions.length}</span>
            <span className="mid">
              <span className="t">Compras detalhadas</span>
              <span className="s">o que o banco listou</span>
            </span>
            <span className="v">{money(listed)}</span>
          </div>
          {gap !== 0 && (
            <div className="b-r" style={{ cursor: 'default' }}>
              <span className="b-bk k-lav">?</span>
              <span className="mid">
                <span className="t">{gap < 0 ? 'Créditos não detalhados' : 'Não detalhado pelo banco'}</span>
                <span className="s">já entra no total</span>
              </span>
              <span className={`v${gap < 0 ? ' pos' : ' mut'}`}>{money(gap)}</span>
            </div>
          )}
        </section>

        {gap !== 0 && (
          <p className="note warn">
            {gap < 0
              ? `O banco cobrou ${money(-gap)} a menos que as compras detalhadas: estorno ou crédito que não veio na lista.`
              : `O banco cobra ${money(gap)} a mais que as compras detalhadas: parcelas de compras antigas que ele não detalhou.`}{' '}
            O total já usa o valor do banco. Se não bater com o app do banco, corrija abaixo.
          </p>
        )}
        {b.hasAdditional && b.status !== 'open' && (gap !== 0 || b.mineOverrideCents != null) && (
          <FixTotal cardId={d.card.id} reference={b.reference} current={b.mineOverrideCents} />
        )}

        <div className="b-ttl">
          <h2>Compras</h2>
          <span>{d.transactions.length}</span>
        </div>
        <TxList list={d.transactions} bank={d.card.name} byDay empty="Nenhuma compra nesta fatura ainda." />

        {(d.notBilled.length > 0 || d.payments.length > 0) && (
          <>
            <div className="b-ttl">
              <h2>Fora da sua parte</h2>
            </div>
            {d.notBilled.length > 0 && (
              <details className="list">
                <summary className="li" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                  <span className="t">Não contam · {d.notBilled.length}</span>
                  <span className="v mut">{money(d.notBilled.reduce((s, t) => s + t.amountCents, 0))} ›</span>
                </summary>
                <TxList list={d.notBilled} bank={d.card.name} />
              </details>
            )}
            {d.payments.length > 0 && (
              <section className="b-rows" aria-label="Pagamentos">
                {d.payments.map((t) => (
                  <div key={t.id} className="b-r" style={{ cursor: 'default' }}>
                    <span className="b-bk k-lav">
                      <Icon name="check" />
                    </span>
                    <span className="mid">
                      <span className="t">Pagamento</span>
                      <span className="s">{ddmm(t.date)}</span>
                    </span>
                    <span className="v mut">{money(-t.amountCents)}</span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
        <p className="help">Pagamento de fatura não é gasto. Estorno abate em verde. "Prevista" = parcela que o banco ainda não lançou.</p>
      </main>
    </>
  );
}
