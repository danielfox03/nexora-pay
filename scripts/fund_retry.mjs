// Poll Alchemy requestAirdrop every 60s until SOLANA_DEVNET is enabled and the drop lands.
// Usage: node scripts/fund_retry.mjs [maxMinutes]
import { readFileSync } from 'node:fs';

const WALLET = '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS';
const MAX_MIN = Number(process.argv[2] || 30);
const DEADLINE = Date.now() + MAX_MIN * 60_000;

const key = (readFileSync('E:\\Qwen_Architect_Arena\\workspace\\Huihui\\defi-app\\.env', 'utf8')
  .match(/^ALCHEMY_API_KEY=(.+)$/m) || [])[1]?.trim();
if (!key) { console.log('NO KEY'); process.exit(1); }
console.log(`fund_retry: wallet=${WALLET} max=${MAX_MIN}min key=${key.slice(0, 14)}…`);

async function airdrop() {
  // requestAirdrop is a JSON-RPC method on the devnet RPC endpoint (Alchemy docs).
  const r = await fetch(`https://solana-devnet.g.alchemy.com/v2/${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [WALLET, 1000000000] }),
  });
  const t = await r.text();
  return { status: r.status, text: t.slice(0, 400) };
}

async function balance() {
  try {
    const r = await fetch('https://api.devnet.solana.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [WALLET] }),
    });
    const j = await r.json();
    return j.result ? j.result.value / 1e9 : null;
  } catch { return null; }
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
let last403 = false;

for (;;) {
  if (Date.now() > DEADLINE) { console.log('fund_retry: TIMEOUT'); process.exit(2); }
  let a;
  try { a = await airdrop(); } catch (e) { console.log('airdrop ERR', e.message); a = null; }
  const bal = await balance();
  if (a && a.status === 403) {
    if (!last403) console.log('still 403 (SOLANA_DEVNET not enabled), balance SOL:', bal, '— retrying in 60s');
    last403 = true;
  } else {
    last403 = false;
    console.log(`airdrop -> ${a?.status} ${a?.text || 'ERR'} | balance SOL: ${bal}`);
    if (a && a.status === 200 && /"result":"[1-9A-HJ-NP-Za-km-z]{20,}/.test(a.text)) {
      console.log('AIRDROP_REQUESTED — waiting for it to land…');
      for (let i = 0; i < 30; i++) {
        await sleep(10_000);
        const b = await balance();
        console.log(`  poll ${i + 1}: balance SOL = ${b}`);
        if (b !== null && b > 0) { console.log(`FUND_OK balance=${b} SOL`); process.exit(0); }
      }
      console.log('AIRDROP_REQUESTED but balance not yet > 0 after 5min');
      process.exit(3);
    }
    if (a && a.status === 200) { console.log('AIRDROP_200 (checking balance loop…)'); }
  }
  if (bal !== null && bal > 0) { console.log(`FUND_OK balance=${bal} SOL`); process.exit(0); }
  await sleep(60_000);
}
