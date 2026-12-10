import { Router } from 'express';
import {
  EmailOtpRequestSchema,
  LoginSchema,
  RefreshTokenRequestSchema,
  type EmailOtpRequestInput,
  type LoginInput,
  type RefreshTokenRequestInput,
} from '../contracts/auth.js';
import { AppError } from '../lib/errors.js';
import { FixedWindowLimiter, loginLimiter } from '../lib/rateLimit.js';
import { authenticate } from '../middleware/auth.js';
import { validate, validatedBody } from '../middleware/validate.js';
import {
  getSessionUser,
  login,
  refreshSession,
  revokeRefreshToken,
} from '../services/authService.js';
import { requestEmailOtp } from '../services/otpService.js';

/** Five requests per address and email in ten minutes. */
const otpLimiter = new FixedWindowLimiter(5, 10 * 60 * 1000, 'otp');
const refreshLimiter = new FixedWindowLimiter(30, 5 * 60 * 1000, 'refresh');

export const authRouter = Router();

authRouter.post('/login', validate({ body: LoginSchema }), async (req, res) => {
  const input = validatedBody<LoginInput>(req);
  const limiterKey = `${req.ip ?? 'unknown'}:${input.email}`;

  if (!(await loginLimiter.consume(limiterKey))) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many login attempts. Try again in a few minutes.');
  }

  const result = await login(input, { ip: req.ip ?? undefined, requestId: req.requestId });
  await loginLimiter.reset(limiterKey);
  res.json(result);
});

authRouter.post(
  '/email-otp/request',
  validate({ body: EmailOtpRequestSchema }),
  async (req, res) => {
    const input = validatedBody<EmailOtpRequestInput>(req);
    const limiterKey = `${req.ip ?? 'unknown'}:${input.tenantSlug}:${input.email}`;

    if (!(await otpLimiter.consume(limiterKey))) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many code requests. Try again in a few minutes.',
      );
    }

    await requestEmailOtp(input, { ip: req.ip ?? undefined, requestId: req.requestId });
    // Always the same answer: the route must not reveal whether the account exists.
    res.status(202).json({ data: { sent: true } });
  },
);

authRouter.post('/refresh', validate({ body: RefreshTokenRequestSchema }), async (req, res) => {
  const input = validatedBody<RefreshTokenRequestInput>(req);
  if (!(await refreshLimiter.consume(req.ip ?? 'unknown'))) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many refresh requests. Try again shortly.');
  }

  const result = await refreshSession(input.refreshToken, {
    ip: req.ip ?? undefined,
    requestId: req.requestId,
  });
  res.json(result);
});

authRouter.post('/logout', validate({ body: RefreshTokenRequestSchema }), async (req, res) => {
  const input = validatedBody<RefreshTokenRequestInput>(req);
  await revokeRefreshToken(input.refreshToken, {
    ip: req.ip ?? undefined,
    requestId: req.requestId,
  });
  res.status(204).send();
});

authRouter.get('/me', authenticate(), async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  const user = await getSessionUser(auth.tenantId, auth.userId);
  res.json({ data: user });
});
