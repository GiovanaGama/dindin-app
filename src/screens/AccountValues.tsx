import { Link, useSearchParams } from 'react-router';
import type { MonthlyValue } from '../../shared/api-types';
import { monthName } from '../../shared/display';
import { usePrefetchMonths } from '../api';
import { Icon } from '../ui/icons';
import { LoadError, Loading, MonthTabs, Top, brlBig, money } from '../ui/kit';
import { Checklist, useAccount } from './Account';

/** De onde veio o valor do mês: preenchido, repetindo um mês anterior ou o do cadastro. */
function sourceLabel(v: MonthlyValue): string {
  if (v.source === 'month') return 'deste mês';
  if (v.source === 'previous' && v.fromMonth) return `repete ${monthName(v.fromMonth).slice(0, 3)}`;
  return 'do cadastro';
}

const METHOD: Record<string, string> = { boleto: 'boleto', pix: 'Pix', debito_automatico: 'débito' };
const dd = (n: number) => String(n).padStart(2, '0');

/** Renda: sobra para o cartão, entradas (renda fixa + Parceiro), contas fixas e o checklist do mês. */
export function AccountValues() {
  const [params, setParams] = useSearchParams();
  const month = params.get('mes') ?? undefined;
  const setMonth = (mm: string) => setParams({ mes: mm }, { replace: true });
  const q = useAccount(month);
  usePrefetchMonths(q.data?.month, (m) => ['account', m], (m) => `/api/account?month=${m}`);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="a renda" />;

  const d = q.data;
  const t = d.totals;
  const m = d.month;
  const done = d.checklist.filter((i) => i.paidAt).length;

  return (
    <>
      <Top sub={`entradas e contas de ${monthName(m)}`} title="Renda" />

      <main className="main">
        <MonthTabs label="Mês" value={m} base={d.today.slice(0, 7)} from={-1} to={3} onChange={setMonth} />
        <div className="hl green" role="group" aria-label="Sobra para o cartão">
          <span className="l">Sobra para o cartão</span>
          <span className="v">{brlBig(t.availableCents)}</span>
          <span className="chips2">
            <span>entra {money(t.entradasCents)}</span>
            <span>contas fixas {money(t.fixedCents)}</span>
          </span>
        </div>

        <div className="b-ttl">
          <h2>Entradas</h2>
          <Link to={`/conta/renda/nova?mes=${m}`}>+ adicionar</Link>
        </div>
        <section className="b-rows" aria-label={`Entradas de ${monthName(m)}`}>
          {d.incomes.length === 0 && (
            <Link className="b-r" to={`/conta/renda/nova?mes=${m}`}>
              <span className="b-bk">
                <Icon name="plus" />
              </span>
              <span className="mid">
                <span className="t">Cadastrar a renda fixa</span>
                <span className="s">salário e o que entra todo mês</span>
              </span>
              <span className="v" />
            </Link>
          )}
          {d.incomes.map((i) => (
            <Link key={i.id} className="b-r" to={`/conta/renda/${i.id}?mes=${m}`}>
              <span className="b-bk">{dd(i.day)}</span>
              <span className="mid">
                <span className="t">{i.name}</span>
                <span className="s">
                  dia {dd(i.day)} · {sourceLabel(i)}
                </span>
              </span>
              <span className="v pos">{money(i.amountCents)}</span>
            </Link>
          ))}
          <Link className="b-r" to={`/conta/parceiro?mes=${m}`}>
            <span className="b-bk k-lav">
              <Icon name="heart" />
            </span>
            <span className="mid">
              <span className="t">Parceiro</span>
              <span className="s">
                casal {money(d.partner.shareCents)}
                {d.partner.extrasCents ? ` + extras ${money(d.partner.extrasCents)}` : ''}
              </span>
            </span>
            <span className="v pos">{money(t.partnerCents)}</span>
          </Link>
        </section>

        <div className="b-ttl">
          <h2>Contas fixas</h2>
          <Link to={`/conta/fixa/nova?mes=${m}`}>+ adicionar</Link>
        </div>
        <section className="b-rows" aria-label={`Contas fixas de ${monthName(m)}`}>
          {d.fixedBills.length === 0 && (
            <Link className="b-r" to={`/conta/fixa/nova?mes=${m}`}>
              <span className="b-bk">
                <Icon name="plus" />
              </span>
              <span className="mid">
                <span className="t">Cadastrar uma conta fixa</span>
                <span className="s">financiamento, condomínio, luz…</span>
              </span>
              <span className="v" />
            </Link>
          )}
          {d.fixedBills.map((f) => (
            <Link key={f.id} className="b-r" to={`/conta/fixa/${f.id}?mes=${m}`}>
              <span className="b-bk">{dd(f.dueDay)}</span>
              <span className="mid">
                <span className="t">{f.name}</span>
                <span className="s">
                  {METHOD[f.method]} · dia {dd(f.dueDay)}
                  {f.estimated ? ' · estimada' : ''}
                </span>
              </span>
              <span className="v">{money(f.amountCents)}</span>
            </Link>
          ))}
        </section>
        <p className="help">Toque num item para mudar o valor só deste mês. Mês sem valor repete o último.</p>

        <div className="b-ttl">
          <h2>Checklist de {monthName(m)}</h2>
          <span>
            {done} de {d.checklist.length} pagos
          </span>
        </div>
        <Checklist data={d} queryMonth={month} />

        <Link className="btn btn-o" to="/caixinhas">
          Dividir a renda em caixinhas
        </Link>
      </main>
    </>
  );
}
