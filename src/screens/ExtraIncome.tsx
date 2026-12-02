import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { ExtraIncomeResponse } from '../../shared/api-types';
import { ddmm, monthName } from '../../shared/display';
import { EXTRA_SOURCES, SOURCE_LABEL, entriesOfMonth, monthlyTotals, monthsEndingAt } from '../../shared/extra-income';
import { addMonths } from '../../shared/billing-cycle';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { LoadError, Loading, Top, brlBig, money } from '../ui/kit';

const MONTHS_SHOWN = 6;

export const useExtraIncome = () => useQuery({ queryKey: ['extra-income'], queryFn: () => getJson<ExtraIncomeResponse>('/api/extra-income') });

/** "1983,70" → "1.984": rótulo curto em cima da coluna. */
const shortReais = (cents: number) => String(Math.round(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * Renda extra (Mais → Renda extra): publis, UGC e afiliados, só para controle.
 * Nada daqui entra na renda, no saldo, nas caixinhas ou em qualquer outro total do app.
 */
export function ExtraIncome() {
  const [params, setParams] = useSearchParams();
  const q = useExtraIncome();

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="a renda extra" />;

  const current = q.data.today.slice(0, 7);
  // Os últimos meses até hoje, mais os meses à frente que já têm algo previsto.
  const latest = q.data.items.reduce((a, e) => (e.date.slice(0, 7) > a ? e.date.slice(0, 7) : a), current);
  const months = monthsEndingAt(current, MONTHS_SHOWN);
  while (months[months.length - 1]! < latest) months.push(addMonths(months[months.length - 1]!, 1));
  const asked = params.get('mes');
  const sel = asked && /^\d{4}-\d{2}$/.test(asked) && asked <= latest ? asked : current;
  // Um mês mais antigo escolhido (vindo de uma edição) entra também.
  if (!months.includes(sel)) months.unshift(sel);
  const totals = monthlyTotals(q.data.items, months);
  const max = Math.max(...totals.map((t) => t.totalCents + t.expectedCents), 0);
  const px = (cents: number) => (max ? Math.round((cents / max) * 92) : 0);
  const selTotal = totals.find((t) => t.month === sel)!;
  const rows = entriesOfMonth(q.data.items, sel);
  const pick = (m: string) => setParams({ mes: m }, { replace: true });
  const novo = `/renda-extra/nova?mes=${sel}`;

  return (
    <>
      <Top
        back={
          <Link className="back" to="/mais">
            <Icon name="left" size="s" />
            Mais
          </Link>
        }
        sub="publis, UGC, afiliados e monetização"
        title="Renda extra"
        right={
          <Link className="iconbtn" to={novo} aria-label="Nova entrada">
            <Icon name="plus" size="l" />
          </Link>
        }
      />

      <main className="main">
        <section className="b-card xi-chart" aria-label="Recebido por mês">
          <div className="xi-chart-hd">
            <span className="lbl">Recebido por mês</span>
            <span className="xi-legend" aria-hidden="true">
              <span>
                <i className="r" />
                recebido
              </span>
              <span>
                <i className="p" />
                previsto
              </span>
            </span>
          </div>
          <div className="xi-bars">
            {totals.map((t) => (
              <button
                key={t.month}
                type="button"
                className="xi-col"
                aria-pressed={t.month === sel}
                aria-label={`${monthName(t.month, true)}: recebido ${brlBig(t.totalCents)}${t.expectedCents ? `, previsto ${brlBig(t.expectedCents)}` : ''}`}
                onClick={() => pick(t.month)}
              >
                <span className="v">{shortReais(t.totalCents + t.expectedCents)}</span>
                <span className="stack">
                  {t.expectedCents > 0 && <span className="bar exp" style={{ height: Math.max(8, px(t.expectedCents)) }} />}
                  {(t.totalCents > 0 || t.expectedCents === 0) && <span className="bar" style={{ height: Math.max(6, px(t.totalCents)) }} />}
                </span>
                <span className="n">{monthName(t.month).slice(0, 3)}</span>
              </button>
            ))}
          </div>
        </section>

        <nav className="mtabs xi-tabs" aria-label="Mês">
          {months.map((m) => (
            <button key={m} type="button" className="mtab" aria-current={m === sel} onClick={() => pick(m)}>
              {monthName(m).slice(0, 3)}
              {m.slice(0, 4) !== current.slice(0, 4) && <span className="s">{m.slice(2, 4)}</span>}
            </button>
          ))}
        </nav>

        <div className="hl" role="group" aria-label={`Total recebido em ${monthName(sel)}`}>
          <span className="l">Total recebido em {monthName(sel)}</span>
          <span className="v">{brlBig(selTotal.totalCents)}</span>
          {selTotal.count > 0 && (
            <span className="chips2">
              {EXTRA_SOURCES.filter((s) => selTotal.bySource[s]).map((s) => (
                <span key={s}>
                  {SOURCE_LABEL[s].toLowerCase()} {money(selTotal.bySource[s])}
                </span>
              ))}
            </span>
          )}
          {selTotal.expectedCount > 0 && (
            <span className="xi-exp">
              <span>Previsto para cair até {ddmm(selTotal.expectedUntil)}</span>
              <b>+ {money(selTotal.expectedCents)}</b>
            </span>
          )}
        </div>

        <div className="b-ttl">
          <h2>Entradas de {monthName(sel)}</h2>
          <span>
            {rows.length} {rows.length === 1 ? 'entrada' : 'entradas'}
            {selTotal.expectedCount > 0 && ` · ${selTotal.expectedCount} ${selTotal.expectedCount === 1 ? 'prevista' : 'previstas'}`}
          </span>
        </div>
        <section className="b-rows xi-list" aria-label={`Entradas de ${monthName(sel)}`}>
          {rows.length === 0 ? (
            <Link className="b-r" to={novo}>
              <span className="b-bk">
                <Icon name="plus" />
              </span>
              <span className="mid">
                <span className="t">Nenhuma entrada em {monthName(sel)}</span>
                <span className="s">toque para cadastrar</span>
              </span>
              <span className="v" />
            </Link>
          ) : (
            <>
              <div className="xi-row xi-head" aria-hidden="true">
                <span>Item</span>
                <span>Data</span>
                <span className="num">Valor</span>
              </div>
              {rows.map((r) => (
                <Link key={r.id} className={`xi-row${r.expected ? ' exp' : ''}`} to={`/renda-extra/${r.id}?mes=${sel}`}>
                  <span className="t">
                    <span>
                      {r.name}
                      <span className="c"> • {SOURCE_LABEL[r.source]}</span>
                    </span>
                    {r.expected && <span className="pill p-proj xi-pill">previsto</span>}
                  </span>
                  <span className="d">{ddmm(r.date)}</span>
                  <span className={`num${r.expected ? '' : ' pos'}`}>
                    {r.expected && <span className="sr">previsto: </span>}
                    {money(r.amountCents)}
                  </span>
                </Link>
              ))}
            </>
          )}
        </section>
        <p className="help">Fica só aqui: não entra na renda, no saldo, nas caixinhas nem em nenhum outro total do app. Toque numa entrada para editar, apagar ou marcar que o previsto caiu.</p>
      </main>
    </>
  );
}
