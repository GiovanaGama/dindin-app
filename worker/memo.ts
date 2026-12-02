/**
 * Cache por requisição: a mesma consulta (ex.: valores por mês, faturas, reservas) roda uma vez só
 * mesmo quando várias partes da tela pedem. Cada requisição da API ganha um Map novo (index.ts),
 * então nada fica guardado de uma requisição para outra. Fora da API (cron) não há cache.
 */
import type { Env } from './env';

type WithMemo = Env & { __memo?: Map<string, Promise<unknown>> };

export function withMemo(env: Env): Env {
  return Object.create(env, { __memo: { value: new Map(), enumerable: false } }) as Env;
}

export function memo<T>(env: Env, key: string, fn: () => Promise<T>): Promise<T> {
  const m = (env as WithMemo).__memo;
  if (!m) return fn();
  let p = m.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn();
    m.set(key, p);
    // Se falhar, não guarda o erro: a próxima chamada tenta de novo.
    p.catch(() => m.delete(key));
  }
  return p;
}
