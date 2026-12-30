// Unit tests for the base58 codec (lib/base58.js), cross-checked against the
// independent `bs58` package (already a dependency) — not hand-made vectors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import bs58 from 'bs58';
import { encodeB58, decodeB58 } from '../lib/base58.js';

test('matches bs58.encode on random inputs (incl. leading zeros)', () => {
  for (let i = 0; i < 300; i++) {
    const len = 1 + Math.floor(Math.random() * 64);
    const bytes = Uint8Array.from({ length: len }, () => Math.floor(Math.random() * 256));
    if (i % 4 === 0) bytes[0] = 0; // leading-zero padding cases
    assert.equal(encodeB58(bytes), bs58.encode(Buffer.from(bytes)), `encode mismatch at i=${i}`);
  }
});

test('matches bs58.decode on random inputs', () => {
  for (let i = 0; i < 300; i++) {
    const len = 1 + Math.floor(Math.random() * 64);
    const bytes = Uint8Array.from({ length: len }, () => Math.floor(Math.random() * 256));
    const s = bs58.encode(Buffer.from(bytes));
    assert.deepEqual([...decodeB58(s)], [...bytes], `decode mismatch at i=${i}`);
  }
});

test('all-zero prefix encodes/decodes as leading 1s', () => {
  assert.equal(encodeB58(Uint8Array.from([0, 0, 0])), '111');
  assert.deepEqual([...decodeB58('111')], [0, 0, 0]);
});

test('rejects invalid input', () => {
  assert.throws(() => decodeB58(''), /empty input/);
  assert.throws(() => decodeB58('0OIl'), /Invalid base58/); // 0, O, I, l not in alphabet
  assert.throws(() => decodeB58(null), /empty input/);
});