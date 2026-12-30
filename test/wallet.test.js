// Unit tests for the wallet secret layouts accepted by lib/wallet.js:
//   64 bytes  = [seed(32) | pubkey(32)]  -> Keypair.fromSecretKey
//   65 bytes  = [seed(32) | x(32) | flag] -> seed = bytes[0:32]
// We test the codec + layout contract directly (no config/env needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { encodeB58, decodeB58 } from '../lib/base58.js';

test('64-byte secret layout roundtrips to the same keypair', async () => {
  const kp = await Keypair.generate();
  const secret64 = new Uint8Array(64);
  secret64.set(kp.secretKey.slice(0, 32), 0); // seed
  secret64.set(await kp.publicKey.toBytes(), 32); // pubkey
  const decoded = decodeB58(encodeB58(secret64));
  assert.equal(decoded.length, 64);
  const kp2 = await Keypair.fromSecretKey(decoded);
  assert.equal(kp2.publicKey.toString(), kp.publicKey.toString());
});

test('65-byte extended layout: seed is the first 32 bytes', async () => {
  const kp = await Keypair.generate();
  const extended = new Uint8Array(65);
  extended.set(kp.secretKey.slice(0, 32), 0); // seed
  extended.set(kp.secretKey.slice(32, 64), 32); // x
  extended[64] = 1; // flag
  const decoded = decodeB58(encodeB58(extended));
  assert.equal(decoded.length, 65);
  const kp2 = await Keypair.fromSeed(decoded.slice(0, 32));
  assert.equal(kp2.publicKey.toString(), kp.publicKey.toString());
});

test('sign/verify roundtrip on a generated keypair', async () => {
  const kp = await Keypair.generate();
  const msg = new TextEncoder().encode('nexora-pay test message');
  const sig = await kp.signBytes(msg);
  // ed25519 signatures are 64 bytes.
  assert.equal(sig.length, 64);
  const ok = await kp.verifySignature(sig, msg);
  assert.equal(ok, true);
});