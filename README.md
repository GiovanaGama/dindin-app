<p align="center">
  <img src="public/icons/icon-512.png" width="112" alt="dindin logo: a pink piggy bank">
</p>

<h1 align="center">dindin</h1>

<p align="center">
  <b>A personal finance app that does the boring part for me.</b><br>
  Card purchases from five Brazilian banks arrive on their own, grouped by the bill they'll be charged on.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB" alt="React 19">
  <img src="https://img.shields.io/badge/Cloudflare_Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers">
  <img src="https://img.shields.io/badge/D1_·_SQLite-003B57?logo=sqlite&logoColor=white" alt="Cloudflare D1 (SQLite)">
  <img src="https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white" alt="Hono">
  <img src="https://img.shields.io/badge/PWA-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/Open_Finance-Pluggy-A23A6B" alt="Open Finance via Pluggy">
</p>

<p align="center">
  <img src="docs/prints/inicio.png" width="160" alt="Home: how much is still left to spend on the cards this month">
  <img src="docs/prints/cartao.png" width="160" alt="Cards: purchases from five banks, grouped by bill due month">
  <img src="docs/prints/compra.png" width="160" alt="Shared purchase split by percentage between a couple">
  <img src="docs/prints/renda.png" width="160" alt="Income: what's left for the card bills and the month's payment checklist">
  <img src="docs/prints/caixinhas.png" width="160" alt="Savings boxes with automatic CDI-based yield">
</p>
<p align="center"><sub>Home · Cards · Shared purchase · Income · Savings boxes — sample data, interface in Brazilian Portuguese</sub></p>

> [!NOTE]
> This is a public portfolio copy. Personal data and identifiers were replaced by examples; the version I use runs from a private repository.

## Why

> *"I want AI to do my laundry and dishes so that I can do art and writing, not for AI to do my art and writing so that I can do my laundry and dishes."* — Joanna Maciejewska

I used to log every purchase from every credit card into a spreadsheet, by hand, every day. None of the finance apps I tried handled the way I actually think about money, so I built one. I used Claude to write the repetitive code while I decided how the app had to work.

## What it does

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Everything by bill due month</h3>
      A card purchase counts in the month the money actually leaves my account, following each card's closing and due dates. The home screen shows how much is still left to spend: <b>income − fixed bills − card bills − reserves</b>.
    </td>
    <td width="50%" valign="top">
      <h3>Five banks, one screen</h3>
      Purchases arrive automatically through Pluggy (Brazilian Open Finance), with a per-card filter, search across every month and a "Review" queue for anything without a category. Purchases in dollars or euros use the bank's converted amount and keep the original.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Shared expenses</h3>
      A purchase can be marked as shared with my partner, with a percentage split. For installment purchases, each month only counts that installment's share, including future ones, and the partner's share becomes money to be received.
    </td>
    <td valign="top">
      <h3>Reserves that discount themselves</h3>
      I set money aside for recurring but non-fixed spending, like groceries. When the purchase actually comes in, it's discounted from the reserve on its own.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Projected installments</h3>
      The app projects installments the bank hasn't posted yet, and lets me fix or add plans the bank doesn't show. The first installment absorbs leftover cents, the way banks do.
    </td>
    <td valign="top">
      <h3>Savings boxes that earn</h3>
      Balances are entered by hand and the yield is calculated daily from the Central Bank's DI rate, as a percentage of the CDI. A calculator splits any amount across the boxes.
    </td>
  </tr>
</table>

It's **read-only**: it never moves money.

<p align="center">
  <img src="docs/demo-cartao.gif" width="260" alt="Searching purchases and opening a dollar purchase converted to reais">
  &nbsp;&nbsp;
  <img src="docs/demo-casal.gif" width="260" alt="Marking a purchase as shared and changing the split to 60%">
</p>

## How it works

```mermaid
flowchart LR
  banks["5 banks"] -->|Open Finance| pluggy["Pluggy"]
  pluggy -->|signed webhook| worker
  cron["Cron · every 15 min"] --> worker
  bcb["Central Bank · DI rate"] --> worker
  subgraph cf["Cloudflare (free plan)"]
    access["Access · Google + passkey"] --> worker["Worker · Hono API"]
    worker <--> d1[("D1 · SQLite")]
    worker -->|weekly| r2[("R2 · backups")]
  end
  pwa["PWA on iPhone"] --> access
```

| Part | Choice |
| --- | --- |
| Screens | React 19 + Vite + TypeScript (PWA), TanStack Query |
| API, webhook and scheduled jobs | A single Cloudflare Worker with Hono |
| Database | Cloudflare D1 (SQLite) + Drizzle ORM, versioned migrations |
| Backup | Weekly database copy to Cloudflare R2, kept for 8 weeks |
| Sign-in | Cloudflare Access (Google with a passkey) |
| Banks | Pluggy (Open Finance) |
| DI rate | Brazilian Central Bank time series, with BrasilAPI as a fallback |

<details>
<summary><b>Project structure</b></summary>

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

Code comments are in Portuguese.
</details>

## Engineering notes

- **Built for the free plan.** Syncing runs every 15 minutes, one bank connection at a time, and backups run in chunks, to stay within 50 subrequests and 10 ms of CPU per run. A per-request cache keeps each screen to one round of queries.
- **Money in integer cents**, never floating point. Splits use the largest-remainder method so the parts always add up.
- **My edits survive syncing.** Category, name, corrected amount and shared splits are stored apart from what the bank sends, so a new sync never overwrites them.
- **Tested business rules.** Billing cycles, business days, installment projection, CDI yield and money math live in pure functions with unit tests (`npm test`).

## Security

Three layers, because the app holds financial data:

1. **The gate.** Cloudflare Access lets only one email through, with Google sign-in and a passkey.
2. **The badge check.** The Worker still verifies the Access token's signature on every API request and requires the allowed email, so a path that skips the gate is blocked too.
3. **The webhook.** The only route outside Access accepts Pluggy notifications only with their HMAC-SHA256 signature, compared in constant time within a 5-minute window. Even a valid notification only triggers a fresh read from Pluggy's API.

Secrets live only in the Worker's secrets and in a local `.dev.vars` that is never versioned.

## Run your own copy

```bash
npm install
npm test          # business rules
npm run dev       # app + local Worker
```

<details>
<summary><b>Deploying to Cloudflare</b></summary>

You need a Cloudflare account (Workers, D1, R2 and Access) and a Pluggy app.

1. Run `npx wrangler d1 create dindin` and put the `database_id` in `wrangler.jsonc`.
2. Create the R2 bucket `dindin-backups`.
3. Create the application in Cloudflare Access and fill in `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ALLOWED_EMAIL` in `wrangler.jsonc`. Leave only the `/webhooks/pluggy` route open (Bypass).
4. Run `npx wrangler secret put PLUGGY_CLIENT_ID` (and `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`).
5. Run `npm run db:migrate:remote` and `npm run deploy`.

For local development, copy `.dev.vars.example` to `.dev.vars`.
</details>
