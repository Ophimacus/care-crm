import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';

interface KeyMaterial {
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicPem: string;
  privatePem: string;
  kid: string;
}

let cachedRsaKeys: KeyMaterial | null = null;

const normalizePem = (raw: string): string => raw.replace(/\\n/g, '\n');

function getRsaKeys(): KeyMaterial {
  if (cachedRsaKeys) return cachedRsaKeys;

  if (env.JWT_PRIVATE_KEY && env.JWT_PUBLIC_KEY) {
    const privatePem = normalizePem(env.JWT_PRIVATE_KEY);
    const publicPem = normalizePem(env.JWT_PUBLIC_KEY);
    cachedRsaKeys = {
      privateKey: createPrivateKey(privatePem),
      publicKey: createPublicKey(publicPem),
      privatePem,
      publicPem,
      kid: env.JWT_KEY_ID,
    };
    return cachedRsaKeys;
  }

  // In development/test without explicit PEMs, generate an in-process RSA keypair
  // so RS256 + /.well-known/jwks.json works immediately without checked-in keys.
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  cachedRsaKeys = {
    privateKey: createPrivateKey(pair.privateKey),
    publicKey: createPublicKey(pair.publicKey),
    privatePem: pair.privateKey,
    publicPem: pair.publicKey,
    kid: env.JWT_KEY_ID,
  };
  return cachedRsaKeys;
}

export function signJwt(
  payload: Record<string, unknown>,
  options: { subject: string; expiresIn: SignOptions['expiresIn'] },
): string {
  if (env.JWT_ALGORITHM === 'HS256') {
    return jwt.sign(payload, env.JWT_SECRET, {
      subject: options.subject,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      expiresIn: options.expiresIn,
      algorithm: 'HS256',
    });
  }

  const keys = getRsaKeys();
  return jwt.sign(payload, keys.privatePem, {
    subject: options.subject,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: options.expiresIn,
    algorithm: 'RS256',
    keyid: keys.kid,
  });
}

export function verifyJwt(token: string): unknown {
  if (env.JWT_ALGORITHM === 'HS256') {
    return jwt.verify(token, env.JWT_SECRET, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ['HS256'],
    });
  }

  const keys = getRsaKeys();
  return jwt.verify(token, keys.publicPem, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    algorithms: ['RS256'],
  });
}

export function getJwks(): { keys: Array<Record<string, unknown>> } {
  if (env.JWT_ALGORITHM === 'HS256') {
    return { keys: [] };
  }
  const keys = getRsaKeys();
  const jwk = keys.publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
  return {
    keys: [
      {
        ...jwk,
        kid: keys.kid,
        use: 'sig',
        alg: 'RS256',
      },
    ],
  };
}
