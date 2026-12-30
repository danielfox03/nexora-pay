// Mainnet qualifying-volume runner: N transfers via the MultiHopper production API.
// Env: MULTIHOPPER_BASE_URL=https://multihopper.com/api/v1, MULTIHOPPER_API_KEY=mh_live_...,
//      SOLANA_RPC_URL=https://api.mainnet-beta.solana.com, NEXORA_WALLET_SECRET_B58=...
//      NEXORA_MH_RUNS (default 10), NEXORA_AMOUNT_TOKENS (default 100), NEXORA_TOKEN=USDC
// Recipients: hop-library wallets (non-circular), fallback NEXORA_RECIPIENT (comma-separated).
import { mh } from '../lib/mh.js';
import { loadWallet } from '../lib/wallet.js';
import { runTransferFlow } from '../lib/flow.js';
import config from '../lib/config.js';
import { Connection } from '@solana/web3.js';

const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

const MAINNET_TOKENS = {
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, symbol: 'USDC' },
  USDT: { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY1kvMc7Wjj3UjBq', decimals: 6, symbol: 'USDT' },
};

async function hopRecipients() {
  try {
    const res = await fetch(`${config.mhBaseUrl}/hop-library`, {
      headers: { 'x-api-key': config.mhApiKey, accept: 'application/json' },
    });
    if (!res.ok) return [];
    const j = await res.json();
    const arr = Array.isArray(j) ? j : j.hops || j.wallets || j.data || [];
    return arr.map((h) => (typeof h === 'string' ? h : h.wallet || h.address || h.pubkey)).filter(Boolean);
  } catch {
    return [];
  }
}

async function main() {
  const runs = Number(process.env.NEXORA_MH_RUNS || '10');
  const amountTokens = process.env.NEXORA_AMOUNT_TOKENS || '100';
  const tokenName = (process.env.NEXORA_TOKEN || 'USDC').toUpperCase();
  const tok = MAINNET_TOKENS[tokenName] || MAINNET_TOKENS.USDC;
  const amountRaw = String(Math.round(Number(amountTokens) * Math.pow(10, tok.decimals)));

  const wallet = await loadWallet();
  if (!wallet) { log('FATAL: no wallet secret'); process.exit(1); }
  log(`wallet: ${wallet.publicKey.toString()} env=${config.mhEnv} api=${config.mhBaseUrl}`);

  const conn = new Connection(config.rpcUrl, 'confirmed');
  const bal = Number(await conn.getBalance(wallet.publicKey));
  log(`SOL balance: ${(bal / 1e9).toFixed(4)}`);

  let recipients = await hopRecipients();
  const envRecips = (process.env.NEXORA_RECIPIENTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  recipients = recipients.concat(envRecips);
  if (!recipients.length && config.mhRewardsWallet) recipients = [config.mhRewardsWallet];
  if (!recipients.length) { log('FATAL: no recipients (hop-library empty, NEXORA_RECIPIENTS unset)'); process.exit(1); }
  log(`recipients pool: ${recipients.length}`);

  let done = 0, failed = 0;
  for (let i = 0; i < runs; i++) {
    const recipient = recipients[i % recipients.length];
    const externalId = 'nexora_mh_vol_' + Date.now().toString(36) + '_' + i;
    try {
      log(`--- run ${i + 1}/${runs}: ${amountTokens} ${tok.symbol} -> ${recipient.slice(0, 8)}… ---`);
      const created = await mh.create({
        tokenMint: tok.mint, amountRaw, amountTokens,
        tokenDecimals: tok.decimals, tokenSymbol: tok.symbol,
        sourceOwner: wallet.publicKey.toString(),
        recipientWallet: recipient, hops: 7, externalId,
      });
      await runTransferFlow({ transferId: created.id, keypair: wallet, log: (m) => log('flow: ' + m) });
      for (let s = 0; s < 12; s++) {
        const t = await mh.get(created.id);
        const st = t.status || t.state;
        if (st === 'completed' || st === 'failed') { log(`run ${i + 1}: ${st}`); break; }
        await new Promise((r) => setTimeout(r, 10000));
      }
      done++;
    } catch (e) {
      failed++;
      log(`run ${i + 1} FAILED: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }

  try { log('usage: ' + JSON.stringify(await mh.usage())); } catch (e) { log('usage failed: ' + e.message); }
  log(`DONE runs=${runs} ok=${done} failed=${failed}`);
}

main().catch((e) => { console.error('MAINNET VOLUME FAILED:', e); process.exit(1); });
