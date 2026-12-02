import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ManualIncome } from '../../shared/api-types';
import { parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Icon } from './icons';
import { money } from './kit';

/** Entradas lançadas à mão num mês (receitas variáveis ou extras do parceiro): lista, adicionar e tirar. */
export function ManualList({
  month,
  kind,
  items,
  label,
  placeholder,
  totalLabel,
}: {
  month: string;
  kind: 'partner';
  items: ManualIncome[];
  label: string;
  placeholder: string;
  totalLabel: string;
}) {
  const qc = useQueryClient();
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const refresh = () =>
    Promise.all(['account', 'home', 'partner', 'reserves'].map((k) => qc.invalidateQueries({ queryKey: [k] })));

  const add = useMutation({
    mutationFn: (v: { description: string; amountCents: number }) =>
      getJson('/api/manual-incomes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, kind, ...v }),
      }),
    onSuccess: async () => {
      setDesc('');
      setAmount('');
      await refresh();
    },
    onError: () => setErr('Não deu para salvar. Tente de novo.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => getJson(`/api/manual-incomes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const cents = parseBRL(amount);
    if (!desc.trim()) return setErr('Escreva o que é.');
    if (cents == null || cents <= 0) return setErr('Valor inválido.');
    add.mutate({ description: desc.trim(), amountCents: cents });
  };

  return (
    <>
      {items.length > 0 && (
        <section className="b-rows" aria-label={label}>
          {items.map((i) => (
            <div key={i.id} className="b-r" style={{ cursor: 'default' }}>
              <span className="b-bk k-lav">
                <Icon name="heart" />
              </span>
              <span className="mid">
                <span className="t">{i.description}</span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="v pos">{money(i.amountCents)}</span>
                <button
                  type="button"
                  aria-label={`Tirar ${i.description}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(i.id)}
                  style={{ border: 0, background: 'none', color: 'var(--tx2)', fontSize: 16, cursor: 'pointer', padding: 6, minWidth: 32, minHeight: 32 }}
                >
                  ✕
                </button>
              </span>
            </div>
          ))}
        </section>
      )}
      <form className="b-card" onSubmit={submit} aria-label={`Lançar ${totalLabel.toLowerCase()}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 100px', gap: 8 }}>
        <input className="inp" aria-label="O que é" placeholder={placeholder} value={desc} maxLength={80} onChange={(e) => setDesc(e.target.value)} />
        <input className="inp" aria-label="Valor" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button className="btn btn-p" type="submit" disabled={add.isPending} style={{ margin: 0, gridColumn: '1 / -1' }}>
          + Lançar
        </button>
        {err && (
          <p className="help" role="alert" style={{ padding: 0, color: 'var(--out)', gridColumn: '1 / -1' }}>
            {err}
          </p>
        )}
      </form>
    </>
  );
}
