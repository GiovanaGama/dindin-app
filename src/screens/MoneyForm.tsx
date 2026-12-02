import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Method } from '../../shared/api-types';
import { formatBRL, parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { monthName } from '../../shared/display';
import { Icon } from '../ui/icons';
import { useAccount } from './Account';

/** Cadastro de renda fixa (kind = "renda") ou conta fixa (kind = "fixa"). id = "nova" cria. */
export function MoneyForm({ kind }: { kind: 'renda' | 'fixa' }) {
  const { id } = useParams();
  const isNew = !id || id === 'nova';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const month = params.get('mes') ?? undefined;
  // Vindo do + do checklist, volta para o checklist.
  const backTo = params.get('volta') === 'checklist' ? `/conta${month ? `?mes=${month}` : ''}` : month ? `/renda?mes=${month}` : '/renda';
  const acc = useAccount(month);
  const [base, setBase] = useState<{ amountCents: number; baseCents: number } | null>(null);

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(5);
  const [method, setMethod] = useState<Method>('boleto');
  const [estimated, setEstimated] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew || !acc.data) return;
    if (kind === 'renda') {
      const i = acc.data.incomes.find((x) => x.id === id);
      if (!i) return;
      setName(i.name);
      setBase({ amountCents: i.amountCents, baseCents: i.baseCents });
      setAmount(formatBRL(i.amountCents).replace('R$ ', ''));
      setDay(i.day);
      setAccountId(i.accountId ?? '');
    } else {
      const f = acc.data.fixedBills.find((x) => x.id === id);
      if (!f) return;
      setName(f.name);
      setBase({ amountCents: f.amountCents, baseCents: f.baseCents });
      setAmount(formatBRL(f.amountCents).replace('R$ ', ''));
      setDay(f.dueDay);
      setMethod(f.method);
      setEstimated(f.estimated);
      setAccountId(f.accountId ?? '');
    }
  }, [acc.data, id, isNew, kind]);

  const path = kind === 'renda' ? 'incomes' : 'fixed-bills';
  const done = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ['account'] }), qc.invalidateQueries({ queryKey: ['home'] })]);
    navigate(backTo, { replace: true });
  };

  const kindKey = kind === 'renda' ? 'income' : 'fixed';
  const save = useMutation({
    mutationFn: async ({ body, monthCents }: { body: unknown; monthCents: number | null }) => {
      const r = await getJson<{ id: string }>(isNew ? `/api/${path}` : `/api/${path}/${id}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      // Valor só deste mês (os outros meses não mudam).
      if (monthCents != null && month) {
        await getJson(`/api/amounts/${kindKey}/${r.id}/${month}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountCents: monthCents }),
        });
      }
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => getJson(`/api/${path}/${id}`, { method: 'DELETE' }), onSuccess: done });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseBRL(amount);
    if (!name.trim()) return setError('Dê um nome.');
    if (cents == null || cents <= 0) return setError('Valor inválido. Use, por exemplo, 3.500,00.');
    setError(null);
    // Novo: o valor vira o do cadastro. Editando: o cadastro mantém o valor e este mês ganha o novo.
    const fields = { name: name.trim(), amountCents: isNew ? cents : (base?.baseCents ?? cents), accountId: accountId || null };
    const body = kind === 'renda' ? { ...fields, day } : { ...fields, dueDay: day, method, estimated };
    const monthCents = !isNew && base && cents !== base.amountCents ? cents : null;
    save.mutate({ body, monthCents });
  }

  const title = kind === 'renda' ? (isNew ? 'Nova renda fixa' : 'Renda fixa') : isNew ? 'Nova conta fixa' : 'Conta fixa';

  return (
    <>
      <header className="hd">
        <button className="back" type="button" onClick={() => navigate(backTo)}>
          <Icon name="left" size="s" />
          {params.get('volta') === 'checklist' ? 'Checklist' : 'Renda'}
        </button>
        <h1 className="ttl">{title}</h1>
        <p className="sub">
          {kind === 'renda'
            ? 'O que entra todo mês com valor previsível, como o salário. O dinheiro das publis fica nas Caixinhas.'
            : 'O que sai da conta todo mês. Aparece no checklist de pagamentos para você marcar.'}
        </p>
      </header>

      <form className="main" onSubmit={submit} noValidate>
        <section className="card" style={{ gap: 16 }}>
          <div className="field">
            <label className="lbl" htmlFor="nm">
              Nome
            </label>
            <input
              id="nm"
              className="inp"
              value={name}
              maxLength={60}
              placeholder={kind === 'renda' ? 'Salário' : 'Condomínio'}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="g2" style={{ gap: 12 }}>
            <div className="field">
              <label className="lbl" htmlFor="vl">
                {!isNew && month ? `Valor em ${monthName(month)}` : 'Valor (R$)'}
              </label>
              <input id="vl" className="inp" inputMode="decimal" value={amount} placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="field">
              <label className="lbl" htmlFor="dy">
                {kind === 'renda' ? 'Dia que cai' : 'Dia do vencimento'}
              </label>
              <span className="sel">
                <select id="dy" className="inp" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </span>
            </div>
          </div>

          {kind === 'fixa' && (
            <>
              <div className="field">
                <label className="lbl" htmlFor="mt">
                  Forma de pagamento
                </label>
                <span className="sel">
                  <select id="mt" className="inp" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                    <option value="boleto">Boleto</option>
                    <option value="pix">Pix</option>
                    <option value="debito_automatico">Débito automático</option>
                  </select>
                </span>
                <p className="help">
                  {method === 'pix' ? 'Pix não muda de data no fim de semana.' : 'Vencimento no fim de semana ou feriado passa para o próximo dia útil.'}
                </p>
              </div>
              <label className="chk" htmlFor="es">
                <input id="es" type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />
                <span className="col" style={{ gap: 2 }}>
                  <span className="strong">Valor muda todo mês</span>
                  <span className="help">Para luz, água, gás. O app reconhece o pagamento com até 15% de diferença.</span>
                </span>
              </label>
            </>
          )}

          <div className="field">
            <label className="lbl" htmlFor="ac">
              Conta
            </label>
            <span className="sel">
              <select id="ac" className="inp" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Não sei / tanto faz</option>
                {acc.data?.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </section>

        {!isNew && month && (
          <p className="help" style={{ padding: '0 4px' }}>
            Mudar o valor muda só {monthName(month, true)}. Os meses seguintes repetem este valor até você ajustar de novo; os anteriores não mudam.
          </p>
        )}

        {(error || save.isError) && (
          <p className="alert err" role="alert">
            {error ?? 'Não foi possível salvar.'}
          </p>
        )}
        <button className="btn btn-p btn-w" type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        {!isNew && (
          <button
            className="btn btn-o btn-w"
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Remover "${name}"? Os meses que já passaram continuam no histórico.`)) remove.mutate();
            }}
          >
            Remover
          </button>
        )}
      </form>
    </>
  );
}
