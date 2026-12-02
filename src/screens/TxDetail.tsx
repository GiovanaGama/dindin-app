import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Category, TxDetail as Detail, TxListResponse, TxPatch } from '../../shared/api-types';
import { addMonths } from '../../shared/billing-cycle';
import { ddmm, monthName } from '../../shared/display';
import { parseBRL } from '../../shared/money';
import { getJson } from '../api';
import { Bk, LoadError, Loading, Top, brlBig, money } from '../ui/kit';
import { KIND_LABEL } from './Transactions';
import { useReserves } from './Reserves';

export function TxDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fromReview = params.get('revisar') === '1';
  const navigate = useNavigate();
  const qc = useQueryClient();

  const tx = useQuery({ queryKey: ['tx', id], queryFn: () => getJson<Detail>(`/api/transactions/${id}`) });
  const reserves = useReserves(tx.data?.billReference ?? undefined);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => getJson<Category[]>('/api/categories'), staleTime: Infinity });

  const [name, setName] = useState('');
  const [cat, setCat] = useState('');
  const [holder, setHolder] = useState<'me' | 'additional' | 'unknown' | null>(null);
  const [bill, setBill] = useState('');
  const [similar, setSimilar] = useState(true);
  const [notes, setNotes] = useState('');
  const [excluded, setExcluded] = useState(false);
  const [reserve, setReserve] = useState('');
  const [casal, setCasal] = useState(false);
  const [amount, setAmount] = useState('');
  const [amountErr, setAmountErr] = useState(false);
  const [pct, setPct] = useState('50');

  useEffect(() => {
    const t = tx.data;
    if (!t) return;
    setName(t.nameSource ? t.name : '');
    setCat(t.categoryId ?? '');
    setHolder(t.holder);
    setBill(t.billReference ?? '');
    setNotes(t.notes ?? '');
    setExcluded(t.excluded);
    setReserve(t.reserveId ?? '');
    setCasal(t.sharedPct != null);
    setAmount(t.amountEdited ? money(t.amountCents) : '');
    setAmountErr(false);
    setPct(String(t.sharedPct ?? 50));
    setSimilar(true);
  }, [tx.data]);

  const save = useMutation({
    mutationFn: (patch: TxPatch) =>
      getJson<{ similarUpdated: number }>(`/api/transactions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['transactions'] }),
        qc.invalidateQueries({ queryKey: ['home'] }),
        qc.invalidateQueries({ queryKey: ['bill'] }),
        qc.invalidateQueries({ queryKey: ['tx'] }),
        qc.invalidateQueries({ queryKey: ['account'] }),
        qc.invalidateQueries({ queryKey: ['partner'] }),
        qc.invalidateQueries({ queryKey: ['reserves'] }),
      ]);
      if (fromReview) {
        const next = await getJson<TxListResponse>('/api/transactions?review=1');
        const n = next.items.find((t) => t.id !== id);
        if (n) return navigate(`/transacoes/${n.id}?revisar=1`, { replace: true });
        return navigate('/transacoes?revisar=1', { replace: true });
      }
      navigate(-1);
    },
  });

  if (tx.isPending) return <Loading />;
  if (tx.isError || !tx.data) return <LoadError what="a transação" />;

  const t = tx.data;
  const isCard = t.source === 'card';
  const spend = t.kind === 'expense' || t.kind === 'refund';
  // Final de cartão que o app ainda não conhece: você diz se é seu ou do adicional.
  const showHolder = isCard && spend && t.holder === 'unknown';
  const canCasal = (isCard || t.source === 'projected') && spend;
  const pctNum = Number(pct);
  const pctOk = Number.isInteger(pctNum) && pctNum >= 1 && pctNum <= 100;
  const bankRef = t.billReferenceBank;
  const billOptions = bankRef ? [addMonths(bankRef, -1), bankRef, addMonths(bankRef, 1)] : [];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const patch: TxPatch = { applyToSimilar: similar };
    const trimmed = name.trim();
    if (trimmed !== (t.nameSource ? t.name : '')) patch.name = trimmed || null;
    if (spend && cat !== (t.categoryId ?? '')) patch.categoryId = cat || null;
    if (showHolder && holder && holder !== 'unknown' && holder !== t.holder) patch.holder = holder;
    if (isCard && bill && bill !== (t.billReference ?? '')) patch.billReference = bill === bankRef ? null : bill;
    if (notes !== (t.notes ?? '')) patch.notes = notes || null;
    if (excluded !== t.excluded) patch.excluded = excluded;
    if (reserve !== (t.reserveId ?? '')) patch.reserveId = reserve || null;
    if (isCard) {
      // Campo vazio = valor do banco. Estorno continua negativo.
      const typed = amount.trim() ? parseBRL(amount) : null;
      if (amount.trim() && (typed == null || typed === 0)) return setAmountErr(true);
      const sign = t.amountBankCents < 0 ? -1 : 1;
      const want = typed == null ? null : sign * Math.abs(typed);
      // Igual ao do banco também volta a seguir o banco.
      const target = want == null || want === t.amountBankCents ? null : want;
      const current = t.amountEdited ? t.amountCents : null;
      if (target !== current) patch.amountCents = target;
    }
    if (canCasal) {
      const want = casal ? pctNum : null;
      if (casal && !pctOk) return;
      if (want !== t.sharedPct) patch.sharedPct = want;
    }
    save.mutate(patch);
  }

  const himCents = pctOk ? Math.round((t.amountCents * pctNum) / 100) : 0;
  const cur = t.original ? ({ USD: 'US$', EUR: '€', GBP: '£' } as Record<string, string>)[t.original.currency] ?? t.original.currency : null;
  const info = [
    t.original ? `${cur} ${money(t.original.amountCents)} convertido pelo banco` : null,
    t.installment ? `parcela ${t.installment}` : null,
    `${t.origin}${t.cardLast4 ? ` •• ${t.cardLast4}` : ''}`,
    `compra ${ddmm(t.purchaseDate)}`,
    t.pending ? 'pendente' : null,
    t.billReference ? `fatura de ${monthName(t.billReference)}` : null,
  ].filter(Boolean);

  return (
    <>
      <Top
        back={
          <button className="back" type="button" onClick={() => (fromReview ? navigate('/transacoes?revisar=1') : navigate(-1))}>
            ‹ {fromReview ? 'Revisar' : 'Voltar'}
          </button>
        }
        title={t.name}
      />

      <form className="main" onSubmit={submit}>
        <section className="b-amount" aria-label="Valor">
          {isCard || t.source === 'projected' ? <Bk name={t.origin} /> : null}
          <span className="v" style={t.amountCents < 0 ? { color: 'var(--in)' } : undefined}>
            {brlBig(t.amountCents)}
          </span>
          <span className="help" style={{ padding: 0 }}>
            {info.join(' · ')}
          </span>
          <span className="help" style={{ padding: 0, fontSize: 11 }}>
            {t.description}
          </span>
          {!spend && <span className="pill">{KIND_LABEL[t.kind]} · não é gasto</span>}
        </section>

        {t.excludedReason === 'stuck_pending' && (
          <p className="note">Parcela pendente há mais de um mês que nunca entrou numa fatura: costuma ser compra estornada. Não conta; se o banco lançar, volta a contar.</p>
        )}

        {canCasal && (
          <div className="b-fld">
            <span className="lb" id="cs-l">
              De quem é
            </span>
            <div className="seg" role="radiogroup" aria-labelledby="cs-l">
              <button type="button" role="radio" aria-checked={!casal} onClick={() => setCasal(false)}>
                Minha
              </button>
              <button type="button" role="radio" aria-checked={casal} onClick={() => setCasal(true)}>
                Casal
              </button>
            </div>
          </div>
        )}
        {canCasal && casal && (
          <section className="b-card" aria-label="Divisão do casal">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <label htmlFor="pct" style={{ font: '700 13px Nunito, sans-serif' }}>
                Parte do parceiro
              </label>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  id="pct"
                  className="inp"
                  inputMode="numeric"
                  value={pct}
                  onChange={(e) => setPct(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  style={{ width: 76, textAlign: 'center', minHeight: 42 }}
                  aria-invalid={!pctOk}
                />
                <span style={{ font: '800 14px Nunito, sans-serif' }}>%</span>
              </span>
            </div>
            {pctOk ? (
              <>
                <div className="b-stack" role="img" aria-label={`Parceiro ${pctNum}%, você ${100 - pctNum}%`}>
                  <span style={{ width: `${pctNum}%`, background: '#C9B9F0' }} />
                  <span style={{ width: `${100 - pctNum}%`, background: '#F2A7BE' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', font: '700 13px Nunito, sans-serif' }}>
                  <span style={{ color: 'var(--lav)' }}>Parceiro {money(himCents)}</span>
                  <span style={{ color: 'var(--pri)' }}>Você {money(t.amountCents - himCents)}</span>
                </div>
              </>
            ) : (
              <p className="help" style={{ padding: 0, color: 'var(--out)' }}>
                Use um número de 1 a 100.
              </p>
            )}
            {t.installment && (
              <p className="help" style={{ padding: 0 }}>
                Por parcela. Vale para todas as parcelas.
              </p>
            )}
          </section>
        )}

        {showHolder && (
          <div className="b-fld">
            <span className="lb" id="hd-l">
              Final •• {t.cardLast4}
            </span>
            <div className="seg" role="radiogroup" aria-labelledby="hd-l">
              <button type="button" role="radio" aria-checked={holder === 'me'} onClick={() => setHolder('me')}>
                Meu
              </button>
              <button type="button" role="radio" aria-checked={holder === 'additional'} onClick={() => setHolder('additional')}>
                Adicional
              </button>
            </div>
          </div>
        )}

        {spend && (
          <div className="b-fld">
            <label htmlFor="cat">
              Categoria{t.categorySource === 'user' ? ' · sua' : t.categorySource === 'rule' ? ' · regra' : t.categorySource === 'pluggy' ? ' · banco' : ''}
            </label>
            <span className="sel">
              <select id="cat" className="inp" value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">Sem categoria</option>
                {cats.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </span>
          </div>
        )}
        {isCard && (
          <div className="b-fld">
            <label htmlFor="vl">Valor (R$){t.amountEdited ? ' · seu' : ''}</label>
            <input
              id="vl"
              className="inp"
              inputMode="decimal"
              value={amount}
              placeholder={money(Math.abs(t.amountBankCents))}
              aria-invalid={amountErr}
              onChange={(e) => {
                setAmount(e.target.value);
                setAmountErr(false);
              }}
            />
            <span className="help" style={{ padding: '0 4px', color: amountErr ? 'var(--out)' : undefined }}>
              {amountErr
                ? 'Valor inválido. Use, por exemplo, 30,62.'
                : t.amountEdited
                  ? `O banco mandou ${money(t.amountBankCents)}. Apague o campo para voltar ao valor do banco.`
                  : 'Deixe vazio para usar o valor do banco. Fatura fechada continua com o total do banco.'}
            </span>
          </div>
        )}
        <div className="b-fld">
          <label htmlFor="nm">Nome{t.nameSource === 'user' ? ' · seu' : t.nameSource === 'rule' ? ' · regra' : ''}</label>
          <input id="nm" className="inp" type="text" value={name} placeholder={t.name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        {((isCard && billOptions.length > 0) || (isCard && spend && (reserves.data?.items.length ?? 0) > 0)) && (
          <div className="b-duo">
            {isCard && billOptions.length > 0 && (
              <div className="b-fld" style={{ margin: 0 }}>
                <label htmlFor="ft">Fatura{t.billMoved ? ' · movida' : ''}</label>
                <span className="sel">
                  <select id="ft" className="inp" value={bill} onChange={(e) => setBill(e.target.value)}>
                    {billOptions.map((r) => (
                      <option key={r} value={r}>
                        {monthName(r)}
                        {r === bankRef ? ' (banco)' : ''}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            )}
            {isCard && spend && (reserves.data?.items.length ?? 0) > 0 && (
              <div className="b-fld" style={{ margin: 0 }}>
                <label htmlFor="rs">Reserva</label>
                <span className="sel">
                  <select id="rs" className="inp" value={reserve} onChange={(e) => setReserve(e.target.value)}>
                    <option value="">Automático</option>
                    {reserves.data?.items.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                    <option value="none">Nenhuma</option>
                  </select>
                </span>
              </div>
            )}
          </div>
        )}
        <div className="b-fld">
          <label htmlFor="obs">Observação</label>
          <input id="obs" className="inp" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <section className="b-rows">
          {t.similarCount > 0 && (
            <label className="b-chk" htmlFor="sim">
              <input id="sim" type="checkbox" checked={similar} onChange={(e) => setSimilar(e.target.checked)} />
              <span className="t" style={{ fontSize: 14 }}>
                Aplicar às {t.similarCount} da mesma loja
                <span className="help" style={{ display: 'block', padding: 0, textDecoration: 'none' }}>
                  e às próximas. Categoria escolhida à mão não muda.
                </span>
              </span>
            </label>
          )}
          {spend && (
            <label className="b-chk" htmlFor="exc">
              <input id="exc" type="checkbox" checked={excluded} onChange={(e) => setExcluded(e.target.checked)} />
              <span className="t" style={{ fontSize: 14 }}>
                Não contar esta compra
                <span className="help" style={{ display: 'block', padding: 0 }}>
                  Estorno que o banco não mostrou. Sai dos totais.
                </span>
              </span>
            </label>
          )}
        </section>

        {save.isError && (
          <p className="alert err" role="alert">
            Não foi possível salvar. Tente de novo.
          </p>
        )}
        <button className="btn btn-p" type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : fromReview ? 'Salvar e ir para a próxima' : 'Salvar'}
        </button>
        {fromReview && (
          <Link className="btn btn-o" to="/transacoes?revisar=1">
            Revisar depois
          </Link>
        )}
      </form>
    </>
  );
}
