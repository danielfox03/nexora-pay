# Superteam Earn — MultiHopper Build & Route Challenge — submission draft

> Status: DRAFT — ready to paste into the Superteam Earn form.
> Repo: https://github.com/danielfox03/nexora-pay (public, commit a2b6e79)

## Short description (form field: "What are you building?")

Nexora Pay — stablecoin payments and invoicing on MultiHopper. It turns
MultiHopper's private multi-hop routing (3–10 hops, USDC/USDT on Solana) into
a product businesses can actually use: create an invoice, fund it with one API
call, and track the full hop-by-hop lifecycle through signed webhooks.

## Full description (form field: "Tell us more")

Sending stablecoins on-chain is usually one of two bad options: a direct
transfer (every counterparty sees everything) or a CEX round-trip (custody and
fees). Nexora Pay routes payments through MultiHopper's private hop network so
the route is not legible to observers, and gives developers a clean API and UI
on top.

What is implemented (not a mockup):

- Backend: zero-framework Node ESM HTTP service. Invoice lifecycle
  (created → funded → deposit confirmed → processing → hops → completed),
  persistent event log per invoice.
- Full MultiHopper flow in production code: `POST /transfers` → `prepare` →
  sign every required transaction with a real Solana keypair → **ordered
  broadcast** (keeperFundingTx first, immediately confirm-broadcast with the
  keeperFundingSignature, then routeInitTxs in order, orchestratorInitTx,
  sessionInitTxs, each awaited for confirmation) → resumable (null/empty
  slots are skipped).
- Signed webhook receiver: verifies `x-multihopper-signature`
  (HMAC-SHA256 over the raw payload, constant-time compare) and maps
  `transfer.*` events onto invoice status. Registered on the live devnet
  integration (webhook id 697, active) and self-tested end-to-end through the
  public URL with a valid signature (verified=true).
- Fee estimates (`POST /api/estimate`, bps + USD), usage passthrough
  (`GET /api/usage`), devnet/mainnet switching (`mh_test_*` / `mh_live_*`).
- Frontend: vanilla JS single page — create invoice → fund → live hop feed.
  No build step, two runtime dependencies.

Proof of progress:

- MultiHopper devnet integration ACTIVE (id 1456), API key issued and
  verified against the live devnet API.
- Demo E2E green end-to-end (invoice → fund → hop feed → completed).
- Wallet signing self-test green (sign + verify roundtrip on a real keypair).
- Devnet E2E transfer (real quote → prepare → sign → broadcast → confirm) is
  the next step and is unblocked by a devnet airdrop.

Why we should be picked:

- We implemented the *full* API surface a real product needs — not just a
  quote call: ordered broadcast semantics, webhook verification, resumption,
  usage and fee data.
- It is deployable on day one: `npm install && node server.js`.
- We are committed to driving real mainnet volume: we have an operating
  outreach engine (16+ warm business leads with delivered SEO audits, a
  Telegram channel publishing the offer) and Nexora Pay's invoice flow is the
  payment rail we will offer them for stablecoin settlement.

## Links

- Repository: https://github.com/danielfox03/nexora-pay (public)
- Demo: https://nexa-demo-nexora.oleksandrvovchek03.workers.dev (live; devnet mode, demo flow)
- Demo video script: DEMO_VIDEO_SCRIPT.md in repo (record against live URLs above)
- Registered integration: MultiHopper devnet integration id 1456 (active), webhook id 697 (active)
- Transaction evidence: devnet E2E transfer signatures + hop feed screenshots (attach at submission)

## Traction / volume summary

- Devnet integration active since 25.12; demo E2E green (invoice → fund → hop feed → completed).
- Production (mainnet) volume: 0 — mainnet onboarding is the committed next step
  (outreach engine: 16+ warm business leads; invoice flow offered as settlement rail).

## Wallet (payout)

⚠️ PENDING OWNER CONFIRMATION — two candidates on record:
- DECISIONS.md (Superteam GO): Eh1J8Cv2tnTGvJbGVmYgfe1M6vYSnsp3pKi9htkPkCF8 + oleksandrvovchek03@gmail.com
- Old SUBMISSION draft: 5Lk3...KE7V
Do not paste either into the form until the owner confirms.
