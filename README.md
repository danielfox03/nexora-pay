# Nexora Pay

**Stablecoin payments & invoicing on [MultiHopper](https://multihopper.com) — private multi-hop routing for USDC / USDT on Solana.**

Nexora Pay turns MultiHopper's private routing network into a simple payments product: create an invoice, fund it with one API call, and track the full hop-by-hop lifecycle via signed webhooks.

Built for the [Superteam Earn — MultiHopper Build & Route Challenge](https://earn.superteam.fun).

## Why

Sending stablecoins on-chain is usually one of two bad options: a direct transfer (one counterparty sees everything) or a CEX round-trip (custody + fees). MultiHopper routes payments through a sequence of private hops (3–10), so the route is not legible to observers. Nexora Pay gives developers and small businesses a clean API + UI on top of that network.

## Features

- **Invoices** — create a payment request (token mint, amount, recipient) and get a tracked, event-logged record.
- **One-call funding** — `POST /api/invoices/:id/fund` runs the full MultiHopper flow: `prepare` → sign all required txs → ordered broadcast (keeper funding first, then route inits, orchestrator init, session inits) → `confirm-broadcast` after each confirmation. Resumable: null/empty tx slots are skipped.
- **Fee estimates** — `POST /api/estimate` (bps + USD equivalent, test/live mode).
- **Signed webhooks** — `POST /api/webhook` verifies `x-multihopper-signature` (HMAC-SHA256 over the raw payload, constant-time compare) and maps `transfer.*` events to invoice status (`deposit_confirmed → processing → hop_complete×N → completed`).
- **Live status enrichment** — `GET /api/invoices/:id` refreshes the transfer state from MultiHopper on read.
- **Usage passthrough** — `GET /api/usage` (volume, fees, test/live mode).
- **Frontend** — vanilla JS single page (no build step): create invoice → fund → live event feed.
- **Zero framework** — Node ESM `http` server, two runtime deps (`@solana/web3.js`, `base64-js`).
- **Devnet & mainnet ready** — switch `MULTIHOPPER_ENV` + API key (`mh_test_*` / `mh_live_*`).

## Quickstart

```bash
npm install
cp .env.local.example .env.local   # fill in (see table below)
node server.js                     # http://localhost:8901
```

Open <http://localhost:8901> — create a USDC invoice, fund it, watch the hop feed.

### Environment

| Variable | Description |
|---|---|
| `MULTIHOPPER_ENV` | `devnet` or `mainnet` |
| `MULTIHOPPER_BASE_URL` | e.g. `https://devnet.multihopper.com/api/v1` |
| `MULTIHOPPER_API_KEY` | `mh_test_*` (devnet) / `mh_live_*` (mainnet) |
| `MULTIHOPPER_INTEGRATION_ID` | your integration id |
| `MULTIHOPPER_REWARDS_WALLET` | your MultiHopper rewards wallet |
| `NEXORA_WALLET_SECRET_B58` | base58 secret of the paying wallet (source of funds) |
| `NEXORA_WEBHOOK_SECRET` | webhook endpoint secret (HMAC verification) |
| `NEXORA_PORT` | HTTP port (default 8901) |
| `NEXORA_DEMO` | `1` = simulate the transfer flow (no MultiHopper calls) |
| `SOLANA_RPC_URL` | Solana RPC for signing/balance reads (default public devnet) |

### API

| Method & path | Description |
|---|---|
| `GET /health` | service status, env, wallet |
| `GET /api/config` | safe config subset |
| `POST /api/estimate` | fee estimate (`tokenMint`, `amountRaw`, `tokenDecimals`, `hops`) |
| `POST /api/invoices` | create invoice + MultiHopper transfer (`tokenMint`, `amountRaw`, `amountTokens`, `recipientWallet`) |
| `POST /api/invoices/:id/fund` | prepare → sign → broadcast → confirm |
| `GET /api/invoices` | list invoices |
| `GET /api/invoices/:id` | invoice + live MultiHopper transfer state |
| `POST /api/webhook` | MultiHopper webhook receiver (HMAC-verified) |
| `GET /api/usage` | MultiHopper usage passthrough |

## Tests

```bash
npm test
```

19 unit tests (Node's built-in `node:test`, zero new dependencies): base58 codec
(cross-checked against the independent `bs58` package), wallet secret layouts
(64-byte `[seed|pubkey]` and 65-byte `[seed|x|flag]`), webhook HMAC signature
verification, and prepared-tx bundle extraction (both payload shapes from the
MultiHopper docs, plus null-safety).

## Scripts

| Script | Purpose |
|---|---|
| `scripts/e2e_devnet.js` | full devnet E2E: quote → create → prepare → sign → ordered broadcast → confirm |
| `scripts/mainnet_volume.js` | mainnet qualifying-volume runner: N transfers via the production API |
| `scripts/mh_signup.js` | MultiHopper Solana-wallet registration (login → startSignup → sign → confirmRegistration) |
| `scripts/mh_signup_evm.js` | MultiHopper EVM registration via SIWE login (`auth.verifyEvmSignature` + `integrations.signupEvm`) |
| `scripts/mh_get_keys.js` | retrieve live/test API keys for an existing integration (`integrations.me` + `createApiKey`) |
| `scripts/test_sign.js` | wallet signing self-test (sign + verify roundtrip) |
| `scripts/check_balances.js` | devnet balance check for configured wallets |
| `scripts/gen_wallet.js` | generate a new wallet (base58 secret + pubkey) |

## Architecture

```
Browser (public/)
   │  JSON
   ▼
server.js  (Node ESM http, :8901)
   ├── lib/config.js   .env.local loader
   ├── lib/wallet.js   base58 secret → Keypair (64/65-byte layouts), sign
   ├── lib/mh.js       MultiHopper REST client (x-api-key)
   ├── lib/flow.js     prepare → sign → ordered broadcast → confirm-broadcast
   ├── lib/store.js    invoice + event log persistence (JSON)
   └── lib/base58.js   base58 codec
```

Broadcast order (resumable): `keeperFundingTx` first (immediately `confirm-broadcast` with `keeperFundingSignature`), then `routeInitTxs` in order, `orchestratorInitTx`, then `sessionInitTxs` — each awaited for confirmation before the next.

## Challenge

Built for the **MultiHopper Build & Route Challenge** (Superteam Earn, deadline 2027-01-11): a Solana product on the MultiHopper API with frontend, backend and blockchain flow, real users and mainnet volume.

## License

MIT
