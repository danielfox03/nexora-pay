// Webhook signature verification (per official MultiHopper docs):
// x-multihopper-signature = hex(HMAC-SHA256(rawPayload, NEXORA_WEBHOOK_SECRET)),
// compared in constant time. Extracted from server.js so it is unit-testable.
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyWebhookSignature(payload, signature, secret) {
  if (!signature || !secret) return false;
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(String(signature));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}