import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { TxListResponse } from '../../shared/api-types';
import { getJson } from '../api';
import { Top } from '../ui/kit';
import { TxList } from '../ui/TxList';

/** Rótulo para o que não é compra: deixa claro por que não conta como gasto. */
export const KIND_LABEL: Record<string, string> = {
  bill_payment: 'Pagamento de fatura',
  own_transfer: 'Entre suas contas',
  redemption: 'Resgate',
  income: 'Entrada',
  reimbursement: 'Reembolso',
};


export function Transactions() {
  const [params, setParams] = useSearchParams();
  const review = params.get('revisar') === '1';
  const source = params.get('origem') ?? '';
  const [text, setText] = useState(params.get('q') ?? '');
  const q = params.get('q') ?? '';

  // Busca espera você parar de digitar.
  useEffect(() => {
    const h = setTimeout(() => {
      if (text !== q) {
        const p = new URLSearchParams(params);
        if (text) p.set('q', text);
        else p.delete('q');
        setParams(p, { replace: true });
      }
    }, 350);
    return () => clearTimeout(h);
  }, [text, q, params, setParams]);

  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const list = useInfiniteQuery({
    queryKey: ['transactions', review, source, q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      getJson<TxListResponse>(
        `/api/transactions?offset=${pageParam}${review ? '&review=1' : ''}${source ? `&source=${source}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
      ),
    getNextPageParam: (last, all) => (last.hasMore ? all.reduce((s, p) => s + p.items.length, 0) : undefined),
  });

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const reviewCount = list.data?.pages[0]?.reviewCount;

  return (
    <>
      <Top sub="compras do cartão" title={review ? 'Revisar' : 'Compras'} />
      <main className="main">
        <div className="seg" role="tablist" aria-label="Mostrar">
          <button type="button" role="tab" aria-selected={!review} onClick={() => set('revisar', null)}>
            Todas
          </button>
          <button type="button" role="tab" aria-selected={review} onClick={() => set('revisar', '1')}>
            Revisar{reviewCount != null ? ` · ${reviewCount}` : ''}
          </button>
        </div>

        <div className="pad">
          <label className="sr" htmlFor="busca">
            Buscar
          </label>
          <input id="busca" className="inp" type="search" inputMode="search" placeholder="Buscar loja, nome ou categoria" value={text} onChange={(e) => setText(e.target.value)} />
        </div>

        {review && <p className="note">Sem categoria, categoria vaga ou final de cartão desconhecido. Corrigir uma pode corrigir as outras da mesma loja.</p>}

        {list.isPending && <p className="loading">Carregando…</p>}
        {list.isError && (
          <p className="alert err" role="alert">
            Não foi possível carregar as transações.
          </p>
        )}
        {list.isSuccess && items.length === 0 && <p className="help">{review ? 'Nada para revisar. Tudo em ordem.' : 'Nenhuma transação encontrada.'}</p>}

        {items.length > 0 && (
          <TxList list={items} card byDay linkQuery={review ? '?revisar=1' : ''} />
        )}

        {list.hasNextPage && (
          <button className="btn btn-o" type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
            {list.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
        <p className="help">Só compras de cartão. Corrigir uma pode corrigir as outras da mesma loja.</p>
      </main>
    </>
  );
}
