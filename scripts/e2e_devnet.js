// Devnet E2E: estimate → create → prepare → sign → broadcast → confirm → status.
// Usage: NEXORA_AMOUNT_TOKENS=0.05 NEXORA_TOKEN=USDC node scripts/e2e_devnet.js
// Uses MULTIHOPPER_* + NEXORA_WALLET_* from .env.local / process.env.
import { mh } from '../lib/mh.js';
import { loadWallet } from '../lib/wallet.js';
import { runTransferFlow } from '../lib/flow.js';
import config from '../lib/config.js';
import { Connection } from '@solana/web3.js';

const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

// Devnet tokens
const TOKENS = {
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, symbol: 'USDC' },
  USDT: { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY1kvMc7Wjj3UjBq', decimals: 6, symbol: 'USDT' },
  SOL: { mint: 'So11111111111111111111111111111111111111112', decimals: 9, symbol: 'wSOL' },
};

async function main() {
  const tokenName = (process.env.NEXORA_TOKEN || 'USDC').toUpperCase();
  const tok = TOKENS[tokenName] || TOKENS.USDC;
  const amountTokens = process.env.NEXORA_AMOUNT_TOKENS || '0.05';
  const amountRaw = String(Math.round(Number(amountTokens) * Math.pow(10, tok.decimals)));
  const recipient = process.env.NEXORA_RECIPIENT || config.mhRewardsWallet;
  if (!recipient) {
    log('FATAL: no recipient — set NEXORA_RECIPIENT or MULTIHOPPER_REWARDS_WALLET');
    process.exit(1);
  }

  const wallet = await loadWallet();
  if (!wallet) {
    log('FATAL: no wallet secret (NEXORA_WALLET_SECRET_B58)');
    process.exit(1);
  }
  log(`wallet: ${wallet.publicKey.toString()}`);

  const conn = new Connection(config.rpcUrl, 'confirmed');
  const bal = Number(await conn.getBalance(wallet.publicKey));
  log(`wallet SOL balance: ${bal / 1e9}`);
  if (bal < 2000000) {
    log('WARN: balance < 0.002 SOL — funding tx may fail (need rent + fees)');
  }

  log(`--- 1. estimate (${amountTokens} ${tok.symbol}) ---`);
  let estimate = null;
  try {
    estimate = await mh.estimate({
      tokenMint: tok.mint,
      amountRaw,
      tokenDecimals: tok.decimals,
      hops: 7,
    });
    log('estimate: ' + JSON.stringify(estimate));
  } catch (e) {
    log('estimate failed (non-fatal): ' + e.message);
  }

  log('--- 2. create transfer ---');
  const externalId = 'nexora_e2e_' + Date.now().toString(36);
  const created = await mh.create({
    tokenMint: tok.mint,
    amountRaw,
    amountTokens,
    tokenDecimals: tok.decimals,
    tokenSymbol: tok.symbol,
    sourceOwner: wallet.publicKey.toString(),
    recipientWallet: recipient,
    hops: 7,
    externalId,
  });
  log('created: id=' + created.id + ' status=' + created.status + ' externalId=' + externalId);

  log('--- 3. fund (prepare + sign + broadcast + confirm) ---');
  const out = await runTransferFlow({
    transferId: created.id,
    keypair: wallet,
    log: (m) => log('flow: ' + m),
  });
  log('flow result: ' + JSON.stringify(out.resume || {}));

  log('--- 4. status ---');
  for (let i = 0; i < 6; i++) {
    const t = await mh.get(created.id);
    log(`status[${i}]: ${t.status || t.state || JSON.stringify(t).slice(0, 200)}`);
    if (t.status === 'completed' || t.status === 'failed') break;
    await new Promise((r) => setTimeout(r, 5000));
  }

  log('--- 5. usage ---');
  try {
    log(JSON.stringify(await mh.usage()));
  } catch (e) {
    log('usage failed: ' + e.message);
  }

  log('E2E DONE');
}

main().catch((e) => {
  console.error('E2E FAILED:', e);
  process.exit(1);
});
