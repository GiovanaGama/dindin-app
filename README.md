# dindin

App de finanças pessoais feito sob medida: junta os cartões de cinco bancos, as contas do mês e as caixinhas num lugar só. É um PWA para iPhone, de uso pessoal, e **só lê**: nunca movimenta dinheiro.

> Esta é uma cópia pública para portfólio, com dados e identificadores trocados por exemplos. A versão em uso roda num repositório privado.

<p align="center">
  <img src="docs/prints/inicio.png" width="180" alt="Início: quanto ainda dá para gastar no cartão no mês">
  <img src="docs/prints/cartao.png" width="180" alt="Cartão: compras dos cinco bancos pelo mês do vencimento">
  <img src="docs/prints/compra.png" width="180" alt="Compra do casal dividida por porcentagem">
  <img src="docs/prints/renda.png" width="180" alt="Renda: sobra para o cartão e checklist do mês">
  <img src="docs/prints/caixinhas.png" width="180" alt="Caixinhas com rendimento automático pelo CDI">
</p>
<p align="center"><sub>Início · Cartão · Compra do casal · Renda · Caixinhas (dados de exemplo)</sub></p>

## O que ele faz de diferente

- **Tudo pelo mês em que a fatura vence.** O cartão conta no mês em que o dinheiro sai de verdade, não no mês da compra. O Início mostra quanto ainda dá para gastar: renda − contas fixas − faturas − reservas.
- **Cinco bancos numa tela.** As compras chegam sozinhas pela Pluggy (Open Finance), com filtro por cartão, busca em todos os meses e fila de "Revisar" para o que veio sem categoria.
- **Compras do casal.** Uma compra pode ser marcada como do casal, com a porcentagem de cada um. Numa compra parcelada, cada mês conta só a parte daquela parcela, inclusive as previstas, e a parte do outro vira valor a receber.
- **Parcelas previstas.** O app projeta as parcelas que o banco ainda não lançou e permite corrigir ou cadastrar parcelamentos que o banco não mostra. A 1ª parcela leva a diferença dos centavos, como os bancos fazem.
- **Moeda estrangeira.** Compra em dólar ou euro usa o valor em reais que o banco converteu e guarda o original.
- **Caixinhas que rendem.** O saldo é lançado à mão e o rendimento é calculado sozinho pela taxa DI do Banco Central, em % do CDI. Uma calculadora divide qualquer valor entre as caixinhas.
- **Sem automação na conta.** O checklist de pagamentos é marcado por você; renda extra (publis, UGC, afiliados) fica num histórico à parte e não entra nos totais.
- **Cartão adicional não existe.** Compras do adicional saem de todas as listas e da fatura, que mostra só a sua parte.

## Arquitetura

| Parte | Escolha |
| --- | --- |
| Telas | React 19 + Vite + TypeScript (PWA), TanStack Query |
| API, webhook e rotinas | Um Cloudflare Worker com Hono |
| Banco | Cloudflare D1 (SQLite) + Drizzle ORM, migrações versionadas |
| Backup | Cópia semanal do banco no Cloudflare R2, guarda 8 semanas |
| Login | Cloudflare Access (Google com passkey) |
| Bancos | Pluggy (Open Finance) |
| Taxa DI | API de séries do Banco Central (SGS 12) |

```
shared/        regras de negócio puras + testes (ciclo de fatura, dia útil, parcelas, CDI, dinheiro)
worker/        API (Hono), sincronização com a Pluggy, segurança, esquema do banco
  security/    Access, assinatura do webhook, cabeçalhos
  sync/        mapeamento das transações e parcelas previstas
  db/          schema.ts (Drizzle)
drizzle/       migrações SQL
src/           telas React
scripts/       explorar-pluggy.ts (exploração inicial dos dados, roda local)
```

Decisões que valem destacar:

- **Plano grátis da Cloudflare.** A sincronização roda a cada 15 minutos, uma conexão por vez, e o backup vai em pedaços, para caber no limite de 50 sub-requisições e 10 ms de CPU por execução. Na API, um cache por requisição evita consultas repetidas na mesma tela.
- **Dinheiro em centavos inteiros**, nunca em ponto flutuante. Divisões usam o método do maior resto para a soma sempre fechar.
- **Edições suas nunca são desfeitas pela sincronização**: categoria, nome, valor corrigido e compra do casal ficam guardados à parte do que o banco manda.

## Segurança

Três camadas, porque o app guarda dados financeiros:

1. **Portaria:** o Cloudflare Access só deixa passar um e-mail, com login Google e passkey.
2. **Crachá:** mesmo assim, o Worker confere a assinatura do token do Access em toda requisição da API e exige o e-mail permitido. Um caminho que contorne a portaria também é barrado.
3. **Webhook:** a única rota fora do Access recebe avisos da Pluggy e exige a assinatura HMAC-SHA256 deles, com comparação em tempo constante e janela de 5 minutos. Mesmo um aviso válido só dispara uma nova leitura na API da Pluggy.

Segredos (chaves da Pluggy, segredo do webhook) ficam só nos segredos do Worker e no `.dev.vars` local, que não é versionado.

## Rodar a sua cópia

```powershell
npm install
npm test                 # regras de negócio
npm run dev              # app + Worker local
```

Para colocar no ar você precisa de uma conta Cloudflare (Workers, D1, R2 e Access) e de um app na Pluggy:

1. `npx wrangler d1 create dindin` e coloque o `database_id` em `wrangler.jsonc`.
2. Crie o bucket R2 `dindin-backups`.
3. Crie a aplicação no Cloudflare Access e preencha `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` e `ALLOWED_EMAIL` em `wrangler.jsonc`. Libere só a rota `/webhooks/pluggy` (Bypass).
4. `npx wrangler secret put PLUGGY_CLIENT_ID` (e `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`).
5. `npm run db:migrate:remote` e `npm run deploy`.

Para desenvolver local, copie `.dev.vars.example` para `.dev.vars`.
