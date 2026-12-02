import { defineConfig } from 'drizzle-kit';

// Gera as migrações SQL em ./drizzle a partir de worker/db/schema.ts.
// Aplicar: npm run db:migrate:local (ou :remote)
export default defineConfig({
  dialect: 'sqlite',
  schema: './worker/db/schema.ts',
  out: './drizzle',
});
