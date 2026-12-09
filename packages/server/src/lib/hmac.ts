import { createHmac, timingSafeEqual } from 'node:crypto';

export function signPayload(secret: string, raw: Buffer): string {
  return createHmac('sha256', secret).update(raw).digest('hex');
}

/** Constant-time comparison of the sender's HMAC with ours. */
export function verifySignature(secret: string, raw: Buffer, provided: string): boolean {
  const expected = Buffer.from(signPayload(secret, raw), 'utf8');
  const actual = Buffer.from(provided.trim().toLowerCase(), 'utf8');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
