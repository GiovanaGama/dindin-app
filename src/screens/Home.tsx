import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { HomeResponse, MonthBill, TxListResponse } from '../../shared/api-types';
import { closingRound } from '../../shared/closing-round';
import { ddmm, monthName, weekdayDdmm } from '../../shared/display';
import { getJson, updatedAgo, usePrefetchMonths } from '../api';
import { Icon } from '../ui/icons';
import { Bk, LoadError, Loading, MonthTabs, Top, brlBig, money } from '../ui/kit';
import { TxList } from '../ui/TxList';


function shortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${ddmm(iso)}`;
}

function billNote(b: MonthBill): string {
  const st = b.status === 'open' ? 'aberta' : b.status === 'closed' ? 'fechada' : 'venceu';
  const extra = b.mineOverrideCents != null ? ' · sua parte' : b.additionalCents ? ' · sem o adicional' : '';
  return `${st} · ${weekdayDdmm(b.adjustedDueDate)}${extra}`;
}

export function Home() {
  const [ref, setRef] = useState<string | undefined>();
  const [cat, setCat] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['home', ref ?? 'auto'],
    queryFn: () => getJson<HomeResponse>(`/api/home${ref ? `?ref=${ref}` : ''}`),
    placeholderData: (prev) => prev,
  });

  const month = q.data?.month.reference;
  usePrefetchMonths(month, (m) => ['home', m], (m) => `/api/home?ref=${m}`);
  // Compras da categoria escolhida no gráfico (mês do vencimento da fatura).
  const catTx = useQuery({
    queryKey: ['transactions', 'cat', month, cat],
    queryFn: () => getJson<TxListResponse>(`/api/transactions?category=${encodeURIComponent(cat!)}&ref=${month}`),
    enabled: !!cat && !!month,
  });

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data || !month) return <LoadError what="o início" />;

  const d = q.data;

  // Rodada de fechamentos: quem virou fica verde até todos virarem.
  const roundCards = d.cards.filter((c) => c.open && c.closingDay && c.dueDay);
  const round = closingRound(
    d.today,
    roundCards.map((c) => ({ id: c.id, closingDay: c.closingDay!, dueDay: c.dueDay! })),
  ).map((r) => ({ r, c: roundCards.find((c) => c.id === r.id)! }));
  const turned = round.filter((x) => x.r.state === 'turned').length;
  const next = round.find((x) => x.r.state === 'open');

  // Resumo do mês (entradas × saídas), como na planilha.
  const incomes = d.summary.incomes;
  const fixed = d.summary.fixed;
  const partner = d.summary.partnerCents;
  const inTotal = incomes.reduce((s, i) => s + i.amountCents, 0) + partner;
  const fixedTotal = fixed.reduce((s, f) => s + f.amountCents, 0);
  const billsTotal = d.month.totalMineCents;
  const outTotal = fixedTotal + billsTotal;

  const b = d.budget?.byRef[month];
  const free = b ? b.incomeCents - b.fixedCents - b.billsCents - b.reservedLeftCents : null;

  const cats = d.month.categories;
  const catTotal = cats.reduce((s, c) => s + c.cents, 0);
  const hasReserve = cats.some((c) => c.reservedLeftCents != null);
  const leftTotal = cats.reduce((s, c) => s + (c.reservedLeftCents ?? 0), 0);
  const maxCat = Math.max(1, ...cats.map((c) => c.cents));
  const selected = cat ? cats.find((c) => (c.id ?? 'none') === cat) : undefined;

  const PAL = ['#C9B9F0', '#A8DCC4', '#F7C59F', '#F2A7BE', '#A9CFEF', '#F3DE8A', '#D9B8E8', '#F4A99B'];
  const k = (c: number) => Math.round(c / 100).toLocaleString('pt-BR');
  const mName = monthName(month);
  const title = `${mName.charAt(0).toUpperCase()}${mName.slice(1)}${month.slice(0, 4) !== d.today.slice(0, 4) ? ` de ${month.slice(0, 4)}` : ''}`;
  const net = inTotal - outTotal;

  return (
    <>
      <Top
        sub={`Oi · ${shortDate(d.today)} · ${updatedAgo(d.lastSyncAt)}`}
        title={title}
        right={
          <Link className="iconbtn" to="/mais" aria-label="Bancos e atualização">
            <Icon name="sync" />
          </Link>
        }
      />

      <main className="main">
        <MonthTabs
          label="Mês do vencimento"
          value={month}
          base={d.today.slice(0, 7)}
          onChange={(r) => {
            setRef(r);
            setCat(null);
          }}
        />
        {d.reconnect.length > 0 && (
          <Link className="alert" to="/mais">
            Reconecte {d.reconnect.join(', ')}: os dados desse banco pararam de chegar.
          </Link>
        )}

        {free != null && b ? (
          <Link className="hl" to={`/renda?mes=${month}`} style={{ color: '#FFFFFF' }}>
            <span className="l">Livre para gastar no cartão</span>
            <span className="v">{brlBig(free)}</span>
            <span className="chips2">
              <span>sobra {money(b.incomeCents - b.fixedCents)}</span>
              <span>faturas {money(b.billsCents)}</span>
              {b.reservedLeftCents ? <span>reservado {money(b.reservedLeftCents)}</span> : null}
            </span>
          </Link>
        ) : (
          <Link className="note" to="/renda">
            Cadastre a renda fixa em Renda para ver quanto ainda dá para gastar.
          </Link>
        )}

        <div className="b-tiles">
          <Link className="b-tile in" to={`/renda?mes=${month}`}>
            <span className="l">Entra</span>
            <span className="v">{k(inTotal)}</span>
          </Link>
          <Link className="b-tile out" to={`/renda?mes=${month}`}>
            <span className="l">Sai</span>
            <span className="v">{k(outTotal)}</span>
          </Link>
          <Link className="b-tile net" to={`/renda?mes=${month}`}>
            <span className="l">Saldo</span>
            <span className="v">
              {net < 0 ? '− ' : ''}
              {k(Math.abs(net))}
            </span>
          </Link>
        </div>

        {round.length > 0 && (
          <>
            <div className="b-ttl">
              <h2>Fechamentos</h2>
              <span>
                {turned} de {round.length} viraram
              </span>
            </div>
            <nav className="round" aria-label="Rodada de fechamentos">
              {round.map(({ r, c }) => (
                <Link
                  key={c.id}
                  to={`/cartao/${c.id}`}
                  className={r.state === 'turned' ? 'turned' : next && next.c.id === c.id ? 'next' : undefined}
                  aria-label={r.state === 'turned' ? `${c.name} virou em ${ddmm(r.closedOn)}` : `${c.name} fecha em ${ddmm(r.closeDate)}, faltam ${r.days} dias`}
                >
                  <Bk name={c.name} />
                  <span className="n" style={r.state === 'turned' ? { color: 'var(--in)' } : undefined}>
                    {r.state === 'turned' ? 'virou' : r.days <= 0 ? 'hoje' : r.days === 1 ? '1 dia' : `${r.days} dias`}
                  </span>
                  <span>{ddmm(r.state === 'turned' ? r.closedOn : r.closeDate)}</span>
                </Link>
              ))}
            </nav>
          </>
        )}

        <div className="b-ttl">
          <h2>Faturas de {mName}</h2>
          <Link to={`/cartao?ref=${month}`}>ver compras</Link>
        </div>
        <section className="b-rows" aria-label={`Faturas de ${mName}`}>
          {d.month.bills.length === 0 && (
            <p className="help" style={{ padding: 16 }}>
              Nenhuma fatura vence neste mês.
            </p>
          )}
          {d.month.bills.map((bill) => (
            <Link key={bill.cardId} className="b-r" to={`/cartao/${bill.cardId}?ref=${month}`}>
              <Bk name={bill.name} />
              <span className="mid">
                <span className="t">{bill.name}</span>
                <span className="s">{billNote(bill)}</span>
              </span>
              <span className="v">{money(bill.totalCents)}</span>
            </Link>
          ))}
        </section>

        {catTotal > 0 && (
          <>
            <div className="b-ttl">
              <h2>Para onde foi</h2>
              {cat ? (
                <button type="button" onClick={() => setCat(null)}>
                  limpar filtro
                </button>
              ) : (
                <span>só a sua parte · {money(catTotal)}</span>
              )}
            </div>
            <section className="b-card" aria-label="Gasto por categoria" style={{ gap: 2, padding: 10 }}>
              {cats.map((c, n) => {
                const key = c.id ?? 'none';
                const left = c.reservedLeftCents;
                return (
                  <button key={key} type="button" className="b-cat" aria-pressed={cat === key} onClick={() => setCat(cat === key ? null : key)}>
                    <span className="n">{c.name}</span>
                    <span className="v">{money(c.cents)}</span>
                    <span className="bar">
                      <span style={{ width: `${Math.max(2, Math.round((c.cents / maxCat) * 100))}%`, background: c.id ? c.color || PAL[n % PAL.length] : '#D8CDD2' }} />
                    </span>
                    {left != null && (
                      <span className={`s${left < 0 ? ' neg' : ''}`}>{left < 0 ? `passou ${money(-left)} da reserva` : `sobram ${money(left)} da reserva`}</span>
                    )}
                  </button>
                );
              })}
            </section>

            {selected ? (
              catTx.isPending ? (
                <p className="help">Carregando…</p>
              ) : (
                <TxList
                  list={catTx.data?.items ?? []}
                  card
                  empty="Nenhuma compra."
                  amount={(t) => t.amountCents - (t.sharedPct != null ? Math.round((t.amountCents * t.sharedPct) / 100) : 0)}
                  extra={(t) => (t.sharedPct != null ? <span className="pill p-lav">sua parte</span> : null)}
                />
              )
            ) : (
              <p className="help">
                Toque numa categoria para ver as compras.{hasReserve ? ` Reservas: ${money(leftTotal)} disponível.` : ''} <Link to="/reservas">Ver reservas</Link>
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
