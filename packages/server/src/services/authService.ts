import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { LoginInput, Role, Scope } from '../contracts/auth.js';
import { AppError, unauthenticated } from '../lib/errors.js';
import { verifyPassword } from '../lib/password.js';
import { verifyTotp } from '../lib/totp.js';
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
  tokenType: 'Bearer';
  expiresIn: string;
  user: SessionUserDto;
}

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

/**
 * OAuth 2.0 style resource-owner login. The token carries the tenant, roles,
 * scopes and the authentication methods used, so no route has to trust the body.
 */
export async function login(
  input: LoginInput,
  context: { ip?: string; requestId?: string },
): Promise<LoginResult> {
  const tenant = await Tenant.findOne({
    slug: input.tenantSlug,
    status: 'active',
  }).lean<TenantDoc>();
  if (!tenant) throw unauthenticated('Invalid credentials.');

  const user = await User.findOne({
    tenantId: tenant._id,
    email: input.email,
    status: 'active',
  })
    .select('+passwordHash +mfaSecret')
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
    const secret = (user as UserDoc & { mfaSecret?: string }).mfaSecret;
    const totpOk = secret !== undefined && verifyTotp(secret, input.mfaCode);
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

  const token = jwt.sign(
    {
      tid: String(tenant._id),
      roles: user.roles,
      scopes: user.scopes,
      amr,
    },
    env.JWT_SECRET,
    {
      subject: String(user._id),
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
      algorithm: 'HS256',
    },
  );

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
    tokenType: 'Bearer',
    expiresIn: env.ACCESS_TOKEN_TTL,
    user: toSessionUser(tenant, user),
  };
}

export async function getSessionUser(tenantId: string, userId: string): Promise<SessionUserDto> {
  const [tenant, user] = await Promise.all([
    Tenant.findById(tenantId).lean<TenantDoc>(),
    User.findOne({ _id: userId, tenantId }).lean<UserDoc>(),
  ]);
  if (!tenant || !user) throw unauthenticated('Session is no longer valid.');
  return toSessionUser(tenant, user);
}
