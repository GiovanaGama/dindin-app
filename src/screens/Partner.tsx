import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { PartnerResponse } from '../../shared/api-types';
import { VISIBLE_FROM, clampMonth } from '../../shared/config';
import { monthName } from '../../shared/display';
import { getJson, usePrefetchMonths } from '../api';
import { ManualList } from '../ui/ManualList';
import { Bk, LoadError, Loading, MonthTabs, Top, brlBig, money } from '../ui/kit';

/** Parceiro: a parte dele nas compras do casal das faturas que vencem no mês + extras lançados. */
export function Partner() {
  const [params, setParams] = useSearchParams();
  const today = new Date().toISOString().slice(0, 7);
  const month = clampMonth(params.get('mes') ?? (today < VISIBLE_FROM ? VISIBLE_FROM : today));
  const q = useQuery({
    queryKey: ['partner', month],
    queryFn: () => getJson<PartnerResponse>(`/api/partner?month=${month}`),
    placeholderData: (prev) => prev,
  });

  usePrefetchMonths(month, (m) => ['partner', m], (m) => `/api/partner?month=${m}`);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="a parte do parceiro" />;
  const d = q.data;

  return (
    <>
      <Top
        back={
          <Link className="back" to={`/renda?mes=${month}`}>
            ‹ Renda
          </Link>
        }
        sub="faturas que vencem no mês"
        title="Parceiro"
      />
      <main className="main">
        <MonthTabs label="Mês do vencimento" value={month} base={today} from={-1} to={4} onChange={(m) => setParams({ mes: m }, { replace: true })} />

        <div className="hl lav" role="group" aria-label="Parceiro no mês">
          <span className="l">Parceiro em {monthName(month)}</span>
          <span className="v">{brlBig(d.totalCents)}</span>
          <span className="chips2">
            <span>parte dele {money(d.shareCents)}</span>
            <span>extras {money(d.extrasCents)}</span>
          </span>
        </div>

        <div className="b-ttl">
          <h2>Compras do casal</h2>
          <span>{d.items.length}</span>
        </div>
        <section className="b-rows" aria-label={`Compras do casal em ${monthName(month)}`}>
          {d.items.length === 0 && (
            <p className="help" style={{ padding: 16 }}>
              Nenhuma compra do casal nas faturas deste mês. Marque na compra: De quem é → Casal.
            </p>
          )}
          {d.items.map((i) => (
            <Link key={i.id} className="b-r" to={`/transacoes/${i.id}`}>
              <Bk name={i.card} />
              <span className="mid">
                <span className="t">{i.name}</span>
                <span className="s">
                  inteira {money(i.amountCents)} · {i.sharedPct}% dele
                </span>
                {(i.installment || i.projected) && (
                  <span className="pls">
                    {i.installment && <span className={`pill${i.projected ? ' p-proj' : ''}`}>{i.projected ? `prevista ${i.installment.replace(' de ', '/')}` : i.installment.replace(' de ', '/')}</span>}
                  </span>
                )}
              </span>
              <span className="v" style={{ color: 'var(--lav)' }}>
                {money(i.shareCents)}
              </span>
            </Link>
          ))}
        </section>

        <div className="b-ttl">
          <h2>Extras</h2>
          <span>{money(d.extrasCents)}</span>
        </div>
        <ManualList month={month} kind="partner" items={d.extras} label={`Extras do parceiro em ${monthName(month)}`} placeholder="Ex.: Uber, mercado" totalLabel="Extras" />
        <p className="help">Parcelada: entra só a parcela da fatura do mês, na % marcada. A fatura continua com o valor inteiro; gráfico e reservas contam só a sua parte.</p>
      </main>
    </>
  );
}
