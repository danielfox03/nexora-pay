// MultiHopper EVM self-service signup: get live/test API keys WITHOUT on-chain
// registration or SOL ("No on-chain registration, no SOL needed" — dashboard copy).
// Flow (reverse-engineered from /assets/EvmDeveloperSignIn-CF2G55Y3-DjMsxJRy.js):
//   auth.createMessage -> {nonce}
//   build SIWE message (domain/uri/statement/version/chainId/nonce/issuedAt/expirationTime)
//   sign with EIP-191 personal_sign (EVM key) -> 0x-hex 65-byte signature
//   auth.verifyEvmSignature {message, signature} -> {token} (EVM session)
//   integrations.signupEvm {name} -> {liveKey, testKey, evmRewardsWallet}
// EVM identity is persisted to .evm_identity.json (gitignored) for later logins.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

const TRPC = process.env.MH_TRPC_BASE || 'https://multihopper.com/trpc';
const NAME = process.env.MH_INTEGRATION_NAME || 'Nexora Pay';
const DOMAIN = 'multihopper.com';
const URI = 'https://multihopper.com';
const STATEMENT = 'Sign in to the developer dashboard. This is not a transaction and costs no gas.';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ID_FILE = join(ROOT, '.evm_identity.json');
const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

// --- EVM identity -----------------------------------------------------------
function loadEvmIdentity() {
  if (existsSync(ID_FILE)) {
    const j = JSON.parse(readFileSync(ID_FILE, 'utf8'));
    if (j.secretHex && j.address) return j;
  }
  const secret = randomBytes(32);
  const pub = secp256k1.getPublicKey(secret, false); // 65 bytes, 0x04 prefix
  const addrHash = keccak_256(pub.slice(1));
  const address = '0x' + Buffer.from(addrHash.slice(-20)).toString('hex');
  const id = { secretHex: secret.toString('hex'), address };
  writeFileSync(ID_FILE, JSON.stringify(id, null, 2));
  log(`created EVM identity ${address} -> ${ID_FILE}`);
  return id;
}

// EIP-55 checksum address (SIWE messages use the checksummed form).
function toChecksum(address) {
  const lower = address.slice(2).toLowerCase();
  const hash = Buffer.from(keccak_256(Buffer.from(lower, 'utf8'))).toString('hex');
  let out = '0x';
  for (let i = 0; i < lower.length; i++) {
    out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  }
  return out;
}

// EIP-191 personal_sign -> 0x-hex 65-byte [r|s|v] signature (v = 27 + recovery).
function personalSignHex(secretHex, message) {
  const secret = Buffer.from(secretHex, 'hex');
  const prefix = Buffer.from(`\u0019Ethereum Signed Message:\n${message.length}${message}`, 'utf8');
  const digest = keccak_256(prefix);
  const sig = secp256k1.sign(digest, secret); // low-s canonical
  const rr = Buffer.from(sig.r.toString(16).padStart(64, '0'), 'hex');
  const ss = Buffer.from(sig.s.toString(16).padStart(64, '0'), 'hex');
  return '0x' + Buffer.concat([rr, ss, Buffer.from([27 + sig.recovery])]).toString('hex');
}

// SIWE message builder matching the dashboard's T() template exactly.
function buildSiwe({ address, nonce, chainId, issuedAt, expirationTime }) {
  const body = [
    `${DOMAIN} wants you to sign in with your Ethereum account:`,
    address,
    '',
    STATEMENT,
    '',
    `URI: ${URI}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expirationTime.toISOString()}`,
  ].join('\n');
  return body;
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
    throw new Error(`${procedure} -> HTTP ${res.status}: ${JSON.stringify(json.error || json).slice(0, 500)}`);
  }
  return json.result?.data;
}

async function main() {
  const id = loadEvmIdentity();
  const address = toChecksum(id.address);
  log(`EVM wallet: ${address}`);

  // 1) nonce -> SIWE message -> personal_sign -> EVM session token
  const { nonce } = await call('auth.createMessage', {});
  const message = buildSiwe({
    address, nonce, chainId: 1,
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 10 * 60 * 1000),
  });
  const signature = personalSignHex(id.secretHex, message);
  const { token } = await call('auth.verifyEvmSignature', { message, signature });
  log('signed in (EVM session)');

  // 2) EVM self-service signup -> keys
  const done = await call('integrations.signupEvm', { name: NAME }, token);
  log('signupEvm: ' + JSON.stringify(done).slice(0, 600));
  if (done && done.liveKey) log('LIVE KEY: ' + done.liveKey);
  if (done && done.testKey) log('TEST KEY: ' + done.testKey);
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
