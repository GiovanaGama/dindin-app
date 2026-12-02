import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CaixinhasResponse, PubliItem } from '../../shared/api-types';
import { ddmm, monthName, monthShort } from '../../shared/display';
import { largestRemainder, parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { LoadError, Loading, Top, brlBig, money } from '../ui/kit';
import { useAccount } from './Account';

type Draft = { id: string | null; name: string; pct: string; cdi: string; active: boolean; key: string };

const toPct = (bp: number) => (bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const toBp = (s: string) => {
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? Math.round(v * 100) : NaN;
};
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const X = { border: 0, background: 'none', color: 'var(--tx2)', fontSize: 16, cursor: 'pointer', padding: 4 } as const;

/** Caixinhas: quanto tem guardado (com rendimento do CDI), calculadora e histórico das publis. O app nunca move dinheiro. */
export function Caixinhas() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['caixinhas'], queryFn: () => getJson<CaixinhasResponse>('/api/caixinhas') });
  const setData = (d: CaixinhasResponse) => qc.setQueryData(['caixinhas'], d);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="as caixinhas" />;
  const d = q.data;

  return (
    <>
      <Top sub="quanto você tem guardado" title="Caixinhas" />
      <main className="main">
        <Balances d={d} onData={setData} />
        <Calculator d={d} onData={setData} />
        <Publis />
        <Editor d={d} onData={setData} />
        <p className="note">Só anotações: nenhuma transferência é feita. Mova o dinheiro pelo app do banco.</p>
      </main>
    </>
  );
}

const PAL = ['#F2A7BE', '#C9B9F0', '#A8DCC4', '#F7C59F', '#A9CFEF', '#F3DE8A', '#D9B8E8', '#F4A99B'];

/** Saldo inicial: quanto já tem hoje em cada caixinha que ainda não tem nenhum lançamento. */
function InitialBalance({ items, onData }: { items: CaixinhasResponse['items']; onData: (d: CaixinhasResponse) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [date, setDate] = useState(todayIso());
  const [err, setErr] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (body: unknown) => getJson<CaixinhasResponse>('/api/caixinhas/entries', json('POST', body)),
    onSuccess: (r) => {
      onData(r);
      setValues({});
    },
    onError: () => setErr('Não deu para salvar. Tente de novo.'),
  });
  if (!items.length) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const list: { caixinhaId: string; date: string; description: string; amountCents: number }[] = [];
    for (const i of items) {
      const raw = values[i.id]?.trim();
      if (!raw) continue;
      const cents = parseBRL(raw);
      if (cents == null || cents <= 0) return setErr(`Valor inválido em ${i.name}.`);
      list.push({ caixinhaId: i.id, date, description: 'Saldo inicial', amountCents: cents });
    }
    if (!list.length) return setErr('Preencha o saldo de pelo menos uma caixinha.');
    add.mutate(list);
  };

  return (
    <form className="b-card" onSubmit={submit} aria-label="Saldo inicial das caixinhas">
      <span style={{ font: '800 15px Nunito, sans-serif' }}>Quanto já tem em cada caixinha?</span>
      <span className="help" style={{ padding: 0 }}>
        Coloque o saldo de hoje para ter a base. Depois, o que você guardar pela calculadora ou pelo "Guardei" vai somando.
      </span>
      {items.map((i, n) => (
        <label key={i.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 130px', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, font: '700 14px Nunito, sans-serif', minWidth: 0 }}>
            <span className="b-dot" style={{ width: 10, height: 10, margin: 0, background: PAL[n % PAL.length] }} />
            {i.name}
          </span>
          <input
            className="inp"
            inputMode="decimal"
            placeholder="0,00"
            aria-label={`Saldo de hoje em ${i.name}`}
            value={values[i.id] ?? ''}
            onChange={(e) => setValues({ ...values, [i.id]: e.target.value })}
            style={{ textAlign: 'right' }}
          />
        </label>
      ))}
      <label className="b-fld" style={{ margin: 0 }}>
        <span className="lb">Desde quando esse valor está lá</span>
        <input className="inp" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
      </label>
      <span className="help" style={{ padding: 0 }}>
        O rendimento do CDI conta a partir dessa data. Se não souber, deixe hoje.
      </span>
      {err && (
        <p className="help" role="alert" style={{ padding: 0, color: 'var(--out)' }}>
          {err}
        </p>
      )}
      <button className="btn btn-p" type="submit" disabled={add.isPending} style={{ margin: 0 }}>
        {add.isPending ? 'Salvando…' : 'Salvar saldo inicial'}
      </button>
    </form>
  );
}

function Balances({ d, onData }: { d: CaixinhasResponse; onData: (d: CaixinhasResponse) => void }) {
  const list = d.items.filter((i) => i.active || i.totalCents !== 0);
  const [cx, setCx] = useState('');
  const [dir, setDir] = useState<1 | -1 | null>(null);
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [date, setDate] = useState(todayIso());
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: (body: unknown) => getJson<CaixinhasResponse>('/api/caixinhas/entries', json('POST', body)),
    onSuccess: (r) => {
      onData(r);
      setAmount('');
      setDesc('');
      setDir(null);
    },
    onError: () => setErr('Não deu para salvar. Tente de novo.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => getJson<CaixinhasResponse>(`/api/caixinhas/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: onData,
  });

  if (!d.items.length)
    return (
      <p className="note">
        1. Crie suas caixinhas em "Editar caixinhas", lá embaixo, e toque em Salvar.
        <br />
        2. Depois coloque aqui o saldo que já tem em cada uma.
      </p>
    );
  const target = cx || list[0]?.id || '';
  const sum = Math.max(1, list.reduce((s, i) => s + Math.max(0, i.totalCents), 0));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const cents = parseBRL(amount);
    if (!target) return setErr('Escolha a caixinha.');
    if (cents == null || cents <= 0) return setErr('Valor inválido.');
    add.mutate([{ caixinhaId: target, date, description: desc.trim() || (dir === -1 ? 'Tirei' : 'Guardei'), amountCents: (dir ?? 1) * cents }]);
  };

  return (
    <>
      <div className="hl lav" role="group" aria-label="Total nas caixinhas">
        <span className="l">Total nas caixinhas hoje</span>
        <span className="v">{brlBig(d.totals.totalCents)}</span>
        <span className="chips2">
          <span>guardado {money(d.totals.principalCents)}</span>
          <span>rendeu +{money(d.totals.yieldCents)}</span>
        </span>
        <span className="b-stack" role="img" aria-label={list.map((i) => `${i.name} ${money(i.totalCents)}`).join(', ')}>
          {list.map((i, n) => (
            <span key={i.id} style={{ width: `${(Math.max(0, i.totalCents) / sum) * 100}%`, background: PAL[n % PAL.length] }} />
          ))}
        </span>
      </div>

      <InitialBalance items={list.filter((i) => i.active && i.entries.length === 0)} onData={onData} />

      <div className="b-duo">
        <button className="btn btn-p" type="button" aria-pressed={dir === 1} onClick={() => setDir(dir === 1 ? null : 1)}>
          <Icon name="plus" />
          Guardei
        </button>
        <button className="btn btn-o" type="button" aria-pressed={dir === -1} onClick={() => setDir(dir === -1 ? null : -1)}>
          Tirei
        </button>
      </div>

      {dir != null && (
        <form id="cx-form" className="b-card" onSubmit={submit} aria-label={dir === 1 ? 'Lançar valor guardado' : 'Lançar retirada'}>
          <span style={{ font: '800 15px Nunito, sans-serif' }}>{dir === 1 ? 'Quanto você guardou?' : 'Quanto você tirou?'}</span>
          <span className="sel">
            <select className="inp" aria-label="Caixinha" value={target} onChange={(e) => setCx(e.target.value)}>
              {list.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </span>
          <input className="inp" aria-label="Valor" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 18, fontWeight: 800, textAlign: 'center' }} />
          <input className="inp" aria-label="Descrição" placeholder="Descrição (opcional)" maxLength={80} value={desc} onChange={(e) => setDesc(e.target.value)} />
          <input className="inp" aria-label="Data" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          {err && (
            <p className="help" role="alert" style={{ padding: 0, color: 'var(--out)' }}>
              {err}
            </p>
          )}
          <button className="btn btn-p" type="submit" disabled={add.isPending} style={{ margin: 0 }}>
            {add.isPending ? 'Salvando…' : dir === 1 ? 'Lançar valor guardado' : 'Lançar retirada'}
          </button>
        </form>
      )}

      {list.map((i, n) => (
        <section key={i.id} className="b-card" style={{ gap: 8 }} aria-label={i.name}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, font: '800 15px Nunito, sans-serif' }}>
              <span className="b-dot" style={{ width: 12, height: 12, margin: 0, background: PAL[n % PAL.length] }} />
              {i.name}
            </span>
            <span className="pill">{i.cdiPct ? `${i.cdiPct}% do CDI` : 'não rende'}</span>
          </div>
          <span className="b-big">{brlBig(i.totalCents)}</span>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', font: '600 12px Nunito, sans-serif', color: 'var(--tx2)' }}>
            <span>guardado {money(i.principalCents)}</span>
            {i.yieldCents !== 0 && <span className="pos">rendeu +{money(i.yieldCents)}</span>}
          </div>
          <button
            type="button"
            className="btn btn-o"
            style={{ margin: 0, minHeight: 40 }}
            onClick={() => {
              setCx(i.id);
              setDir(1);
              setTimeout(() => document.getElementById('cx-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
            }}
          >
            + Adicionar saldo
          </button>
          {i.entries.length > 0 && (
            <button type="button" className="back" style={{ padding: 0 }} aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
              {open === i.id ? 'esconder movimentos' : `ver movimentos · ${i.entries.length}`} ›
            </button>
          )}
          {open === i.id && (
            <div className="b-rows" style={{ margin: '0 -6px', boxShadow: 'none', background: 'var(--sf2)' }}>
              {i.entries.map((e) => (
                <div key={e.id} className="b-r" style={{ cursor: 'default', minHeight: 48, padding: '6px 12px' }}>
                  <span className="b-bk" style={{ width: 34, height: 34, fontSize: 10 }}>
                    {ddmm(e.date)}
                  </span>
                  <span className="mid">
                    <span className="t">{e.description}</span>
                    <span className="s">{e.date.slice(0, 4)}</span>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className={`v ${e.amountCents >= 0 ? 'pos' : 'neg'}`}>{money(e.amountCents)}</span>
                    <button type="button" aria-label={`Apagar ${e.description}`} disabled={remove.isPending} onClick={() => remove.mutate(e.id)} style={X}>
                      ✕
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
      <p className="help">
        Rendimento calculado com o CDI do Banco Central{d.lastRateDate ? ` (até ${ddmm(d.lastRateDate)})` : ''}, bruto, sem IR.
      </p>
    </>
  );
}

function Calculator({ d, onData }: { d: CaixinhasResponse; onData: (d: CaixinhasResponse) => void }) {
  const acc = useAccount();
  const [source, setSource] = useState('typed');
  const [typed, setTyped] = useState('');
  const [desc, setDesc] = useState('');
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const active = d.items.filter((i) => i.active);
  const sumBp = active.reduce((s, i) => s + i.basisPoints, 0);
  const incomes = acc.data?.incomes ?? [];
  const inc = incomes.find((i) => i.id === source);
  const value = inc ? inc.amountCents : parseBRL(typed);

  const split = useMemo(() => {
    if (sumBp !== 10_000 || !value || value <= 0) return null;
    const parts = largestRemainder(value, active.map((i) => i.basisPoints / 100));
    return active.map((i, n) => ({ id: i.id, name: i.name, bp: i.basisPoints, cents: parts[n]!, color: PAL[d.items.indexOf(i) % PAL.length]! }));
  }, [sumBp, value, active, d.items]);

  const add = useMutation({
    mutationFn: (body: unknown) => getJson<CaixinhasResponse>('/api/caixinhas/entries', json('POST', body)),
    onSuccess: (r) => {
      onData(r);
      setAsking(false);
      setDone(`${money(value ?? 0)} lançados nas caixinhas.`);
      setTyped('');
      setDesc('');
    },
  });
  useEffect(() => {
    setAsking(false);
    setDone(null);
  }, [value]);

  if (!active.length) return null;
  const label = desc.trim() || (inc ? `${inc.name} ${acc.data ? monthShort(acc.data.month) : ''}`.trim() : 'Calculadora');

  return (
    <>
      <div className="b-ttl">
        <h2>Calculadora</h2>
        <span>divide pela %</span>
      </div>
      <section className="b-card" aria-label="Calculadora">
        {incomes.length > 0 && (
          <span className="sel">
            <select className="inp" aria-label="Valor de" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="typed">Digitar um valor</option>
              {incomes.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} · {money(i.amountCents)}
                </option>
              ))}
            </select>
          </span>
        )}
        {!inc && (
          <input className="inp" aria-label="Valor para dividir" inputMode="decimal" placeholder="R$ 0,00" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ fontSize: 18, fontWeight: 800, textAlign: 'center' }} />
        )}
        {sumBp !== 10_000 ? (
          <p className="help" style={{ padding: 0, color: 'var(--out)' }}>
            As caixinhas ativas somam {toPct(sumBp)}%. Ajuste em "Editar caixinhas" para dar 100%.
          </p>
        ) : split ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {split.map((s) => (
                <div key={s.id} className="b-r" style={{ cursor: 'default', minHeight: 40, padding: '6px 0' }}>
                  <span className="b-dot" style={{ width: 10, height: 10, margin: 0, background: s.color }} />
                  <span className="t">
                    {s.name} · {toPct(s.bp)}%
                  </span>
                  <span className="v">{money(s.cents)}</span>
                </div>
              ))}
            </div>
            {!asking ? (
              <button className="btn btn-o" type="button" onClick={() => setAsking(true)} style={{ margin: 0 }}>
                Adicionar nas caixinhas?
              </button>
            ) : (
              <>
                <div className="b-tip">Lançar esses valores como guardados hoje em cada caixinha?</div>
                <input className="inp" aria-label="Descrição" placeholder={label} maxLength={80} value={desc} onChange={(e) => setDesc(e.target.value)} />
                <div className="b-duo" style={{ margin: 0 }}>
                  <button
                    className="btn btn-p"
                    type="button"
                    disabled={add.isPending}
                    onClick={() => add.mutate(split.filter((s) => s.cents > 0).map((s) => ({ caixinhaId: s.id, date: todayIso(), description: label, amountCents: s.cents })))}
                  >
                    Sim, adicionar
                  </button>
                  <button className="btn btn-o" type="button" onClick={() => setAsking(false)}>
                    Não
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <p className="help" style={{ padding: 0 }}>
            Digite ou escolha um valor para ver a divisão.
          </p>
        )}
        {done && (
          <p className="help pos" style={{ padding: 0 }}>
            {done}
          </p>
        )}
      </section>
    </>
  );
}

function Publis() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['publis'], queryFn: () => getJson<PubliItem[]>('/api/publis') });
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (body: unknown) => getJson<PubliItem[]>('/api/publis', json('POST', body)),
    onSuccess: (r) => {
      qc.setQueryData(['publis'], r);
      setDesc('');
      setAmount('');
    },
    onError: () => setErr('Não deu para salvar. Tente de novo.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => getJson<PubliItem[]>(`/api/publis/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: (r) => qc.setQueryData(['publis'], r),
  });

  const list = q.data ?? [];
  const year = todayIso().slice(0, 4);
  const yearCents = list.filter((p) => p.date.startsWith(year)).reduce((s, p) => s + p.amountCents, 0);
  const months = [...new Set(list.map((p) => p.date.slice(0, 7)))];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const cents = parseBRL(amount);
    if (!desc.trim()) return setErr('Escreva de qual publi é.');
    if (cents == null || cents <= 0) return setErr('Valor inválido.');
    add.mutate({ date, description: desc.trim(), amountCents: cents });
  };

  return (
    <>
      <div className="b-ttl">
        <h2>Publis</h2>
        <span>
          {year}: {brlBig(yearCents)}
        </span>
      </div>
      <form className="b-card" onSubmit={submit} aria-label="Lançar publi" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 8 }}>
        <input className="inp" aria-label="Publi" placeholder="Ex.: vídeo marca X" maxLength={80} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <input className="inp" aria-label="Valor" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className="inp" aria-label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn btn-p" type="submit" disabled={add.isPending} style={{ margin: 0, minHeight: 46 }}>
          + Lançar
        </button>
        {err && (
          <p className="help" role="alert" style={{ padding: 0, color: 'var(--out)', gridColumn: '1 / -1' }}>
            {err}
          </p>
        )}
      </form>
      {months.length > 0 && (
        <section className="b-rows" aria-label="Publis por mês">
          {months.map((m) => {
            const items = list.filter((p) => p.date.startsWith(m));
            return (
              <div key={m} style={{ display: 'flex', flexDirection: 'column' }}>
                <button type="button" className="b-r" aria-expanded={open === m} onClick={() => setOpen(open === m ? null : m)}>
                  <span className="b-bk">{monthShort(m)}</span>
                  <span className="mid">
                    <span className="t">{monthName(m).charAt(0).toUpperCase() + monthName(m).slice(1)}</span>
                    <span className="s">
                      {items.length} {items.length === 1 ? 'publi' : 'publis'}
                    </span>
                  </span>
                  <span className="v pos">{money(items.reduce((s, p) => s + p.amountCents, 0))}</span>
                </button>
                {open === m &&
                  items.map((p) => (
                    <div key={p.id} className="b-r" style={{ cursor: 'default', background: 'var(--sf2)', minHeight: 48 }}>
                      <span className="b-bk" style={{ width: 34, height: 34, fontSize: 10, background: 'var(--sf)' }}>
                        {ddmm(p.date)}
                      </span>
                      <span className="mid">
                        <span className="t">{p.description}</span>
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className="v pos">{money(p.amountCents)}</span>
                        <button type="button" aria-label={`Apagar ${p.description}`} disabled={remove.isPending} onClick={() => remove.mutate(p.id)} style={X}>
                          ✕
                        </button>
                      </span>
                    </div>
                  ))}
              </div>
            );
          })}
        </section>
      )}
      <p className="help">Fica à parte: não conta como renda nem entra em outro total do app.</p>
    </>
  );
}

function Editor({ d, onData }: { d: CaixinhasResponse; onData: (d: CaixinhasResponse) => void }) {
  const fromData = (x: CaixinhasResponse): Draft[] =>
    x.items.length
      ? x.items.map((c) => ({ id: c.id, name: c.name, pct: toPct(c.basisPoints), cdi: String(c.cdiPct), active: c.active, key: c.id }))
      : [
          { id: null, name: 'Reserva de emergência', pct: '50', cdi: '120', active: true, key: 'a' },
          { id: null, name: 'Viagens', pct: '25', cdi: '120', active: true, key: 'b' },
          { id: null, name: 'Dinheiro livre', pct: '15', cdi: '120', active: true, key: 'c' },
          { id: null, name: 'Investimentos', pct: '10', cdi: '120', active: true, key: 'd' },
        ];
  const [items, setItems] = useState<Draft[]>(() => fromData(d));
  const save = useMutation({
    mutationFn: (list: Draft[]) =>
      getJson<CaixinhasResponse>(
        '/api/caixinhas',
        json(
          'PUT',
          list.map((i) => ({ id: i.id, name: i.name.trim(), basisPoints: toBp(i.pct), cdiPct: Number(i.cdi) || 0, active: i.active })),
        ),
      ),
    onSuccess: (r) => {
      onData(r);
      setItems(fromData(r));
    },
  });
  const update = (key: string, patch: Partial<Draft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const sumBp = items.filter((i) => i.active).reduce((s, i) => s + (Number.isNaN(toBp(i.pct)) ? 0 : toBp(i.pct)), 0);
  const valid =
    sumBp === 10_000 &&
    items.every((i) => i.name.trim() && !Number.isNaN(toBp(i.pct)) && toBp(i.pct) >= 0 && /^\d{1,3}$/.test(i.cdi) && Number(i.cdi) <= 300);

  return (
    <details className="list" open={!d.items.length} style={{ marginTop: 16 }}>
      <summary className="li" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
        <span className="t">Editar caixinhas</span>
        <span className={`v ${sumBp === 10_000 ? 'mut' : 'neg'}`}>soma {toPct(sumBp)}% ›</span>
      </summary>
      <table className="tbl fixed" aria-label="Editar caixinhas" style={{ borderBottom: 0 }}>
        <colgroup>
          <col />
          <col style={{ width: 58 }} />
          <col style={{ width: 58 }} />
          <col style={{ width: 34 }} />
          <col style={{ width: 30 }} />
        </colgroup>
        <thead>
          <tr>
            <th>Nome</th>
            <th className="num">% renda</th>
            <th className="num">% CDI</th>
            <th>Ativa</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.key}>
              <td>
                <input className="inp" aria-label="Nome da caixinha" value={i.name} maxLength={40} onChange={(e) => update(i.key, { name: e.target.value })} />
              </td>
              <td>
                <input className="inp" aria-label={`% de ${i.name}`} inputMode="decimal" value={i.pct} style={{ textAlign: 'right', padding: '0 6px' }} onChange={(e) => update(i.key, { pct: e.target.value })} />
              </td>
              <td>
                <input
                  className="inp"
                  aria-label={`% do CDI de ${i.name}`}
                  inputMode="numeric"
                  value={i.cdi}
                  style={{ textAlign: 'right', padding: '0 6px' }}
                  onChange={(e) => update(i.key, { cdi: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              </td>
              <td>
                <input type="checkbox" aria-label={`${i.name} ativa`} checked={i.active} onChange={(e) => update(i.key, { active: e.target.checked })} />
              </td>
              <td className="num">
                <button type="button" aria-label={`Apagar ${i.name}`} onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))} style={X}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {sumBp !== 10_000 && (
        <p className="help" style={{ color: 'var(--out)' }}>
          As ativas somam {toPct(sumBp)}%: precisa dar 100% para salvar.
        </p>
      )}
      <div className="row2" style={{ padding: '8px 12px' }}>
        <button
          className="btn btn-o"
          type="button"
          onClick={() => setItems((l) => [...l, { id: null, name: 'Nova caixinha', pct: '0', cdi: '120', active: true, key: crypto.randomUUID() }])}
        >
          Nova caixinha
        </button>
        <button className="btn btn-p" type="button" disabled={!valid || save.isPending} onClick={() => save.mutate(items)}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
      <p className="help">% renda = quanto de cada valor vai para a caixinha na calculadora. % CDI = rendimento (0 = não rende). Caixinha com movimentos não é apagada, só pausada.</p>
    </details>
  );
}
