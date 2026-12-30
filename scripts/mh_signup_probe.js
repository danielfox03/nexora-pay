// Probe mainnet self-service key-issuance flow: does startSignup work with the JWT?
import { loadWallet } from '../lib/wallet.js';
import { encodeB58 } from '../lib/base58.js';

const TRPC = process.env.MH_TRPC_BASE || 'https://www.multihopper.com/trpc';
const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

async function call(procedure, input, token) {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const opts = input === undefined
    ? { method: 'GET', headers }
    : { method: 'POST', headers, body: JSON.stringify(input) };
  const res = await fetch(`${TRPC}/${procedure}`, opts);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, json };
}

const kp = await loadWallet();
const address = kp.publicKey.toString();
log('wallet: ' + address);

const cm = await call('auth.createMessage', {});
const { nonce, message } = cm.json.result.data;
const sig = encodeB58(await kp.signBytes(new TextEncoder().encode(message)));
const v = await call('auth.verifyUserWithSignature', { nonce, address, signature: sig, isHardwareWallet: false });
const token = v.json.result.data.token;
log('token acquired (len ' + token.length + ')');

// auth.me baseline
const me = await call('auth.me', undefined, token);
log('auth.me -> ' + me.status + ' ' + JSON.stringify(me.json).slice(0, 120));

// startSignup probe (defaults from UI: hops=7, arrival=300)
const ss = await call('integrations.provider.startSignup', {
  name: 'Nexora Pay',
  providerWallet: address,
  rewardsWallet: address,
  defaultHops: 7,
  defaultArrivalSeconds: 300,
  evmWaitlistOptIn: false,
}, token);
log('startSignup -> ' + ss.status + ' ' + JSON.stringify(ss.json).slice(0, 600));