import type { RequestHandler } from 'express';
import type { Role, Scope } from '../contracts/auth.js';
import { forbidden, unauthenticated } from '../lib/errors.js';

/** Role gate. Roles come from the verified token, never from the request body. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(unauthenticated());
      return;
    }
    const allowed = req.auth.roles.some((role) => roles.includes(role));
    if (!allowed) {
      next(forbidden(`This action needs one of these roles: ${roles.join(', ')}.`));
      return;
    }
    next();
  };
}

/** Scope gate, modelled on SMART-on-FHIR least-privilege scopes. */
export function requireScope(...scopes: Scope[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(unauthenticated());
      return;
    }
    const allowed = scopes.some((scope) => req.auth?.scopes.includes(scope));
    if (!allowed) {
      next(forbidden(`This action needs one of these scopes: ${scopes.join(', ')}.`));
      return;
    }
    next();
  };
}
