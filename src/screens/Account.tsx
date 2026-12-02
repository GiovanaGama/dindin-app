import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountResponse, ChecklistItem } from '../../shared/api-types';
import { monthName } from '../../shared/display';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { LoadError, Loading, MonthTabs, Top, money } from '../ui/kit';

export function useAccount(month?: string) {
  return useQuery({
    queryKey: ['account', month ?? 'auto'],
    queryFn: () => getJson<AccountResponse>(`/api/account${month ? `?month=${month}` : ''}`),
    placeholderData: (prev) => prev,
  });
}

const SHORT: Record<string, string> = { 'Banco do Brasil': 'BB', 'Mercado Pago': 'Mercado Pago', Itaú: 'Itaú', Inter: 'Inter', Nubank: 'Nubank' };

/** "Fatura Banco do Brasil" → "BB"; contas fixas ficam com o nome que você deu. */
const label = (it: ChecklistItem) => (it.origin === 'card_bill' ? (SHORT[it.name.replace(/^Fatura /, '')] ?? it.name.replace(/^Fatura /, '')) : it.name);

/** Checklist do mês: círculo para marcar pago, "02 - BB" e o valor. Nada é marcado sozinho. */
export function Checklist({ data, queryMonth }: { data: AccountResponse; queryMonth?: string }) {
  const qc = useQueryClient();
  const paid = useMutation({
    mutationFn: ({ id, paid }: { id: string; paid: boolean }) =>
      getJson(`/api/checklist/${encodeURIComponent(id)}/paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paid }),
      }),
    onMutate: async ({ id, paid: p }) => {
      // Marca na hora, sem esperar o servidor.
      const key = ['account', queryMonth ?? 'auto'];
      const prev = qc.getQueryData<AccountResponse>(key);
      if (prev) qc.setQueryData<AccountResponse>(key, { ...prev, checklist: prev.checklist.map((i) => (i.id === id ? { ...i, paidAt: p ? prev.today : null } : i)) });
      return { prev, key };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(ctx.key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['account'] }),
  });

  return (
    <section className="b-rows" role="list" aria-label={`Pagamentos de ${monthName(data.month)}`}>
      {data.checklist.length === 0 && (
        <p className="help" style={{ padding: 16 }}>
          Nada vence neste mês.
        </p>
      )}
      {data.checklist.map((it) => {
        const done = !!it.paidAt;
        return (
          <label key={it.id} role="listitem" className={`b-chk${done ? ' done' : ''}`}>
            <input type="checkbox" checked={done} onChange={(e) => paid.mutate({ id: it.id, paid: e.target.checked })} aria-label={`${label(it)} pago`} />
            <span className="t">
              {it.adjustedDueDate.slice(8, 10)} - {label(it)}
            </span>
            <span className="v">{money(it.amountCents)}</span>
          </label>
        );
      })}
    </section>
  );
}

/** Mais → Checklist de pagamentos do mês. */
export function Account() {
  const [params, setParams] = useSearchParams();
  const month = params.get('mes') ?? undefined;
  const q = useAccount(month);

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="o checklist" />;

  const d = q.data;
  const m = d.month;
  const done = d.checklist.filter((i) => i.paidAt).length;

  return (
    <>
      <Top
        back={
          <Link className="back" to="/mais">
            ‹ Mais
          </Link>
        }
        sub={`${done} de ${d.checklist.length} pagos`}
        title={`Pagamentos de ${monthName(m)}`}
        right={
          <Link className="iconbtn" to={`/conta/fixa/nova?mes=${m}&volta=checklist`} aria-label="Adicionar conta ao checklist">
            <Icon name="plus" />
          </Link>
        }
      />
      <main className="main">
        <MonthTabs label="Mês" value={m} base={d.today.slice(0, 7)} from={-1} to={3} onChange={(r) => setParams({ mes: r }, { replace: true })} />
        <Checklist data={d} queryMonth={month} />
        <p className="help">Marque quando pagar. Nada é marcado sozinho.</p>
        <Link className="btn btn-o" to={`/renda?mes=${m}`}>
          Renda e contas fixas
        </Link>
      </main>
    </>
  );
}
