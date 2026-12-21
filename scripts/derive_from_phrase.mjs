// Derive Solana keypairs from a BIP39 recovery phrase.
// Engine: SLIP-0010 ed25519 (master = HMAC-SHA512('ed25519 seed', seed);
// hardened child = HMAC-SHA512(cc, 0x00 || key || i32), i = 0x80000000 + n).
// Solana standard path (Solflare/Phantom): m/44'/501'/account'/change(0) — 4 levels.
//
// Usage (run from nexora-pay):
//   node scripts/derive_from_phrase.mjs "word1 word2 ... word12" [maxIndex] [targetPubkey]
//   node scripts/derive_from_phrase.mjs            -> self-tests only (no phrase needed)
//
// SELF-TESTS (always run first):
//   1. Official SLIP-0010 ed25519 master vector (seed 000102030405060708090a0b0c0d0e0f).
//   2. Known Phantom secret key for "abandon...about" at m/44'/501'/0'/0'
//      (88-char bs58 secret; pubkey HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk).
// If a self-test fails -> exit 3. Phrase is never written to disk by this script.
import { pbkdf2Sync, createHmac, createPrivateKey, createPublicKey } from 'node:crypto';
import bs58 from 'bs58';

const H = (i) => 0x80000000 + i; // hardened index

function master(seed) {
  const I = createHmac('sha512', Buffer.from('ed25519 seed', 'utf8')).update(seed).digest();
  return { key: I.subarray(0, 32), cc: I.subarray(32, 64) };
}
function ckd({ key, cc }, index) {
  const data = Buffer.concat([
    Buffer.from([0]),
    key,
    Buffer.from([index >>> 24, (index >> 16) & 0xff, (index >> 8) & 0xff, index & 0xff]),
  ]);
  const I = createHmac('sha512', cc).update(data).digest();
  return { key: I.subarray(0, 32), cc: I.subarray(32, 64) };
}
// PKCS8 for ed25519 (BoringSSL/node layout): 16-byte prefix + 32-byte seed.
// NOTE: use createPrivateKey+createPublicKey, NOT generateKeyPairSync —
// passing an existing key to generateKeyPairSync mis-derives the ed25519 pubkey.
function pubOfPriv(privBuf) {
  const prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
  const pk = createPrivateKey({ key: Buffer.concat([prefix, privBuf]), format: 'der', type: 'pkcs8' });
  return createPublicKey(pk).export({ format: 'der', type: 'spki' }).subarray(-32);
}
function derive(seedHex, indices) {
  let node = master(Buffer.from(seedHex, 'hex'));
  for (const i of indices) node = ckd(node, i);
  return Buffer.from(node.key);
}
function seedOf(phrase, passphrase = '') {
  const mn = phrase.trim().toLowerCase().split(/\s+/).join(' ');
  return pbkdf2Sync(Buffer.from(mn, 'utf8'), Buffer.from('mnemonic' + passphrase, 'utf8'), 2048, 64, 'sha512').toString('hex');
}

// --- Self-test 1: official SLIP-0010 ed25519 vectors ---
// seed 000102030405060708090a0b0c0d0e0f
const OFF = {
  m: { key: '2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7' },
  m0: { key: '68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3' },
};
const offSeed = '000102030405060708090a0b0c0d0e0f';
const offM = master(Buffer.from(offSeed, 'hex'));
const offM0 = ckd(offM, H(0));
let ok = true;
if (Buffer.from(offM.key).toString('hex') !== OFF.m.key) {
  console.log('SELF_TEST_1_FAILED: master');
  ok = false;
}
if (Buffer.from(offM0.key).toString('hex') !== OFF.m0.key) {
  console.log('SELF_TEST_1_FAILED: m/0\'');
  ok = false;
}

// --- Self-test 2: known Phantom secret (abandon...about, m/44'/501'/0'/0') ---
const KNOWN_SECRET = '27npWoNE4HfmLeQo1TyWcW7NEA28qnsnDK7kcttDQEWrCWnro83HMJ97rMmpvYYZRwDAvG4KRuB7hTBacvwD7bgi';
const KNOWN_PUB = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk';
const aboutSeed = seedOf('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about');
const aboutPriv = derive(aboutSeed, [H(44), H(501), H(0), H(0)]);
const aboutPub = bs58.encode(pubOfPriv(aboutPriv));
const knownPriv32 = bs58.decode(KNOWN_SECRET).subarray(0, 32);
if (!aboutPriv.equals(knownPriv32)) {
  console.log('SELF_TEST_2_FAILED: priv');
  ok = false;
}
if (aboutPub !== KNOWN_PUB) {
  console.log('SELF_TEST_2_FAILED: pub');
  ok = false;
}
if (!ok) process.exit(3);
console.log('SELF_TEST_OK (SLIP-0010 vectors + Phantom vector)');

// --- Derivation sweep (only when a phrase is given) ---
const args = process.argv.slice(2);
if (!args[0]) process.exit(0);
const phrase = args[0];
const maxIndex = parseInt(args[1] || '20', 10);
const target = args[2] || 'CUTh6RLwTcnzRw9VCgkfNFf75JjHEtzx1cCCP2YhLu9b';
if (phrase.trim().split(/\s+/).length < 12) {
  console.log('Usage: node scripts/derive_from_phrase.mjs "12 words phrase" [maxIndex] [targetPubkey]');
  process.exit(2);
}
const oseed = seedOf(phrase);
let found = false;
for (let i = 0; i < maxIndex && !found; i++) {
  const priv = derive(oseed, [H(44), H(501), H(i), H(0)]);
  const pub = bs58.encode(pubOfPriv(priv));
  const match = pub === target;
  console.log(`index=${i} pubkey=${pub}${match ? '  <-- MATCH' : ''}`);
  if (match) {
    found = true;
    console.log('secret_key_base58_64=' + bs58.encode(Buffer.concat([priv, pubOfPriv(priv)])));
  }
}
if (!found) console.log('NO_MATCH for ' + target + ' in 0..' + (maxIndex - 1));
