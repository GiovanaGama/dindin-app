import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson } from '../api';
import { Icon } from '../ui/icons';
import { Bk, Top } from '../ui/kit';

type Connection = {
  id: string;
  institution: string;
  status: 'ok' | 'reconnect' | 'error';
  consent_expires_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  transactions: number;
};

function quando(iso: string | null): string {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return new Date(iso).toLocaleDateString('pt-BR');
}

/**
 * Aba Mais: atalhos e os bancos conectados, com o botão de atualizar todos agora.
 * Cada banco é uma chamada separada, para caber nos limites do plano grátis.
 */
/** Mais → Atualizar dados: bancos conectados, atualizar agora e backup. */
export function UpdateData() {
  const qc = useQueryClient();
  const conns = useQuery({ queryKey: ['connections'], queryFn: () => getJson<Connection[]>('/api/connections') });
  const [running, setRunning] = useState<string | null>(null);
  const [falhas, setFalhas] = useState<string[]>([]);

  async function atualizarTudo() {
    setFalhas([]);
    for (const c of conns.data ?? []) {
      setRunning(c.institution);
      try {
        await getJson(`/api/sync/${c.id}`, { method: 'POST' });
      } catch {
        setFalhas((f) => [...f, c.institution]);
      }
      await qc.invalidateQueries({ queryKey: ['connections'] });
    }
    setRunning(null);
    await Promise.all(['home', 'bill', 'transactions', 'account', 'installments', 'reserves'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  }

  const backup = useQuery({ queryKey: ['backup'], queryFn: () => getJson<{ lastComplete: string | null; rows: Record<string, number> | null }>('/api/backup') });
  const [saving, setSaving] = useState<string | null>(null);
  const [backupErr, setBackupErr] = useState(false);
  async function backupNow() {
    setBackupErr(false);
    try {
      // Um pedaço por chamada (limite do plano grátis), até terminar.
      for (let i = 0; i < 200; i++) {
        const st = await getJson<{ done: boolean; table: string | null; tablesDone: number; tablesTotal: number }>('/api/backup/step', { method: 'POST' });
        if (st.done) break;
        setSaving(`${st.tablesDone} de ${st.tablesTotal}`);
      }
    } catch {
      setBackupErr(true);
    }
    setSaving(null);
    await qc.invalidateQueries({ queryKey: ['backup'] });
  }
  const backupRows = backup.data?.rows ? Object.values(backup.data.rows).reduce((a, b) => a + b, 0) : null;

  const consent = conns.data?.map((c) => c.consent_expires_at).filter(Boolean).sort()[0];

  return (
    <>
      <Top
        back={
          <Link className="back" to="/mais">
            ‹ Mais
          </Link>
        }
        sub="bancos conectados e backup"
        title="Atualizar dados"
      />
      <main className="main">

        <div className="b-ttl">
          <h2>Bancos</h2>
          {consent ? <span>consentimento até {new Date(consent).toLocaleDateString('pt-BR')}</span> : null}
        </div>
        <section className="b-rows" aria-label="Bancos conectados" aria-live="polite">
          {conns.isPending && (
            <p className="help" style={{ padding: 16 }}>
              Carregando…
            </p>
          )}
          {conns.data?.map((c) => (
            <div key={c.id} className="b-r" style={{ cursor: 'default' }}>
              <Bk name={c.institution} />
              <span className="mid">
                <span className="t">{c.institution}</span>
                <span className={`s${c.status !== 'ok' ? ' neg' : ''}`}>
                  {running === c.institution ? 'atualizando…' : `atualizado ${quando(c.last_sync_at)}`}
                  {c.status !== 'ok' && ' · reconectar'}
                </span>
              </span>
              <span className="v">
                {c.transactions}
                <span style={{ display: 'block', font: '600 11px Nunito, sans-serif', color: 'var(--tx2)' }}>transações</span>
              </span>
            </div>
          ))}
        </section>

        <button className="btn btn-p" type="button" onClick={atualizarTudo} disabled={running !== null || !conns.data?.length}>
          <Icon name="sync" />
          {running ? ` Atualizando ${running}…` : ' Atualizar agora'}
        </button>
        {falhas.length > 0 && (
          <p className="alert err" role="alert">
            Não deu para atualizar: {falhas.join(', ')}. Tente de novo em alguns minutos.
          </p>
        )}
        <p className="help">O app também atualiza sozinho a cada 15 minutos, um banco por vez. O Meu Pluggy traz dado novo uma vez por dia.</p>

        <div className="b-ttl">
          <h2>Backup</h2>
        </div>
        <section className="b-rows" aria-label="Backup">
          <div className="b-r" style={{ cursor: 'default' }}>
            <span className="b-bk k-lav">
              <Icon name="check" />
            </span>
            <span className="mid">
              <span className="t">Último backup completo</span>
              <span className="s">{backupRows != null ? `${backupRows.toLocaleString('pt-BR')} linhas salvas` : 'toda semana, aos domingos'}</span>
            </span>
            <span className="v">
              {backup.data?.lastComplete
                ? new Date(`${backup.data.lastComplete}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
                : backup.isPending
                  ? '…'
                  : 'nenhum ainda'}
            </span>
          </div>
        </section>
        <button className="btn btn-o" type="button" onClick={backupNow} disabled={saving !== null}>
          {saving ? `Salvando… ${saving}` : 'Fazer backup agora'}
        </button>
        {backupErr && (
          <p className="alert err" role="alert">
            O backup parou no meio. Tente de novo: ele continua de onde parou.
          </p>
        )}
        <p className="help">Todo domingo o app salva uma cópia do banco inteiro (cadastros, edições, transações) no Cloudflare R2 e guarda as últimas 8 semanas.</p>
      </main>
    </>
  );
}

/** Aba Mais: só os atalhos (bancos e backup ficam em "Atualizar dados"). */
export function Banks() {
  return (
    <>
      <Top title="Mais" />
      <main className="main">
        <nav className="b-rows" aria-label="Outras telas">
          {(
            [
              ['/conta', 'Checklist de pagamentos', 'Faturas e contas fixas do mês', 'check'],
              ['/reservas', 'Saldos reservados', 'Areia, remédio, mercado', 'piggy'],
              ['/parcelamentos', 'Parcelamentos', 'Próximas faturas, corrigir e adicionar', 'layers'],
              ['/categorias', 'Categorias', 'Adicionar, renomear, cor e ordem', 'grid'],
              ['/renda-extra', 'Renda extra', 'Publis, UGC, afiliados e monetização', 'star'],
              ['/atualizar-dados', 'Atualizar dados', 'Bancos conectados e backup', 'sync'],
            ] as const
          ).map(([to, t, s, ic]) => (
            <Link key={to} className="b-r" to={to}>
              <span className="b-bk">
                <Icon name={ic} />
              </span>
              <span className="mid">
                <span className="t">{t}</span>
                <span className="s">{s}</span>
              </span>
              <span className="v mut">›</span>
            </Link>
          ))}
        </nav>
      </main>
    </>
  );
}
