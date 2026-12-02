import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ExtraIncomeResponse } from '../../shared/api-types';
import { EXTRA_SOURCES, SOURCE_LABEL, type ExtraSource } from '../../shared/extra-income';
import { parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { money } from '../ui/kit';
import { useExtraIncome } from './ExtraIncome';

const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Cadastro e edição de uma entrada da Renda extra. id = "nova" cria. */
export function ExtraIncomeForm() {
  const { id } = useParams();
  const isNew = !id || id === 'nova';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const month = params.get('mes');
  const q = useExtraIncome();

  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  // Nova entrada num mês passado já começa nesse mês.
  const [date, setDate] = useState(() => (month && month < todayIso().slice(0, 7) ? `${month}-01` : todayIso()));
  const [source, setSource] = useState<ExtraSource>('publi');
  const [expected, setExpected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew || loaded || !q.data) return;
    const e = q.data.items.find((x) => x.id === id);
    if (!e) return;
    setAmount(money(e.amountCents));
    setName(e.name);
    setDate(e.date);
    setSource(e.source);
    setExpected(e.expected);
    setLoaded(true);
  }, [q.data, id, isNew, loaded]);

  const back = (m?: string | null) => navigate(m ? `/renda-extra?mes=${m}` : '/renda-extra', { replace: true });
  const send = (method: string, url: string, body?: unknown) =>
    getJson<ExtraIncomeResponse>(url, body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const save = useMutation({
    mutationFn: (body: { date: string; name: string; source: ExtraSource; amountCents: number; expected: boolean }) =>
      isNew ? send('POST', '/api/extra-income', body) : send('PUT', `/api/extra-income/${encodeURIComponent(id!)}`, body),
    onSuccess: (r, body) => {
      qc.setQueryData(['extra-income'], r);
      back(body.date.slice(0, 7));
    },
  });
  const remove = useMutation({
    mutationFn: () => send('DELETE', `/api/extra-income/${encodeURIComponent(id!)}`),
    onSuccess: (r) => {
      qc.setQueryData(['extra-income'], r);
      back(month);
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseBRL(amount);
    if (cents == null || cents <= 0) return setError('Valor inválido. Use, por exemplo, 1.200,00.');
    if (!name.trim()) return setError('Dê um nome, por exemplo "Reels protetor solar".');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Escolha a data.');
    setError(null);
    save.mutate({ date, name: name.trim(), source, amountCents: cents, expected });
  }

  if (!isNew && q.data && !q.data.items.some((x) => x.id === id)) {
    return (
      <p className="alert err" role="alert" style={{ marginTop: 16 }}>
        Essa entrada não existe mais.
      </p>
    );
  }

  return (
    <>
      <header className="hd">
        <button className="back" type="button" onClick={() => back(month)}>
          <Icon name="left" size="s" />
          Renda extra
        </button>
        <h1 className="ttl">{isNew ? 'Nova entrada' : 'Entrada'}</h1>
      </header>

      <form className="main" onSubmit={submit} noValidate>
        <section className={`b-amount${expected ? ' xi-exp-card' : ''}`}>
          <label className="lbl" htmlFor="xi-vl">
            {expected ? 'Valor previsto' : 'Valor recebido'}
          </label>
          <input
            id="xi-vl"
            className={`xi-amount${expected ? ' exp' : ''}`}
            inputMode="decimal"
            placeholder="R$ 0,00"
            autoFocus={isNew}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </section>

        <div className="b-fld">
          <label htmlFor="xi-nm">Nome</label>
          <input id="xi-nm" className="inp" maxLength={80} placeholder="Ex.: Reels protetor solar" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <section className="b-rows">
          <label className="b-chk xi-chk" htmlFor="xi-ex">
            <input id="xi-ex" type="checkbox" checked={expected} onChange={(e) => setExpected(e.target.checked)} />
            <span className="col">
              <span className="t">Previsto: ainda não caiu</span>
              <span className="cap">Fica pontilhado na lista e no gráfico até você desmarcar, quando o dinheiro cair.</span>
            </span>
          </label>
        </section>
        <div className="b-fld">
          <label htmlFor="xi-dt">{expected ? 'Data prevista para cair' : 'Data'}</label>
          <input id="xi-dt" className="inp" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="b-fld">
          <span className="lb" id="xi-src">
            De onde veio
          </span>
          <div className="seg" role="radiogroup" aria-labelledby="xi-src" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', borderRadius: 24 }}>
            {EXTRA_SOURCES.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={source === s} onClick={() => setSource(s)}>
                {SOURCE_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        <p className="note">Fica só na Renda extra. Não soma na renda do mês, no saldo, nas caixinhas nem em nenhum outro total do app.</p>

        {(error || save.isError || remove.isError) && (
          <p className="alert err" role="alert">
            {error ?? (remove.isError ? 'Não foi possível apagar.' : 'Não foi possível salvar.')}
          </p>
        )}
        <button className="btn btn-p" type="submit" disabled={save.isPending || (!isNew && !loaded)}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        {!isNew && (
          <button
            className="btn btn-o"
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Apagar "${name}"?`)) remove.mutate();
            }}
          >
            Apagar
          </button>
        )}
      </form>
    </>
  );
}
