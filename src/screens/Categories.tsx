import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CategoryAdmin } from '../../shared/api-types';
import { getJson } from '../api';
import { LoadError, Loading, Top } from '../ui/kit';

/** Tons pastel do visual novo (a cor aparece nas barras do Início). */
export const CAT_COLORS = ['#F2A7BE', '#C9B9F0', '#A8DCC4', '#F7C59F', '#A9CFEF', '#F3DE8A', '#D9B8E8', '#F4A99B', '#B8E0E8', '#D6C7B0', '#D8CDD2'];

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function Palette({ value, onPick, label }: { value: string; onPick: (c: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {CAT_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toUpperCase() === c}
          aria-label={`Cor ${c}`}
          onClick={() => onPick(c)}
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: value.toUpperCase() === c ? '3px solid var(--tx)' : '2px solid #FFFFFF',
            boxShadow: '0 0 0 1px var(--ln)',
            background: c,
            cursor: 'pointer',
            padding: 0,
          }}
        />
      ))}
    </div>
  );
}

/** Mais → Categorias: adicionar, renomear, trocar a cor, ocultar e mudar a ordem. */
export function Categories() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['categories', 'all'], queryFn: () => getJson<CategoryAdmin[]>('/api/categories/all') });
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(CAT_COLORS[0]!);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: '', color: CAT_COLORS[0]! });
  const [err, setErr] = useState<string | null>(null);
  const [delTo, setDelTo] = useState<string | null>(null); // null = não está apagando; '' = sem categoria

  const refresh = () => Promise.all(['categories', 'home', 'transactions', 'bill', 'tx', 'reserves'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const fail = async (e: unknown) => setErr(e instanceof Error && e.message.includes('400') ? 'Já existe uma categoria com esse nome.' : 'Não deu para salvar. Tente de novo.');

  const add = useMutation({
    mutationFn: () => getJson('/api/categories', json('POST', { name: newName.trim(), color: newColor })),
    onSuccess: async () => {
      setNewName('');
      setErr(null);
      await refresh();
    },
    onError: fail,
  });
  const save = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<{ name: string; color: string; active: boolean }> }) => getJson(`/api/categories/${encodeURIComponent(id)}`, json('PUT', body)),
    onSuccess: async () => {
      setEditing(null);
      setErr(null);
      await refresh();
    },
    onError: fail,
  });
  const del = useMutation({
    mutationFn: ({ id, to }: { id: string; to: string }) => getJson(`/api/categories/${encodeURIComponent(id)}${to ? `?para=${encodeURIComponent(to)}` : ''}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setEditing(null);
      setDelTo(null);
      setErr(null);
      await refresh();
    },
    onError: () => setErr('Não deu para apagar. Tente de novo.'),
  });
  const order = useMutation({
    mutationFn: (ids: string[]) => getJson('/api/categories/order', json('PUT', ids)),
    onSuccess: refresh,
  });

  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <LoadError what="as categorias" />;
  const visible = q.data.filter((c) => c.active);
  const hidden = q.data.filter((c) => !c.active);

  const move = (i: number, d: -1 | 1) => {
    const ids = visible.map((c) => c.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    // Mostra na hora a nova ordem.
    qc.setQueryData<CategoryAdmin[]>(['categories', 'all'], [...ids.map((id) => visible.find((c) => c.id === id)!), ...hidden]);
    order.mutate(ids);
  };

  const row = (c: CategoryAdmin, i: number) =>
    editing === c.id ? (
      <form
        key={c.id}
        className="b-r"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10, cursor: 'default', background: 'var(--sf2)' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.name.trim()) return setErr('Dê um nome.');
          save.mutate({ id: c.id, body: { name: draft.name.trim(), color: draft.color } });
        }}
      >
        <input className="inp" aria-label="Nome da categoria" value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
        <Palette value={draft.color} onPick={(color) => setDraft({ ...draft, color })} label={`Cor de ${c.name}`} />
        <div className="b-duo" style={{ margin: 0 }}>
          <button className="btn btn-p" type="submit" disabled={save.isPending}>
            Salvar
          </button>
          <button className="btn btn-o" type="button" onClick={() => (setEditing(null), setDelTo(null))}>
            Cancelar
          </button>
        </div>
        {delTo == null ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 18 }}>
            {c.active && (
              <button className="back" type="button" onClick={() => save.mutate({ id: c.id, body: { active: false } })}>
                Ocultar
              </button>
            )}
            <button className="back" type="button" style={{ color: 'var(--out)' }} onClick={() => setDelTo(c.id === 'outros' ? '' : 'outros')}>
              Apagar
            </button>
          </div>
        ) : (
          <div className="b-tip" style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--out-s)', color: 'var(--tx)' }}>
            <span>
              Apagar <strong>{c.name}</strong>? Não dá para desfazer.
              {c.count > 0 ? ` As ${c.count} compras dela vão para:` : ''}
            </span>
            {c.count > 0 && (
              <span className="sel">
                <select className="inp" aria-label="Para onde vão as compras" value={delTo} onChange={(e) => setDelTo(e.target.value)}>
                  {q.data!
                    .filter((o) => o.id !== c.id && o.active)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  <option value="">Sem categoria (vão para Revisar)</option>
                </select>
              </span>
            )}
            <div className="b-duo" style={{ margin: 0 }}>
              <button className="btn" type="button" style={{ margin: 0, background: 'var(--out)', color: '#FFFFFF' }} disabled={del.isPending} onClick={() => del.mutate({ id: c.id, to: delTo })}>
                {del.isPending ? 'Apagando…' : 'Apagar'}
              </button>
              <button className="btn btn-o" type="button" style={{ margin: 0 }} onClick={() => setDelTo(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </form>
    ) : (
      <div key={c.id} className="b-r" style={{ cursor: 'default' }}>
        <span className="b-bk" style={{ background: c.color ?? 'var(--sf2)', color: 'var(--tx)' }} aria-hidden="true">
          {c.name.slice(0, 2)}
        </span>
        <button
          type="button"
          className="mid"
          style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
          onClick={() => {
            setEditing(c.id);
            setDelTo(null);
            setDraft({ name: c.name, color: c.color ?? CAT_COLORS[0]! });
            setErr(null);
          }}
        >
          <span className="t">{c.name}</span>
          <span className="s">
            {c.count} {c.count === 1 ? 'compra' : 'compras'} · toque para editar
          </span>
        </button>
        {c.active ? (
          <span style={{ display: 'flex', gap: 2 }}>
            <button type="button" className="iconbtn" style={{ width: 34, height: 34 }} aria-label={`Subir ${c.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" className="iconbtn" style={{ width: 34, height: 34 }} aria-label={`Descer ${c.name}`} disabled={i === visible.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
          </span>
        ) : (
          <button type="button" className="pill p-pri" style={{ border: 0, height: 30, cursor: 'pointer' }} onClick={() => save.mutate({ id: c.id, body: { active: true } })}>
            mostrar
          </button>
        )}
      </div>
    );

  return (
    <>
      <Top
        back={
          <Link className="back" to="/mais">
            ‹ Mais
          </Link>
        }
        sub={`${visible.length} em uso${hidden.length ? ` · ${hidden.length} ocultas` : ''}`}
        title="Categorias"
      />
      <main className="main">
        <form
          className="b-card"
          aria-label="Nova categoria"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return setErr('Dê um nome para a categoria.');
            add.mutate();
          }}
        >
          <span style={{ font: '800 15px Nunito, sans-serif' }}>Nova categoria</span>
          <input className="inp" aria-label="Nome da nova categoria" placeholder="Ex.: Presentes" maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Palette value={newColor} onPick={setNewColor} label="Cor da nova categoria" />
          <button className="btn btn-p" type="submit" disabled={add.isPending} style={{ margin: 0 }}>
            + Adicionar
          </button>
        </form>
        {err && (
          <p className="alert err" role="alert">
            {err}
          </p>
        )}

        <div className="b-ttl">
          <h2>Em uso</h2>
          <span>a ordem é a da lista de escolha</span>
        </div>
        <section className="b-rows" aria-label="Categorias em uso">
          {visible.map((c, i) => row(c, i))}
        </section>

        {hidden.length > 0 && (
          <>
            <div className="b-ttl">
              <h2>Ocultas</h2>
              <span>não aparecem para escolher</span>
            </div>
            <section className="b-rows" aria-label="Categorias ocultas">
              {hidden.map((c, i) => row(c, i))}
            </section>
          </>
        )}
        <p className="help">Renomear ou trocar a cor vale para todas as compras da categoria. Ocultar não apaga nada: as compras antigas continuam nela. Apagar move as compras para a categoria que você escolher.</p>
      </main>
    </>
  );
}
