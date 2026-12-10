import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { LoginInput, Role, Scope } from '../contracts/auth.js';
import { assertBaaSigned } from '../lib/baa.js';
import { AppError, unauthenticated } from '../lib/errors.js';
import { signJwt } from '../lib/jwtKeys.js';
import { verifyPassword } from '../lib/password.js';
import { verifyTotpStep } from '../lib/totp.js';
import { RefreshToken } from '../models/refreshToken.js';
import { Tenant, type TenantDoc } from '../models/tenant.js';
import { User, type UserDoc } from '../models/user.js';
import { recordAudit } from './auditService.js';
import { consumeEmailOtp } from './otpService.js';

export interface SessionUserDto {
  id: string;
  tenantId: string;
  tenantSlug: string;
  email: string;
  displayName: string;
  roles: Role[];
  scopes: Scope[];
  mfaEnabled: boolean;
}

export interface LoginResult {
  token: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: SessionUserDto;
}

const REFRESH_PEPPER = env.OTP_PEPPER ?? env.JWT_SECRET;

const hashRefreshToken = (raw: string): string =>
  createHmac('sha256', REFRESH_PEPPER).update(raw).digest('hex');

const mintRefreshSecret = (): string => randomBytes(32).toString('base64url');

const refreshExpiryDate = (): Date =>
  new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

export async function createRefreshTokenRecord(params: {
  tenantId: string;
  userId: string;
  amr: string[];
}): Promise<string> {
  const refreshToken = mintRefreshSecret();
  await RefreshToken.create({
    tenantId: params.tenantId,
    userId: params.userId,
    familyId: randomUUID(),
    tokenHash: hashRefreshToken(refreshToken),
    amr: params.amr,
    expiresAt: refreshExpiryDate(),
  });
  return refreshToken;
}

export const signAccessToken = (params: {
  userId: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  amr: string[];
}): string =>
  signJwt(
    {
      tid: params.tenantId,
      roles: params.roles,
      scopes: params.scopes,
      amr: params.amr,
    },
    {
      subject: params.userId,
      expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
    },
  );

const toSessionUser = (tenant: TenantDoc, user: UserDoc): SessionUserDto => ({
  id: String(user._id),
  tenantId: String(tenant._id),
  tenantSlug: tenant.slug,
  email: user.email,
  displayName: user.displayName,
  roles: user.roles as Role[],
  scopes: user.scopes as Scope[],
  mfaEnabled: Boolean(user.mfaEnabled),
});

export async function verifyUserCredentials(
  input: LoginInput,
  context: { ip?: string; requestId?: string },
): Promise<{ tenant: TenantDoc; user: UserDoc; amr: string[] }> {
  const tenant = await Tenant.findOne({
    slug: input.tenantSlug,
    status: 'active',
  }).lean<TenantDoc>();
  if (!tenant) throw unauthenticated('Invalid credentials.');
  assertBaaSigned(tenant);

  const user = await User.findOne({
    tenantId: tenant._id,
    email: input.email,
    status: 'active',
  })
    .select('+passwordHash +mfaSecret +lastTotpStep')
    .lean<UserDoc>();

  if (!user) throw unauthenticated('Invalid credentials.');

  const passwordOk = await verifyPassword(input.password, user.passwordHash);
  if (!passwordOk) {
    await recordAudit({
      tenantId: String(tenant._id),
      actorId: String(user._id),
      action: 'login_failed',
      resourceType: 'session',
      outcome: 'failure',
      ip: context.ip,
      requestId: context.requestId,
    });
    throw unauthenticated('Invalid credentials.');
  }

  if (user.mfaEnabled) {
    if (!input.mfaCode) {
      throw new AppError(
        401,
        'MFA_REQUIRED',
        'Enter the 6-digit code from your authenticator app, or ask for a code by email.',
      );
    }
    const userWithMfa = user as UserDoc & { mfaSecret?: string; lastTotpStep?: number };
    const secret = userWithMfa.mfaSecret;
    const totpStep = secret !== undefined ? verifyTotpStep(secret, input.mfaCode) : null;
    let totpOk = false;
    if (totpStep !== null) {
      const priorStep = userWithMfa.lastTotpStep;
      if (priorStep === undefined || priorStep === null || priorStep < totpStep) {
        const claimed = await User.findOneAndUpdate(
          { _id: user._id, lastTotpStep: priorStep ?? null },
          { $set: { lastTotpStep: totpStep } },
        );
        totpOk = Boolean(claimed);
      }
    }
    // A live email code is an accepted second factor. Password plus code is still required.
    const emailOk = totpOk
      ? false
      : await consumeEmailOtp(String(tenant._id), String(user._id), input.mfaCode);
    if (!totpOk && !emailOk) {
      await recordAudit({
        tenantId: String(tenant._id),
        actorId: String(user._id),
        action: 'login_failed',
        resourceType: 'session',
        outcome: 'failure',
        ip: context.ip,
        requestId: context.requestId,
      });
      throw unauthenticated('Invalid credentials.');
    }
  }

  const amr = user.mfaEnabled ? ['pwd', 'otp'] : ['pwd'];
  return { tenant, user, amr };
}

/**
 * OAuth 2.0 style resource-owner login. The token carries the tenant, roles,
 * scopes and the authentication methods used, so no route has to trust the body.
 */
export async function login(
  input: LoginInput,
  context: { ip?: string; requestId?: string },
): Promise<LoginResult> {
  const { tenant, user, amr } = await verifyUserCredentials(input, context);
  const token = signAccessToken({
    userId: String(user._id),
    tenantId: String(tenant._id),
    roles: user.roles,
    scopes: user.scopes,
    amr,
  });

  const refreshToken = await createRefreshTokenRecord({
    tenantId: String(tenant._id),
    userId: String(user._id),
    amr,
  });

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await recordAudit({
    tenantId: String(tenant._id),
    actorId: String(user._id),
    actorRoles: user.roles,
    action: 'login',
    resourceType: 'session',
    ip: context.ip,
    requestId: context.requestId,
  });

  return {
    token,
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: env.ACCESS_TOKEN_TTL,
    user: toSessionUser(tenant, user),
  };
}

/**
 * Rotates a refresh token and mints a fresh short-lived access token.
 * Reusing an already-rotated token revokes the entire token family.
 */
export async function refreshSession(
  rawRefreshToken: string,
  context: { ip?: string; requestId?: string },
): Promise<LoginResult> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await RefreshToken.findOne({ tokenHash }).lean();
  if (!existing) throw unauthenticated('Refresh token is invalid or expired.');

  if (existing.revokedAt) {
    // Reuse detected: invalidate the entire family so stolen tokens cannot continue.
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    await recordAudit({
      tenantId: String(existing.tenantId),
      actorId: String(existing.userId),
      action: 'login_failed',
      resourceType: 'session',
      changedFields: ['refreshTokenReuse'],
      outcome: 'failure',
      ip: context.ip,
      requestId: context.requestId,
    });
    throw unauthenticated('Session is no longer valid.');
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    throw unauthenticated('Refresh token is invalid or expired.');
  }

  const [tenant, user] = await Promise.all([
    Tenant.findOne({ _id: existing.tenantId, status: 'active' }).lean<TenantDoc>(),
    User.findOne({
      _id: existing.userId,
      tenantId: existing.tenantId,
      status: 'active',
    }).lean<UserDoc>(),
  ]);
  if (!tenant || !user) throw unauthenticated('Session is no longer valid.');
  assertBaaSigned(tenant);

  const nextRefresh = mintRefreshSecret();
  const nextHash = hashRefreshToken(nextRefresh);

  const burned = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByHash: nextHash } },
  );
  if (!burned) {
    throw unauthenticated('Refresh token is invalid or expired.');
  }

  const amr = existing.amr.length > 0 ? existing.amr : ['pwd'];
  await RefreshToken.create({
    tenantId: tenant._id,
    userId: user._id,
    familyId: existing.familyId,
    tokenHash: nextHash,
    amr,
    expiresAt: refreshExpiryDate(),
  });

  const token = signAccessToken({
    userId: String(user._id),
    tenantId: String(tenant._id),
    roles: user.roles,
    scopes: user.scopes,
    amr,
  });

  await recordAudit({
    tenantId: String(tenant._id),
    actorId: String(user._id),
    actorRoles: user.roles,
    action: 'token_refresh',
    resourceType: 'session',
    ip: context.ip,
    requestId: context.requestId,
  });

  return {
    token,
    refreshToken: nextRefresh,
    tokenType: 'Bearer',
    expiresIn: env.ACCESS_TOKEN_TTL,
    user: toSessionUser(tenant, user),
  };
}

export async function revokeRefreshToken(
  rawRefreshToken: string,
  context: { ip?: string; requestId?: string },
): Promise<void> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  ).lean();
  if (!existing) return;

  await RefreshToken.updateMany(
    { familyId: existing.familyId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );

  await recordAudit({
    tenantId: String(existing.tenantId),
    actorId: String(existing.userId),
    action: 'logout',
    resourceType: 'session',
    ip: context.ip,
    requestId: context.requestId,
  });
}

export async function getSessionUser(tenantId: string, userId: string): Promise<SessionUserDto> {
  const [tenant, user] = await Promise.all([
    Tenant.findById(tenantId).lean<TenantDoc>(),
    User.findOne({ _id: userId, tenantId }).lean<UserDoc>(),
  ]);
  if (!tenant || !user) throw unauthenticated('Session is no longer valid.');
  assertBaaSigned(tenant);
  return toSessionUser(tenant, user);
}
