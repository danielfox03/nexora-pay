// MultiHopper production signup: create integration + register provider PDA on-chain.
// Flow (reverse-engineered from /assets/index-BpF-27nK.js H7() + signup component):
//   auth.createMessage -> sign -> auth.verifyUserWithSignature -> token
//   integrations.provider.startSignup {name, providerWallet} -> {integrationId, transactionBase64, recentBlockhash, lastValidBlockHeight}
//   sign VersionedTransaction with provider wallet -> sendRawTransaction -> confirm
//   integrations.provider.confirmRegistration {integrationId, signature} -> {liveKey, testKey}
// Usage: node scripts/mh_signup.js [--dry-run]
import { Connection, VersionedTransaction } from '@solana/web3.js';
import { toByteArray as b64decode } from 'base64-js';
import { loadWallet } from '../lib/wallet.js';
import { encodeB58 } from '../lib/base58.js';

const TRPC = process.env.MH_TRPC_BASE || 'https://multihopper.com/trpc';
const RPC = process.env.MH_RPC_URL || 'https://api.mainnet-beta.solana.com';
const NAME = process.env.MH_INTEGRATION_NAME || 'Nexora Pay';
const DRY = process.argv.includes('--dry-run');
const log = (m) => console.log(new Date().toISOString().slice(11, 19) + ' ' + m);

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
  const kp = await loadWallet();
  if (!kp) { log('FATAL: no wallet secret'); process.exit(1); }
  const address = kp.publicKey.toString();
  log(`wallet: ${address}`);

  // 1) login
  const { nonce, message } = await call('auth.createMessage', {});
  const signature = encodeB58(await kp.signBytes(new TextEncoder().encode(message)));
  const { token } = await call('auth.verifyUserWithSignature', {
    nonce, address, signature, isHardwareWallet: false,
  });
  log('signed in');

  // 2) start signup -> integration + registration tx
  const signup = await call('integrations.provider.startSignup', {
    name: NAME, providerWallet: address,
  }, token);
  const { integrationId, providerPda, transactionBase64, recentBlockhash, lastValidBlockHeight } = signup;
  log(`integrationId=${integrationId} providerPda=${providerPda}`);

  // 3) inspect: who is the fee payer?
  const vtx = VersionedTransaction.deserialize(Uint8Array.from(b64decode(transactionBase64)));
  const feePayer = vtx.message.staticAccountKeys
    ? vtx.message.staticAccountKeys[0].toString()
    : (vtx.message.accountKeys && vtx.message.accountKeys[0] && vtx.message.accountKeys[0].toString());
  log(`fee payer: ${feePayer}`);
  log(`accounts: ${JSON.stringify(vtx.message.staticAccountKeys ? vtx.message.staticAccountKeys.map((k) => k.toString()) : vtx.message.accountKeys)}`);

  if (DRY) { log('dry-run: stopping before signing'); return; }

  // 4) sign + broadcast + confirm
  await vtx.sign([kp]);
  const connection = new Connection(RPC, 'confirmed');
  const txSig = await connection.sendRawTransaction(vtx.serialize(), { skipPreflight: true, maxRetries: 3 });
  log(`broadcast ${txSig}`);
  const conf = await connection.confirmTransaction(
    { signature: txSig, blockhash: recentBlockhash, lastValidBlockHeight }, 'confirmed');
  if (conf.value.err) throw new Error(`registration tx failed: ${JSON.stringify(conf.value.err)}`);
  log(`confirmed ${txSig}`);

  // 5) confirm registration -> keys
  const done = await call('integrations.provider.confirmRegistration', {
    integrationId, signature: txSig,
  }, token);
  log('confirmRegistration: ' + JSON.stringify(done).slice(0, 800));
  if (done && done.liveKey) log('LIVE KEY: ' + done.liveKey);
  if (done && done.testKey) log('TEST KEY: ' + done.testKey);
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });