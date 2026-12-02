# dindin

A custom-built personal finance app that brings credit cards from five banks, monthly bills and savings boxes into one place. It's an iPhone PWA for personal use, and it's **read-only**: it never moves money.

> This is a public portfolio copy, with personal data and identifiers replaced by examples. The version in use runs from a private repository. The app's interface is in Brazilian Portuguese.

<p align="center">
  <img src="docs/prints/inicio.png" width="180" alt="Home: how much is still left to spend on the cards this month">
  <img src="docs/prints/cartao.png" width="180" alt="Cards: purchases from five banks, grouped by bill due month">
  <img src="docs/prints/compra.png" width="180" alt="Shared purchase split by percentage between a couple">
  <img src="docs/prints/renda.png" width="180" alt="Income: what's left for the card bills and the month's payment checklist">
  <img src="docs/prints/caixinhas.png" width="180" alt="Savings boxes with automatic CDI-based yield">
</p>
<p align="center"><sub>Home · Cards · Shared purchase · Income · Savings boxes (sample data)</sub></p>

## What makes it different

- **Everything by bill due month.** A card purchase counts in the month the money actually leaves your account, not the month you bought it. The home screen shows how much is still left to spend: income − fixed bills − card bills − reserves.
- **Five banks, one screen.** Purchases arrive automatically through Pluggy (Brazilian Open Finance), with a per-card filter, search across all months and a "Review" queue for anything without a category.
- **Shared purchases.** A purchase can be marked as shared with a partner, with a percentage for each person. For installment purchases, each month counts only that installment's share, including projected ones, and the partner's share becomes money to be received.
- **Projected installments.** The app projects installments the bank hasn't posted yet, and lets you fix or add installment plans the bank doesn't show. The first installment absorbs the leftover cents, the way banks do.
- **Foreign currency.** Purchases in dollars or euros use the amount in reais that the bank converted, and keep the original amount.
- **Savings boxes that earn.** Balances are entered by hand and the yield is calculated automatically from the Central Bank's DI rate, as a percentage of the CDI. A calculator splits any amount across the boxes.
- **No automation on the bank account.** The payment checklist is ticked by you, and side income (sponsored posts, UGC, affiliates) lives in a separate history that doesn't count toward the totals.
- **The additional card doesn't exist.** Purchases on a family member's additional card are removed from every list and from the bill, which shows only your share.

## Architecture

| Part | Choice |
| --- | --- |
| Screens | React 19 + Vite + TypeScript (PWA), TanStack Query |
| API, webhook and scheduled jobs | A single Cloudflare Worker with Hono |
| Database | Cloudflare D1 (SQLite) + Drizzle ORM, versioned migrations |
| Backup | Weekly database copy to Cloudflare R2, kept for 8 weeks |
| Sign-in | Cloudflare Access (Google with a passkey) |
| Banks | Pluggy (Open Finance) |
| DI rate | Brazilian Central Bank time-series API (SGS 12) |

```
shared/        pure business rules + tests (billing cycle, business days, installments, CDI, money)
worker/        API (Hono), Pluggy sync, security, database schema
  security/    Access, webhook signature, headers
  sync/        transaction mapping and projected installments
  db/          schema.ts (Drizzle)
drizzle/       SQL migrations
src/           React screens
scripts/       explorar-pluggy.ts (initial data exploration, runs locally)
```

Decisions worth highlighting:

- **Cloudflare's free plan.** Syncing runs every 15 minutes, one bank connection at a time, and the backup runs in chunks, to stay within the limit of 50 subrequests and 10 ms of CPU per run. In the API, a per-request cache avoids repeated queries for the same screen.
- **Money in integer cents**, never floating point. Splits use the largest-remainder method so the parts always add up.
- **Your edits are never undone by syncing**: category, name, corrected amount and shared purchases are stored separately from what the bank sends.

## Security

Three layers, because the app holds financial data:

1. **The gate:** Cloudflare Access lets only one email through, with Google sign-in and a passkey.
2. **The badge check:** even so, the Worker verifies the signature of the Access token on every API request and requires the allowed email. Any path that bypasses the gate is blocked too.
3. **The webhook:** the only route outside Access receives notifications from Pluggy and requires their HMAC-SHA256 signature, with constant-time comparison and a 5-minute window. Even a valid notification only triggers a fresh read from Pluggy's API.

Secrets (Pluggy keys, webhook secret) live only in the Worker's secrets and in the local `.dev.vars`, which is not versioned.

## Run your own copy

```powershell
npm install
npm test                 # business rules
npm run dev              # app + local Worker
```

To deploy it you need a Cloudflare account (Workers, D1, R2 and Access) and a Pluggy app:

1. Run `npx wrangler d1 create dindin` and put the `database_id` in `wrangler.jsonc`.
2. Create the R2 bucket `dindin-backups`.
3. Create the application in Cloudflare Access and fill in `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ALLOWED_EMAIL` in `wrangler.jsonc`. Leave only the `/webhooks/pluggy` route open (Bypass).
4. Run `npx wrangler secret put PLUGGY_CLIENT_ID` (and `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`).
5. Run `npm run db:migrate:remote` and `npm run deploy`.

For local development, copy `.dev.vars.example` to `.dev.vars`.
