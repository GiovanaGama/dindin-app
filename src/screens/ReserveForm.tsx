import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Category, Reserve } from '../../shared/api-types';
import { monthName } from '../../shared/display';
import { formatBRL, parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { useReserves } from './Reserves';

export function ReserveForm() {
  const { id } = useParams();
  const isNew = !id || id === 'nova';
  const [params] = useSearchParams();
  const month = params.get('mes') ?? undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const list = useReserves(month);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => getJson<Category[]>('/api/categories'), staleTime: Infinity });

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<Reserve['type']>('flexible');
  const [linkKind, setLinkKind] = useState<Reserve['linkKind']>('category');
  const [category, setCategory] = useState('');
  const [store, setStore] = useState('');
  const [current, setCurrent] = useState<Reserve | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew || !list.data) return;
    const r = list.data.items.find((x) => x.id === id);
    if (!r) return;
    setCurrent(r);
    setName(r.name);
    setAmount(formatBRL(r.amountCents).replace('R$ ', ''));
    setType(r.type);
    setLinkKind(r.linkKind);
    if (r.linkKind === 'category') setCategory(r.linkValue ?? '');
    if (r.linkKind === 'merchant') setStore(r.linkValue ?? '');
  }, [list.data, id, isNew]);

  const done = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ['reserves'] }), qc.invalidateQueries({ queryKey: ['home'] })]);
    navigate(month ? `/reservas?mes=${month}` : '/reservas', { replace: true });
  };

  const save = useMutation({
    mutationFn: async ({ body, monthCents }: { body: unknown; monthCents: number | null }) => {
      const r = await getJson<{ id: string }>(isNew ? '/api/reserves' : `/api/reserves/${id}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (monthCents != null && month) {
        await getJson(`/api/amounts/reserve/${r.id}/${month}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountCents: monthCents }),
        });
      }
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => getJson(`/api/reserves/${id}`, { method: 'DELETE' }), onSuccess: done });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseBRL(amount);
    if (!name.trim()) return setError('Dê um nome.');
    if (cents == null || cents <= 0) return setError('Valor inválido. Use, por exemplo, 120,00.');
    if (linkKind === 'category' && !category) return setError('Escolha a categoria.');
    if (linkKind === 'merchant' && store.trim().length < 3) return setError('Digite pelo menos 3 letras do nome da loja.');
    setError(null);
    const body = {
      name: name.trim(),
      amountCents: isNew ? cents : (current?.baseCents ?? cents),
      type,
      linkKind,
      linkValue: linkKind === 'category' ? category : linkKind === 'merchant' ? store.trim() : null,
    };
    save.mutate({ body, monthCents: !isNew && current && cents !== current.amountCents ? cents : null });
  }

  return (
    <>
      <header className="hd">
        <button className="back" type="button" onClick={() => navigate(month ? `/reservas?mes=${month}` : '/reservas')}>
          <Icon name="left" size="s" />
          Reservas
        </button>
        <h1 className="ttl">{isNew ? 'Nova reserva' : name || 'Reserva'}</h1>
      </header>

      <form className="main" onSubmit={submit} noValidate>
        <section className="card" style={{ gap: 16 }}>
          <div className="field">
            <label className="lbl" htmlFor="nm">
              Nome
            </label>
            <input id="nm" className="inp" value={name} maxLength={60} placeholder="Areia dos gatos" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label className="lbl" htmlFor="vl">
              {!isNew && month ? `Valor em ${monthName(month)}` : 'Valor por mês (R$)'}
            </label>
            <input id="vl" className="inp" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {!isNew && month && <p className="help">Muda só {monthName(month, true)}; os meses seguintes repetem até você ajustar.</p>}
          </div>
          <div className="field">
            <span className="lbl" id="tp-l">
              Tipo
            </span>
            <div className="segc" role="radiogroup" aria-labelledby="tp-l">
              <button type="button" role="radio" aria-checked={type === 'fixed'} aria-selected={type === 'fixed'} onClick={() => setType('fixed')}>
                Fixa
              </button>
              <button type="button" role="radio" aria-checked={type === 'flexible'} aria-selected={type === 'flexible'} onClick={() => setType('flexible')}>
                Flexível
              </button>
            </div>
            <p className="help">{type === 'fixed' ? 'Não dá para cortar (remédio, areia).' : 'Dá para apertar se o mês ficar curto (mercado, delivery).'}</p>
          </div>
        </section>

        <section className="card" style={{ gap: 14 }}>
          <div className="field">
            <label className="lbl" htmlFor="lk">
              O que desconta desta reserva
            </label>
            <span className="sel">
              <select id="lk" className="inp" value={linkKind} onChange={(e) => setLinkKind(e.target.value as Reserve['linkKind'])}>
                <option value="category">Compras de uma categoria</option>
                <option value="merchant">Compras de uma loja</option>
                <option value="manual">Só as compras que eu escolher</option>
              </select>
            </span>
          </div>
          {linkKind === 'category' && (
            <div className="field">
              <label className="lbl" htmlFor="ct">
                Categoria
              </label>
              <span className="sel">
                <select id="ct" className="inp" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Escolha…</option>
                  {cats.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </span>
            </div>
          )}
          {linkKind === 'merchant' && (
            <div className="field">
              <label className="lbl" htmlFor="st">
                Nome da loja
              </label>
              <input id="st" className="inp" value={store} maxLength={40} placeholder="Cobasi" onChange={(e) => setStore(e.target.value)} />
              <p className="help">Vale para toda compra cuja descrição do banco tenha esse nome. A loja vale mais que a categoria.</p>
            </div>
          )}
          {linkKind === 'manual' && <p className="help">Na tela da compra, escolha "Descontar de" esta reserva.</p>}
        </section>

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
              if (window.confirm(`Remover a reserva "${name}"? As compras continuam, só deixam de descontar dela.`)) remove.mutate();
            }}
          >
            Remover
          </button>
        )}
      </form>
    </>
  );
}
