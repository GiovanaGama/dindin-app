/**
 * Backup semanal do banco no R2 (bucket dindin-backups), guardando as últimas 8 semanas.
 *
 * Feito aos pedaços: cada execução salva um bloco de até 1.000 linhas de uma tabela. O plano
 * grátis dá 10 ms de processamento por execução, e a tabela de transações sozinha passa disso.
 * A rotina de 15 em 15 minutos avança um passo; aos domingos (ou se o último backup tiver
 * mais de 7 dias) ela começa um novo. O botão "Fazer backup agora" chama os passos em sequência.
 *
 * Arquivos: backups/AAAA-MM-DD/<tabela>.<bloco>.json, _progress.json e, no fim, manifest.json.
 */
import type { Env } from './env';

const CHUNK = 1000;
const KEEP_WEEKS = 8;
const ROOT = 'backups/';

type Progress = { tables: string[]; index: number; offset: number; rows: Record<string, number>; startedAt: string };
export type BackupStatus = { week: string; done: boolean; table: string | null; tablesDone: number; tablesTotal: number; lastComplete: string | null };

const brToday = (now: Date) => new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

/** Domingo da semana (data de Brasília): é o nome da pasta do backup. */
export function weekKey(now: Date): string {
  const d = new Date(`${brToday(now)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

async function readJson<T>(env: Env, key: string): Promise<T | null> {
  const o = await env.BACKUPS.get(key);
  return o ? ((await o.json()) as T) : null;
}

async function lastComplete(env: Env): Promise<string | null> {
  const list = await env.BACKUPS.list({ prefix: ROOT, delimiter: '/' });
  const weeks = list.delimitedPrefixes.map((p) => p.slice(ROOT.length, -1)).sort().reverse();
  for (const w of weeks) if (await env.BACKUPS.head(`${ROOT}${w}/manifest.json`)) return w;
  return null;
}

async function tablesToSave(env: Env): Promise<string[]> {
  const r = await env.DB.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`,
  ).all<{ name: string }>();
  return r.results.map((t) => t.name);
}

/**
 * Um passo do backup. `force` começa um backup desta semana mesmo fora de domingo.
 * Devolve onde parou; `done` = esta semana já tem backup completo.
 */
export async function backupStep(env: Env, now = new Date(), force = false): Promise<BackupStatus> {
  const week = weekKey(now);
  const base = `${ROOT}${week}/`;
  const last = await lastComplete(env);
  if (last === week) return { week, done: true, table: null, tablesDone: 0, tablesTotal: 0, lastComplete: last };

  let prog = await readJson<Progress>(env, `${base}_progress.json`);
  if (!prog) {
    const due = force || new Date(`${brToday(now)}T12:00:00Z`).getUTCDay() === 0 || !last || last < weekKey(new Date(now.getTime() - 7 * 86_400_000));
    if (!due) return { week, done: false, table: null, tablesDone: 0, tablesTotal: 0, lastComplete: last };
    prog = { tables: await tablesToSave(env), index: 0, offset: 0, rows: {}, startedAt: now.toISOString() };
  }

  const table = prog.tables[prog.index];
  if (table) {
    // Nome vem do sqlite_master (não do usuário); aspas duplas por segurança.
    const rows = await env.DB.prepare(`SELECT * FROM "${table.replace(/"/g, '')}" LIMIT ${CHUNK} OFFSET ${prog.offset}`).all();
    const n = rows.results.length;
    if (n > 0 || prog.offset === 0) {
      await env.BACKUPS.put(`${base}${table}.${prog.offset / CHUNK}.json`, JSON.stringify(rows.results), {
        httpMetadata: { contentType: 'application/json' },
      });
    }
    prog.rows[table] = (prog.rows[table] ?? 0) + n;
    if (n === CHUNK) prog.offset += CHUNK;
    else {
      prog.index++;
      prog.offset = 0;
    }
    await env.BACKUPS.put(`${base}_progress.json`, JSON.stringify(prog));
  }

  const done = prog.index >= prog.tables.length;
  if (done) {
    await env.BACKUPS.put(
      `${base}manifest.json`,
      JSON.stringify({ week, startedAt: prog.startedAt, finishedAt: now.toISOString(), rows: prog.rows }, null, 2),
      { httpMetadata: { contentType: 'application/json' } },
    );
    await prune(env);
  }
  return {
    week,
    done,
    table: done ? null : (prog.tables[prog.index] ?? null),
    tablesDone: prog.index,
    tablesTotal: prog.tables.length,
    lastComplete: done ? week : last,
  };
}

/** Apaga semanas além das 8 mais recentes. */
async function prune(env: Env) {
  const list = await env.BACKUPS.list({ prefix: ROOT, delimiter: '/' });
  const weeks = list.delimitedPrefixes.sort().reverse();
  for (const old of weeks.slice(KEEP_WEEKS)) {
    let cursor: string | undefined;
    do {
      const objs = await env.BACKUPS.list({ prefix: old, cursor });
      if (objs.objects.length) await env.BACKUPS.delete(objs.objects.map((o) => o.key));
      cursor = objs.truncated ? objs.cursor : undefined;
    } while (cursor);
  }
}

export async function backupInfo(env: Env): Promise<{ lastComplete: string | null; rows: Record<string, number> | null }> {
  const last = await lastComplete(env);
  const m = last ? await readJson<{ rows: Record<string, number> }>(env, `${ROOT}${last}/manifest.json`) : null;
  return { lastComplete: last, rows: m?.rows ?? null };
}
