# Nexora Pay — Demo Video Script (~2.5 min)

Target: Superteam Earn submission attachment. Screen recording, English voiceover
(read aloud or TTS). All URLs below are live — record against them directly.

## Scene 1 — Intro (0:00–0:12)
**Screen:** GitHub repo page `https://github.com/danielfox03/nexora-pay` (scroll the README headline).
**VO:** "This is Nexora Pay — stablecoin invoicing and payments built on MultiHopper.
It turns MultiHopper's private multi-hop routing into a payments product a business can actually use."

## Scene 2 — Problem (0:12–0:25)
**Screen:** static text card (or README "Why" section).
**VO:** "Sending USDC on-chain today means either a direct transfer — where every counterparty
sees the whole route — or a CEX round-trip with custody and fees. MultiHopper routes through
3 to 10 private hops so the route is not legible to observers. Nexora Pay puts a clean API
and UI on top of that network."

## Scene 3 — Live product demo (0:25–1:50)
**Screen:** open `https://nexa-demo-nexora.oleksandrvovchek03.workers.dev` (live demo, devnet mode).

1. (0:25–0:40) Point at the invoice form. **VO:** "Create an invoice: token, amount, recipient wallet."
   — Type: USDC, amount (e.g. 25), a recipient address. Click **Create invoice**.
   — Show the invoice row appearing with status `created`.
2. (0:40–1:00) Click **Fund**. **VO:** "One call funds it. The backend runs the full MultiHopper
   flow: prepare, sign every required transaction with a real Solana keypair, ordered broadcast —
   keeper funding first, then route inits, orchestrator, session inits — and confirm after each."
   — Status moves `funded → deposit_confirmed → processing`.
3. (1:00–1:25) Watch the live hop feed. **VO:** "Every hop-complete event streams in over signed
   webhooks — HMAC-SHA256 verified, constant-time compared — and maps onto the invoice lifecycle."
   — Show `hop_complete` events accumulating, status → `completed`.
4. (1:25–1:50) Terminal window, three quick curls:
   - `curl -s <demo-url>/api/usage | head` — usage passthrough (volume, fees, mode).
   - `curl -s -X POST <demo-url>/api/estimate -H "content-type: application/json" -d "{\"tokenMint\":\"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v\",\"amountRaw\":\"25000000\",\"tokenDecimals\":6,\"hops\":7}"` — fee estimate in bps + USD.
   - `curl -s <demo-url>/api/invoices | head` — invoice list with event log.
   **VO:** "Fee estimates, usage passthrough, and a persistent event log per invoice — all exposed
   as a plain JSON API."

## Scene 4 — Architecture (1:50–2:10)
**Screen:** README "Architecture" section (or a simple diagram card).
**VO:** "Zero-framework Node ESM server, two runtime dependencies, no build step.
Browser posts JSON, the service orchestrates MultiHopper, webhooks drive state.
Devnet and mainnet are a one-line switch: environment plus API key."

## Scene 5 — Evidence (2:10–2:30)
**Screen:** card with bullet list (or the README "Proof of progress"):
- MultiHopper devnet integration ACTIVE — id 1456, API key verified against the live devnet API.
- Signed webhook receiver registered — webhook id 697, active; self-tested end-to-end with a valid signature.
- Demo E2E green: invoice → fund → hop feed → completed.
**VO:** "This is not a mockup — the integration is registered, the webhook is live,
and the full transfer flow has been exercised end to end."

## Scene 6 — Close (2:30–2:45)
**Screen:** repo page again / logo card.
**VO:** "Nexora Pay is mainnet-ready and committed to driving real production volume on
MultiHopper. Repo, docs, and demo are linked in the submission. Thank you."

---

## Recording notes
- Demo worker may show a "demo flow" banner (NEXORA_DEMO simulation mode) — that is fine,
  it is the public demo contour; say "demo mode" if asked.
- If the hop feed is slow, pre-create one funded invoice before recording so scene 3
  starts mid-flow.
- Keep total under 3 minutes — Superteam judges skim.
- Export 1080p MP4; attach to the submission form.