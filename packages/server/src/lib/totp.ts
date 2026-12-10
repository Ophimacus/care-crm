import { createHmac, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secret: Buffer, counter: number, digits = 6): string {
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buffer.writeUInt32BE(counter % 0x100000000, 4);
  const digest = createHmac('sha1', secret).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Current code for a secret. Used by the seed script so a demo login is possible. */
export function currentTotp(secretBase32: string): string {
  return hotp(base32Decode(secretBase32), Math.floor(Date.now() / 30_000));
}

/**
 * RFC 6238 TOTP check with a +/- 1 step window. Returns the matched counter
 * step so callers can reject replays of the same code within the window.
 */
export function verifyTotpStep(secretBase32: string, code: string, window = 1): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  let secret: Buffer;
  try {
    secret = base32Decode(secretBase32);
  } catch {
    return null;
  }
  const step = Math.floor(Date.now() / 30_000);
  for (let offset = -window; offset <= window; offset += 1) {
    const candidateStep = step + offset;
    const expected = Buffer.from(hotp(secret, candidateStep));
    const actual = Buffer.from(code);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
      return candidateStep;
    }
  }
  return null;
}

export function verifyTotp(secretBase32: string, code: string, window = 1): boolean {
  return verifyTotpStep(secretBase32, code, window) !== null;
}
