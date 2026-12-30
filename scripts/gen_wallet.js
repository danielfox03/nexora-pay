// Generate a devnet Solana wallet for Nexora Pay.
// Saves secret key (base58) + public key to .env.local (gitignored).
// Uses the unit-tested codec from lib/base58.js (no local re-implementation).
import { Keypair } from '@solana/web3.js';
import fs from 'node:fs';
import path from 'node:path';
import { encodeB58 } from '../lib/base58.js';

const kp = await Keypair.generate();
const pub = kp.publicKey.toString();
const secretB58 = encodeB58(Uint8Array.from(kp.secretKey));

const dir = path.resolve('.');
const envFile = path.join(dir, '.env.local');
let env = '';
if (fs.existsSync(envFile)) env = fs.readFileSync(envFile, 'utf8');

const lines = [
  `NEXORA_WALLET_PUB=${pub}`,
  `NEXORA_WALLET_SECRET_B58=${secretB58}`,
];
// append only new keys if not present
const existing = new Set(env.split('\n').map((l) => l.split('=')[0]));
const toAdd = lines.filter((l) => !existing.has(l.split('=')[0]));
if (env && !env.endsWith('\n')) env += '\n';
env += toAdd.join('\n') + '\n';
fs.writeFileSync(envFile, env);

console.log('PUBLIC_KEY=' + pub);
console.log('SECRET_B58=' + secretB58);
console.log('saved to .env.local');
