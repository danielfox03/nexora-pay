// Verify the adapted wallet loads, exposes a stable address, and signs+verifies.
import { loadWallet, walletAddress } from '../lib/wallet.js';
import { encodeB58 } from '../lib/base58.js';

const w = await loadWallet();
const addr = await walletAddress();
console.log('wallet address:', addr);

const msg = new TextEncoder().encode('nexora-pay signing self-test 2026-12-20');
const sig = await w.signBytes(msg);
console.log('sig bytes:', sig.length);

// verifySignature(signature, message) — signature as raw 64-byte Uint8Array
let ok;
try {
  ok = await w.verifySignature(sig, msg);
} catch (e) {
  ok = 'ERR: ' + e.message;
}
console.log('verifySignature:', ok === true ? 'PASS ✅' : ok);

// determinism: same message -> same signature (ed25519 is deterministic)
const sig2 = await w.signBytes(msg);
const same = sig.length === sig2.length && sig.every((x, i) => x === sig2[i]);
console.log('deterministic re-sign:', same ? 'PASS ✅' : 'FAIL');
