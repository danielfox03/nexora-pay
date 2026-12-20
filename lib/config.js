// Zero-dep .env loader (reads .env.local, then process.env wins).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function loadEnvFile(file) {
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    return {};
  }
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const fileEnv = loadEnvFile(path.join(root, '.env.local'));
const get = (k, d = undefined) => (process.env[k] !== undefined ? process.env[k] : fileEnv[k] !== undefined ? fileEnv[k] : d);

export const config = {
  // MultiHopper
  mhEnv: get('MULTIHOPPER_ENV', 'devnet'),
  mhBaseUrl: get('MULTIHOPPER_BASE_URL', '').replace(/\/+$/, ''),
  mhApiKey: get('MULTIHOPPER_API_KEY', ''),
  mhIntegrationId: get('MULTIHOPPER_INTEGRATION_ID', ''),
  mhRewardsWallet: get('MULTIHOPPER_REWARDS_WALLET', ''),
  // Wallet
  walletPub: get('NEXORA_WALLET_PUB', ''),
  walletSecretB58: get('NEXORA_WALLET_SECRET_B58', ''),
  rpcUrl: get('SOLANA_RPC_URL', 'https://api.devnet.solana.com'),
  // Server
  port: Number(get('NEXORA_PORT', '8901')),
  host: get('NEXORA_HOST', '0.0.0.0'),
  demo: get('NEXORA_DEMO', '0') === '1',
  // Webhook
  webhookSecret: get('NEXORA_WEBHOOK_SECRET', ''),
  // Invoice persistence
  dataDir: get('NEXORA_DATA_DIR', path.join(root, 'data')),
};

export default config;
