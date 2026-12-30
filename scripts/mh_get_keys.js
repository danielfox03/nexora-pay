// Fetch MultiHopper integration API keys for the persisted EVM identity.
// Reuses the SIWE login flow from mh_signup_evm.js, then lists integrations.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

const TRPC = process.env.MH_TRPC_BASE || 'https://multihopper.com/trpc';
const DOMAIN = 'multihopper.com';
const URI = 'https://multihopper.com';
const STATEMENT = 'Sign in to the developer dashboard. This is not a transaction and costs no gas.';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ID_FILE = join(ROOT, '.evm_identity.json');

function toChecksum(address) {
  const lower = address.slice(2).toLowerCase();
  const hash = Buffer.from(keccak_256(Buffer.from(lower, 'utf8'))).toString('hex');
  let out = '0x';
  for (let i = 0; i < lower.length; i++) {
    out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  }
  return out;
}

function personalSignHex(secretHex, message) {
  const secret = Buffer.from(secretHex, 'hex');
  const prefix = Buffer.from(`\u0019Ethereum Signed Message:\n${message.length}${message}`, 'utf8');
  const sig = secp256k1.sign(keccak_256(prefix), secret);
  const rr = Buffer.from(sig.r.toString(16).padStart(64, '0'), 'hex');
  const ss = Buffer.from(sig.s.toString(16).padStart(64, '0'), 'hex');
  return '0x' + Buffer.concat([rr, ss, Buffer.from([27 + sig.recovery])]).toString('hex');
}

async function call(procedure, input, token) {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const opts = { method: input === undefined ? 'GET' : 'POST', headers };
  if (input !== undefined) opts.body = JSON.stringify(input);
  const res = await fetch(`${TRPC}/${procedure}`, opts);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok || json.error) {
    throw new Error(`${procedure} -> HTTP ${res.status}: ${JSON.stringify(json.error || json).slice(0, 900)}`);
  }
  return json.result?.data;
}

async function main() {
  const id = JSON.parse(readFileSync(ID_FILE, 'utf8'));
  const address = toChecksum(id.address);
  const { nonce } = await call('auth.createMessage', {});
  const message = [
    `${DOMAIN} wants you to sign in with your Ethereum account:`,
    address, '', STATEMENT, '',
    `URI: ${URI}`, 'Version: 1', 'Chain ID: 1', `Nonce: ${nonce}`,
    `Issued At: ${new Date().toISOString()}`,
    `Expiration Time: ${new Date(Date.now() + 10 * 60 * 1000).toISOString()}`,
  ].join('\n');
  const signature = personalSignHex(id.secretHex, message);
  const { token } = await call('auth.verifyEvmSignature', { message, signature });
  console.log('EVM session OK');

  const meRaw = await call('integrations.me', undefined, token);
  const me = meRaw?.data ?? meRaw;
  console.log('integrations.me ->', JSON.stringify(me).slice(0, 1500));
  for (const input of [{ mode: 'live' }, { mode: 'live', deliverToVerifiedEmail: false }]) {
    try {
      const r = await call('integrations.createApiKey', input, token);
      console.log('createApiKey ->', JSON.stringify(r).slice(0, 900));
      break;
    } catch (e) {
      console.log('createApiKey failed:', e.message.slice(0, 400));
    }
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
