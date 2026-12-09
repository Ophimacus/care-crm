import { Router } from 'express';
import { LoginSchema, type LoginInput } from '../contracts/auth.js';
import { AppError } from '../lib/errors.js';
import { loginLimiter } from '../lib/rateLimit.js';
import { authenticate } from '../middleware/auth.js';
import { validate, validatedBody } from '../middleware/validate.js';
import { getSessionUser, login } from '../services/authService.js';

export const authRouter = Router();

authRouter.post('/login', validate({ body: LoginSchema }), async (req, res) => {
  const input = validatedBody<LoginInput>(req);
  const limiterKey = `${req.ip ?? 'unknown'}:${input.email}`;

  if (!loginLimiter.consume(limiterKey)) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many login attempts. Try again in a few minutes.');
  }

  const result = await login(input, { ip: req.ip ?? undefined, requestId: req.requestId });
  loginLimiter.reset(limiterKey);
  res.json(result);
});

authRouter.get('/me', authenticate(), async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  const user = await getSessionUser(auth.tenantId, auth.userId);
  res.json({ data: user });
});
