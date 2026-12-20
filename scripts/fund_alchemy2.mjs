// Fund devnet wallet via Alchemy requestAirdrop (g.alchemy.com, key in URL path).
import { readFileSync } from 'node:fs';

const WALLET = process.env.NEXORA_FUND_WALLET || '2rxgZQQ8FJhyjkfZiVBFDSd7d3ACCazrjqv2iM5FijsS';
const AMOUNT = Number(process.env.NEXORA_FUND_AMOUNT || 1);

const envPath = 'E:\\Qwen_Architect_Arena\\workspace\\Huihui\\defi-app\\.env';
const key = (readFileSync(envPath, 'utf8').match(/^ALCHEMY_API_KEY=(.+)$/m) || [])[1]?.trim();
if (!key) { console.log('NO KEY'); process.exit(1); }
console.log('key prefix:', key.slice(0, 14) + '…', 'wallet:', WALLET, 'amount:', AMOUNT);

const urls = [
  `https://solana-devnet.g.alchemy.com/v2/${key}/requestAirdrop`,
  `https://solana-devnet.g.alchemy.com/v2/${key}`,
];

for (const url of urls) {
  for (const body of [{ publicKey: WALLET, amount: AMOUNT }, { pubkey: WALLET, amount: AMOUNT }]) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const t = (await r.text()).slice(0, 400);
      console.log('POST', url.replace(key, 'KEY'), JSON.stringify(body).slice(0, 70), '->', r.status, t);
      if (r.ok && /signature|sig/i.test(t)) { console.log('AIRDROP_REQUESTED'); process.exit(0); }
    } catch (e) {
      console.log('ERR', url.replace(key, 'KEY'), e.message);
    }
  }
}
console.log('DONE (no ok)');
process.exit(0);
