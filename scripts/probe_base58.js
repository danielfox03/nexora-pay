// Probe 6: cross-validate base58 codec against web3.js (independent impl) + vectors.
import { decodeB58, encodeB58 } from '../lib/base58.js';
import { PublicKey } from '@solana/web3.js';
import fs from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond, extra) {
  console.log((cond ? 'PASS' : 'FAIL'), name, extra || '');
  cond ? pass++ : fail++;
}

// 1) env pubkey: my decode vs web3.js decode
const envPub = '2ocitTeeM2XqQRnHHM6Y74B3bL5iU6vnnwUKgS9cRnYD';
const mine = decodeB58(envPub);
const web3 = new PublicKey(envPub).toBytes();
check('envpub len==32 both', mine.length === 32 && web3.length === 32, `mine=${mine.length} web3=${web3.length}`);
check('envpub bytes equal', mine.every((x, i) => x === web3[i]));

// 2) encode roundtrip of env pubkey
check('envpub encode roundtrip', encodeB58(mine) === envPub);

// 3) leading-zero vector: 32 '1's -> 32 zero bytes
const zeros = decodeB58('1'.repeat(32));
check('32x1 -> 32 zero bytes', zeros.length === 32 && zeros.every((x) => x === 0));

// 4) leading-zero vector: 1 '1' -> 1 zero byte
check('1x1 -> 1 zero byte', decodeB58('1').length === 1 && decodeB58('1')[0] === 0);

// 5) small vector: '2' -> [1]  (base58: '1'=0, '2'=1)
const one = decodeB58('2');
check('base58 "2" -> [1]', one.length === 1 && one[0] === 1);

// 6) roundtrip of the actual secret string
const raw = fs.readFileSync('.env.local', 'utf8');
const line = raw.split(/\r?\n/).find((l) => l.startsWith('NEXORA_WALLET_SECRET_B58='));
const secret = line.slice(line.indexOf('=') + 1).trim();
const decoded = decodeB58(secret);
check('secret roundtrip stable', encodeB58(decoded) === secret, `decodedLen=${decoded.length}`);

console.log(`\n${pass} passed, ${fail} failed`);
