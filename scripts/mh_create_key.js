// Create a MultiHopper production (live) API key via the dashboard tRPC API.
// Flow (reverse-engineered from /assets/index-BpF-27nK.js):
//   auth.createMessage -> {nonce,message} -> wallet signs message (ed25519, base64)
//   -> auth.verifyUserWithSignature {nonce,address,signature,isHardwareWallet} -> {token}
//   -> integrations.createApiKey {mode, deliverToVerifiedEmail} (Bearer token)
import { loadWallet } from '../lib/wallet.js';
import { encodeB58 } from '../lib/base58.js';

const TRPC = process.env.MH_TRPC_BASE || 'https://www.multihopper.com/trpc';
const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

async function call(procedure, input, token) {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  let url = `${TRPC}/${procedure}`;
  let opts = { method: 'POST', headers, body: JSON.stringify(input ?? {}) };
  if (input === undefined) {
    // plain query with no input
    opts = { method: 'GET', headers };
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok || json.error) {
    throw new Error(`${procedure} -> HTTP ${res.status}: ${JSON.stringify(json.error || json).slice(0, 500)}`);
  }
  return json.result?.data;
}

async function main() {
  const kp = await loadWallet();
  if (!kp) { log('FATAL: no wallet secret in .env.local'); process.exit(1); }
  const address = kp.publicKey.toString();
  log(`wallet: ${address}`);

  // 1) challenge
  const { nonce, message } = await call('auth.createMessage', {});
  log(`nonce: ${nonce}`);

  // 2) sign (ed25519 over utf8 message bytes, base64 like the wallet adapter)
  const sigBytes = await kp.signBytes(new TextEncoder().encode(message));
  const signature = encodeB58(sigBytes);

  // 3) verify -> session token
  const { token } = await call('auth.verifyUserWithSignature', {
    nonce, address, signature, isHardwareWallet: false,
  });
  if (!token) { log('FATAL: no token in verify response'); process.exit(1); }
  log('signed in, token acquired');

  // 4) current integration state
  try {
    const me = await call('integrations.me', undefined, token);
    log('integrations.me: ' + JSON.stringify(me).slice(0, 800));
  } catch (e) { log('me failed: ' + e.message); }

  // 5) create live API key
  const mode = process.env.MH_KEY_MODE || 'live';
  const created = await call('integrations.createApiKey', { mode, deliverToVerifiedEmail: false }, token);
  log('createApiKey response: ' + JSON.stringify(created).slice(0, 1200));
  if (created?.key) {
    log('KEY: ' + created.key);
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
