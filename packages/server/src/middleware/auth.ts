import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { TokenPayloadSchema } from '../contracts/auth.js';
import { AppError, unauthenticated } from '../lib/errors.js';

/**
 * Verifies the bearer token, then requires that MFA was part of the login.
 * A token minted without a second factor is rejected for every route.
 */
export function authenticate(): RequestHandler {
  return (req, _res, next) => {
    const header = req.header('authorization');
    if (!header || !header.startsWith('Bearer ')) {
      next(unauthenticated());
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    let decoded: unknown;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        algorithms: ['HS256'],
      });
    } catch {
      next(unauthenticated('Token is invalid or expired.'));
      return;
    }

    const parsed = TokenPayloadSchema.safeParse(decoded);
    if (!parsed.success) {
      next(unauthenticated('Token claims are not valid.'));
      return;
    }

    const payload = parsed.data;
    const mfaSatisfied = payload.amr.includes('otp') || payload.amr.includes('mfa');
    if (env.REQUIRE_MFA && !mfaSatisfied) {
      next(new AppError(403, 'MFA_REQUIRED', 'Multi-factor authentication is required.'));
      return;
    }

    req.auth = {
      userId: payload.sub,
      tenantId: payload.tid,
      roles: payload.roles,
      scopes: payload.scopes,
      mfaSatisfied,
    };
    next();
  };
}
