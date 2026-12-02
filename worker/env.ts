/** Bindings e variáveis do Worker (ver wrangler.jsonc). */
export interface Env {
  DB: D1Database;
  /** Backups semanais do banco (R2). */
  BACKUPS: R2Bucket;
  ASSETS: Fetcher;

  // vars (públicas)
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ALLOWED_EMAIL: string;

  // secrets (npx wrangler secret put NOME)
  PLUGGY_CLIENT_ID?: string;
  PLUGGY_CLIENT_SECRET?: string;
  PLUGGY_WEBHOOK_SECRET?: string;

  // só em desenvolvimento local (.dev.vars)
  DEV_BYPASS_ACCESS?: string;
}

export type AppContext = { Bindings: Env; Variables: { email: string } };
