// Wallet loader for @solana/web3.js v3 (async Keypair).
import { Keypair } from '@solana/web3.js';
import { decodeB58 } from './base58.js';
import config from './config.js';

let cached = null;

/**
 * Load the backend signer keypair from NEXORA_WALLET_SECRET_B58 (base58).
 *
 * Two on-disk layouts are accepted:
 *   - 64 bytes: standard Solana [seed(32) | pubkey(32)]  -> Keypair.fromSecretKey
 *   - 65 bytes: extended [seed(32) | x(32) | flag(1)]    -> Keypair.fromSeed(bytes[0:32])
 *
 * Returns null when no secret is configured.
 */
export async function loadWallet() {
  if (cached) return cached;
  if (!config.walletSecretB58) return null;
  const bytes = decodeB58(config.walletSecretB58);

  let kp;
  if (bytes.length === 64) {
    kp = await Keypair.fromSecretKey(bytes);
  } else if (bytes.length === 65) {
    // Extended format: the ed25519 seed is the first 32 bytes.
    kp = await Keypair.fromSeed(bytes.slice(0, 32));
  } else {
    throw new Error(`wallet secret must decode to 64 or 65 bytes, got ${bytes.length}`);
  }

  if (config.walletPub) {
    const derived = kp.publicKey.toString();
    if (derived !== config.walletPub) {
      // Soft check only — the configured pubkey can be stale. Warn, don't fail,
      // so a correct secret still loads even if NEXORA_WALLET_PUB lags behind.
      console.warn(
        `[wallet] derived pubkey ${derived} != configured ${config.walletPub} (using derived)`
      );
    }
  }
  cached = kp;
  return kp;
}

export async function walletAddress() {
  const w = await loadWallet();
  return w ? w.publicKey.toString() : null;
}
