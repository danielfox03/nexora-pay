// Minimal base58 (Bitcoin alphabet) codec — web3.js v3 does not export it.
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58 = 58n;

export function decodeB58(s) {
  if (typeof s !== 'string' || s.length === 0) throw new Error('decodeB58: empty input');
  let num = 0n;
  for (const c of s) {
    const idx = ALPHABET.indexOf(c);
    if (idx < 0) throw new Error('Invalid base58 character: ' + c);
    num = num * B58 + BigInt(idx);
  }
  const bytes = [];
  while (num > 0n) {
    bytes.unshift(Number(num % 256n));
    num = num / 256n;
  }
  for (const c of s) {
    if (c === '1') bytes.unshift(0);
    else break;
  }
  return Uint8Array.from(bytes);
}

export function encodeB58(bytes) {
  let num = 0n;
  // The byte sequence is a base-256 big-endian integer; accumulate in 256,
  // then split into base-58 digits below. (Accumulating in 58 here was a bug.)
  for (const b of bytes) num = num * 256n + BigInt(b);
  let out = '';
  while (num > 0n) {
    out = ALPHABET[Number(num % B58)] + out;
    num = num / B58;
  }
  for (const b of bytes) {
    if (b === 0) out = '1' + out;
    else break;
  }
  return out;
}
