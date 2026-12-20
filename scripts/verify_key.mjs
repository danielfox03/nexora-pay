// Usage (run from the nexora-pay folder!):
//   node scripts/verify_key.mjs <BASE58_SECRET_KEY>
// Decodes a base58 secret key and prints the public key it belongs to.
// Compare the printed pubkey with CUTh6RLwTcnzRw9VCgkfNFf75JjHEtzx1cCCP2YhLu9b.
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

const arg = process.argv[2];
if (!arg) {
  console.log('Give the base58 secret key as the first argument:');
  console.log('  node scripts/verify_key.mjs YOUR_BASE58_KEY');
  process.exit(2);
}

const raw = Buffer.from(arg.trim());
let bytes;
try {
  bytes = bs58.decode(arg.trim());
} catch (e) {
  console.log('NOT_BASE58: ' + e.message);
  process.exit(1);
}

if (bytes.length === 64) {
  let kp = Keypair.fromSecretKey(new Uint8Array(bytes));
  if (kp && typeof kp.then === 'function') kp = await kp;
  const pub = kp.publicKey.toBase58();
  console.log('VALID_KEYPAIR');
  console.log('pubkey=' + pub);
  console.log('matches_owner_devnet=' + (pub === 'CUTh6RLwTcnzRw9VCgkfNFf75JjHEtzx1cCCP2YhLu9b'));
} else if (bytes.length === 32) {
  // Public key only — not enough to sign, but useful to confirm identity.
  let kp = Keypair.fromPublicKey ? null : null;
  console.log('PUBKEY_ONLY_32B (not a secret key — cannot sign with this)');
  console.log('pubkey=' + bs58.encode(bytes));
  console.log('matches_owner_devnet=' + (bs58.encode(bytes) === 'CUTh6RLwTcnzRw9VCgkfNFf75JjHEtzx1cCCP2YhLu9b'));
} else {
  console.log('UNEXPECTED_LENGTH ' + bytes.length + ' bytes (expected 64 for a secret key)');
  process.exit(1);
}
