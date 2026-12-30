// Unit tests for webhook HMAC verification (lib/webhook.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyWebhookSignature } from '../lib/webhook.js';

const SECRET = 'test-webhook-secret';
const payload = JSON.stringify({ event: 'transfer.hop_complete', transferId: 2166 });
const sign = (p, s = SECRET) => createHmac('sha256', s).update(p).digest('hex');

test('accepts a valid signature', () => {
  assert.equal(verifyWebhookSignature(payload, sign(payload), SECRET), true);
});

test('rejects a tampered payload', () => {
  const good = sign(payload);
  const tampered = payload.replace('2166', '9999');
  assert.equal(verifyWebhookSignature(tampered, good, SECRET), false);
});

test('rejects a signature from the wrong secret', () => {
  assert.equal(verifyWebhookSignature(payload, sign(payload, 'other-secret'), SECRET), false);
});

test('rejects missing signature or secret', () => {
  assert.equal(verifyWebhookSignature(payload, '', SECRET), false);
  assert.equal(verifyWebhookSignature(payload, sign(payload), ''), false);
  assert.equal(verifyWebhookSignature(payload, undefined, SECRET), false);
});

test('rejects malformed signatures without throwing', () => {
  assert.equal(verifyWebhookSignature(payload, 'not-hex', SECRET), false);
  assert.equal(verifyWebhookSignature(payload, sign(payload).slice(0, 10), SECRET), false);
});