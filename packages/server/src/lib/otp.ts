import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

/** Codes are hashed with a server key, so a database read never yields a live code. */
const HASH_KEY = env.OTP_PEPPER ?? env.JWT_SECRET;

/** Six digits, uniform, from the CSPRNG. */
export function generateOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** The tenant and user are bound into the hash so a code cannot be replayed elsewhere. */
export function hashOtp(code: string, tenantId: string, userId: string): string {
  return createHmac('sha256', HASH_KEY).update(`${tenantId}:${userId}:${code}`).digest('hex');
}

export function otpMatches(
  code: string,
  storedHash: string,
  tenantId: string,
  userId: string,
): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const expected = Buffer.from(hashOtp(code, tenantId, userId), 'hex');
  const actual = Buffer.from(storedHash, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
