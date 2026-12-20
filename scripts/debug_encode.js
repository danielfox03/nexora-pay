import { decodeB58 } from '../lib/base58.js';
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58 = 58n;

const envPub = '2ocitTeeM2XqQRnHHM6Y74B3bL5iU6vnnwUKgS9cRnYD';
const bytes = decodeB58(envPub);
console.log('bytes len:', bytes.length);

// reference big-int of the byte sequence
let ref = 0n;
for (const b of bytes) ref = ref * 256n + BigInt(b);
console.log('ref bitLength:', ref.toString(2).length);
console.log('expected b58 len ~', Math.ceil(ref.toString(2).length / Math.log2(58)));

// now the encoder, instrumented
let num = 0n;
for (const b of bytes) num = num * B58 + BigInt(b);
console.log('num === ref?', num === ref);
console.log('num bitLength:', num.toString(2).length);

let out = '';
let iters = 0;
while (num > 0n) {
  const idx = Number(num % B58);
  out = ALPHABET[idx] + out;
  num = num / B58;
  iters++;
  if (iters > 100) { console.log('LOOP GUARD hit'); break; }
}
console.log('iters:', iters, 'out len:', out.length);
console.log('out:', out);
