import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Category, PlanInput } from '../../shared/api-types';
import { addMonths, billForPurchase } from '../../shared/billing-cycle';
import { monthName } from '../../shared/display';
import { formatBRL, parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { useInstallments } from './Installments';

/**
 * Corrigir um parcelamento que o app acompanha (?key=) ou adicionar um que o banco não mostra.
 * A data da compra decide a fatura da 1ª parcela, pelo dia de fechamento do cartão.
 */
export function InstallmentForm() {
  const [params] = useSearchParams();
  const key = params.get('key');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useInstallments();
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => getJson<Category[]>('/api/categories'), staleTime: Infinity });

  const group = key ? q.data?.groups.find((g) => g.key === key) : undefined;
  const isManual = !key || group?.plan?.kind === 'manual';

  const [cardId, setCardId] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [total, setTotal] = useState(2);
  const [purchase, setPurchase] = useState('');
  const [firstRef, setFirstRef] = useState('');
  const [holder, setHolder] = useState<'me' | 'additional'>('me');
  const [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!q.data) return;
    if (group) {
      setCardId(group.cardId);
      setName(group.name);
      // O campo é o valor total da compra; o app guarda a parcela (total ÷ parcelas).
      setAmount(formatBRL(group.plan?.totalCents ?? group.amountCents * group.total).replace('R$ ', ''));
      setTotal(group.total);
      setPurchase(group.purchaseDate);
      // Fatura da 1ª parcela: a da menor parcela conhecida, voltando o número de meses.
      const first = [...group.items].sort((a, b) => a.n - b.n)[0];
      setFirstRef(first ? addMonths(first.ref, -(first.n - 1)) : group.firstRef);
      setHolder(group.holder === 'additional' ? 'additional' : 'me');
      setCategory(group.categoryId ?? '');
    } else if (!key && !cardId && q.data.cards[0]) {
      setCardId(q.data.cards[0].id);
    }
  }, [q.data, group, key, cardId]);

  const card = q.data?.cards.find((c) => c.id === cardId);
  // Fatura da 1ª parcela calculada pela data da compra e pelo fechamento do cartão.
  const computedRef = useMemo(() => {
    if (!purchase || !card?.closingDay || !card?.dueDay) return null;
    return billForPurchase(purchase, { closingDay: card.closingDay, dueDay: card.dueDay }).reference;
  }, [purchase, card]);

  function changePurchase(v: string) {
    setPurchase(v);
    if (v && card?.closingDay && card?.dueDay) setFirstRef(billForPurchase(v, { closingDay: card.closingDay, dueDay: card.dueDay }).reference);
  }

  const done = async () => {
    await Promise.all(['installments', 'home', 'bill', 'account', 'reserves'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    navigate('/parcelamentos', { replace: true });
  };
  const save = useMutation({
    mutationFn: (body: PlanInput) =>
      getJson(group?.plan ? `/api/installment-plans/${group.plan.id}` : '/api/installment-plans', {
        method: group?.plan ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => getJson(`/api/installment-plans/${group!.plan!.id}`, { method: 'DELETE' }), onSuccess: done });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const totalCents = parseBRL(amount);
    if (!cardId) return setError('Escolha o cartão.');
    if (!name.trim()) return setError('Dê um nome.');
    if (totalCents == null || totalCents <= 0) return setError('Valor total da compra inválido.');
    const cents = Math.floor(totalCents / total);
    if (total < 2 || total > 48) return setError('Número de parcelas entre 2 e 48.');
    if (!/^\d{4}-\d{2}$/.test(firstRef)) return setError('Escolha a fatura da 1ª parcela.');
    setError(null);
    save.mutate({
      cardId,
      groupKey: isManual ? null : group!.groupKey,
      name: name.trim(),
      amountCents: cents,
      totalCents,
      total,
      purchaseDate: purchase || null,
      firstRef,
      holder,
      categoryId: category || null,
    });
  }

  if (q.isPending) return <p className="main" style={{ paddingTop: 24 }}>Carregando…</p>;
  if (key && !group)
    return (
      <div className="main" style={{ paddingTop: 24 }}>
        <p className="alert err">Parcelamento não encontrado.</p>
      </div>
    );

  const refOptions = Array.from({ length: 30 }, (_, i) => addMonths(computedRef ?? firstRef ?? q.data!.today.slice(0, 7), i - 18));
  const lastRef = firstRef ? addMonths(firstRef, total - 1) : null;
  const totalTyped = parseBRL(amount);
  const parcelCents = totalTyped != null && totalTyped > 0 ? Math.floor(totalTyped / total) : null;
  const firstCents = parcelCents != null && totalTyped != null ? totalTyped - parcelCents * (total - 1) : null;

  return (
    <>
      <header className="hd">
        <button className="back" type="button" onClick={() => navigate('/parcelamentos')}>
          <Icon name="left" size="s" />
          Parcelamentos
        </button>
        <h1 className="ttl">{key ? (isManual ? 'Seu parcelamento' : 'Corrigir parcelamento') : 'Novo parcelamento'}</h1>
        <p className="sub">
          {key && !isManual
            ? 'As parcelas que o banco mandou continuam. As que faltam passam a seguir o que você informar aqui.'
            : 'Para compras que o banco não mostra, como as do Itaú antes de 23/09/2026. Todas as parcelas entram nas faturas certas.'}
        </p>
      </header>

      <form className="main" onSubmit={submit} noValidate>
        <section className="card" style={{ gap: 16 }}>
          <div className="field">
            <label className="lbl" htmlFor="cd">
              Cartão
            </label>
            <span className="sel">
              <select id="cd" className="inp" value={cardId} disabled={!!key} onChange={(e) => setCardId(e.target.value)}>
                {q.data!.cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </span>
          </div>
          <div className="field">
            <label className="lbl" htmlFor="nm">
              Nome
            </label>
            <input id="nm" className="inp" value={name} maxLength={60} placeholder="Geladeira" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="g2" style={{ gap: 12 }}>
            <div className="field">
              <label className="lbl" htmlFor="vl">
                Valor total da compra
              </label>
              <input id="vl" className="inp" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="field">
              <label className="lbl" htmlFor="tt">
                Parcelas
              </label>
              <span className="sel">
                <select id="tt" className="inp" value={total} onChange={(e) => setTotal(Number(e.target.value))}>
                  {Array.from({ length: 47 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </span>
            </div>
          </div>
          {parcelCents != null && (
            <p className="help" style={{ padding: '0 4px', marginTop: -6 }}>
              {firstCents !== parcelCents ? (
                <>
                  1ª de <strong>{formatBRL(firstCents!)}</strong> e {total - 1}x de <strong>{formatBRL(parcelCents)}</strong> (a 1ª leva os centavos que sobram)
                </>
              ) : (
                <>
                  {total}x de <strong>{formatBRL(parcelCents)}</strong>
                </>
              )}
            </p>
          )}
          <div className="field">
            <label className="lbl" htmlFor="dt">
              Data da compra
            </label>
            <input id="dt" className="inp" type="date" value={purchase} onChange={(e) => changePurchase(e.target.value)} />
          </div>
          <div className="field">
            <label className="lbl" htmlFor="fr">
              Fatura da 1ª parcela
            </label>
            <span className="sel">
              <select id="fr" className="inp" value={firstRef} onChange={(e) => setFirstRef(e.target.value)}>
                {!firstRef && <option value="">Escolha…</option>}
                {refOptions.map((r) => (
                  <option key={r} value={r}>
                    {monthName(r, true)}
                    {r === computedRef ? ' (pela data da compra)' : ''}
                  </option>
                ))}
              </select>
            </span>
            {lastRef && (
              <p className="help">
                Parcelas de {monthName(firstRef, true)} a {monthName(lastRef, true)}.
              </p>
            )}
          </div>
        </section>

        <section className="card" style={{ gap: 14 }}>
          {card?.hasAdditional && (
            <div className="field">
              <span className="lbl" id="hd-l">
                De quem é
              </span>
              <div className="segc" role="radiogroup" aria-labelledby="hd-l">
                <button type="button" role="radio" aria-checked={holder === 'me'} aria-selected={holder === 'me'} onClick={() => setHolder('me')}>
                  Minha
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={holder === 'additional'}
                  aria-selected={holder === 'additional'}
                  onClick={() => setHolder('additional')}
                >
                  Do adicional
                </button>
              </div>
            </div>
          )}
          <div className="field">
            <label className="lbl" htmlFor="ct">
              Categoria
            </label>
            <span className="sel">
              <select id="ct" className="inp" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Sem categoria</option>
                {cats.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </section>

        {(error || save.isError) && (
          <p className="alert err" role="alert">
            {error ?? 'Não foi possível salvar.'}
          </p>
        )}
        <button className="btn btn-p btn-w" type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        {group?.plan && (
          <button
            className="btn btn-o btn-w"
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              const msg = group.plan!.kind === 'manual' ? `Apagar o parcelamento "${name}"?` : 'Desfazer a correção e voltar ao que o banco informa?';
              if (window.confirm(msg)) remove.mutate();
            }}
          >
            {group.plan.kind === 'manual' ? 'Apagar parcelamento' : 'Desfazer correção'}
          </button>
        )}
      </form>
    </>
  );
}
