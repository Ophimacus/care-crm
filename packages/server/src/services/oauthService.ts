import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import type { AuthorizeQuery, AuthorizeSubmitInput } from '../contracts/oauth.js';
import { assertBaaSigned } from '../lib/baa.js';
import { badRequest, forbidden, unauthenticated } from '../lib/errors.js';
import { signJwt } from '../lib/jwtKeys.js';
import { AuthCode } from '../models/authCode.js';
import { OAuthClient, type OAuthClientDoc } from '../models/oauthClient.js';
import { Patient } from '../models/patient.js';
import { Tenant, type TenantDoc } from '../models/tenant.js';
import { User, type UserDoc } from '../models/user.js';
import { recordAudit } from './auditService.js';
import {
  createRefreshTokenRecord,
  refreshSession,
  signAccessToken,
  verifyUserCredentials,
} from './authService.js';

const CODE_TTL_MS = 5 * 60 * 1000;
const CODE_PEPPER = env.OTP_PEPPER ?? env.JWT_SECRET;

const OIDC_META_SCOPES = new Set(['openid', 'profile', 'fhirUser', 'launch/patient']);

const hashCode = (code: string): string =>
  createHmac('sha256', CODE_PEPPER).update(code).digest('hex');

const pkceMatches = (verifier: string, challenge: string): boolean => {
  const computed = createHash('sha256').update(verifier).digest('base64url');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(challenge, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function validateOAuthClient(
  query: AuthorizeQuery,
): Promise<{ client: OAuthClientDoc; requestedScopes: string[] }> {
  const client = await OAuthClient.findOne({
    clientId: query.client_id,
    status: 'active',
  }).lean<OAuthClientDoc>();
  if (!client) throw badRequest('Unknown or disabled OAuth client.');

  if (!client.redirectUris.includes(query.redirect_uri)) {
    throw badRequest('redirect_uri is not registered for this client.');
  }

  const requestedScopes = [...new Set(query.scope.split(/\s+/).filter(Boolean))];
  const disallowed = requestedScopes.filter((scope) => !client.allowedScopes.includes(scope));
  if (requestedScopes.length === 0 || disallowed.length > 0) {
    throw forbidden(`Requested scope(s) not allowed for client: ${disallowed.join(', ')}`);
  }

  return { client, requestedScopes };
}

export async function issueAuthorizationCode(
  input: AuthorizeSubmitInput,
  context: { ip?: string; requestId?: string },
): Promise<{ code: string; state: string; redirectTo: string; scopes: string[] }> {
  const { requestedScopes } = await validateOAuthClient(input);
  const { tenant, user, amr } = await verifyUserCredentials(input, context);

  // Intersect requested scopes with the user's own least-privilege scopes.
  const grantedScopes = requestedScopes.filter(
    (scope) => OIDC_META_SCOPES.has(scope) || user.scopes.includes(scope),
  );
  if (grantedScopes.length === 0) {
    throw forbidden('User lacks all requested SMART scopes.');
  }

  let launchPatientId: Types.ObjectId | undefined;
  if (input.patient) {
    const patientExists = await Patient.exists({
      _id: input.patient,
      tenantId: tenant._id,
      archivedAt: null,
    });
    if (!patientExists) throw badRequest('Launch patient does not belong to this practice.');
    launchPatientId = new Types.ObjectId(input.patient);
  }

  const rawCode = randomBytes(32).toString('base64url');
  await AuthCode.create({
    codeHash: hashCode(rawCode),
    clientId: input.client_id,
    tenantId: tenant._id,
    userId: user._id,
    redirectUri: input.redirect_uri,
    scopes: grantedScopes,
    amr,
    codeChallenge: input.code_challenge,
    codeChallengeMethod: 'S256',
    nonce: input.nonce,
    launchPatientId,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });

  const redirectUrl = new URL(input.redirect_uri);
  redirectUrl.searchParams.set('code', rawCode);
  redirectUrl.searchParams.set('state', input.state);

  await recordAudit({
    tenantId: String(tenant._id),
    actorId: String(user._id),
    actorRoles: user.roles,
    action: 'login',
    resourceType: 'session',
    changedFields: ['oauth_authorize'],
    ip: context.ip,
    requestId: context.requestId,
  });

  return {
    code: rawCode,
    state: input.state,
    redirectTo: redirectUrl.toString(),
    scopes: grantedScopes,
  };
}

export async function exchangeAuthorizationCode(
  input: {
    code: string;
    redirect_uri: string;
    client_id: string;
    code_verifier: string;
  },
  context: { ip?: string; requestId?: string },
): Promise<Record<string, unknown>> {
  const codeDoc = await AuthCode.findOneAndUpdate(
    {
      codeHash: hashCode(input.code),
      clientId: input.client_id,
      consumedAt: null,
    },
    { $set: { consumedAt: new Date() } },
  ).lean();

  if (!codeDoc) throw unauthenticated('Authorization code is invalid or already used.');
  if (codeDoc.expiresAt.getTime() <= Date.now()) {
    throw unauthenticated('Authorization code has expired.');
  }
  if (codeDoc.redirectUri !== input.redirect_uri) {
    throw unauthenticated('redirect_uri does not match authorization request.');
  }
  if (!pkceMatches(input.code_verifier, codeDoc.codeChallenge)) {
    throw unauthenticated('PKCE code_verifier check failed.');
  }

  const [tenant, user] = await Promise.all([
    Tenant.findOne({ _id: codeDoc.tenantId, status: 'active' }).lean<TenantDoc>(),
    User.findOne({
      _id: codeDoc.userId,
      tenantId: codeDoc.tenantId,
      status: 'active',
    }).lean<UserDoc>(),
  ]);
  if (!tenant || !user) throw unauthenticated('User or practice is no longer active.');
  assertBaaSigned(tenant);

  const accessToken = signAccessToken({
    userId: String(user._id),
    tenantId: String(tenant._id),
    roles: user.roles,
    scopes: codeDoc.scopes,
    amr: codeDoc.amr,
  });

  const refreshToken = await createRefreshTokenRecord({
    tenantId: String(tenant._id),
    userId: String(user._id),
    amr: codeDoc.amr,
  });

  const result: Record<string, unknown> = {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 900,
    scope: codeDoc.scopes.join(' '),
    refresh_token: refreshToken,
  };

  if (codeDoc.scopes.includes('openid')) {
    result.id_token = signJwt(
      {
        tid: String(tenant._id),
        name: user.displayName,
        email: user.email,
        ...(codeDoc.nonce ? { nonce: codeDoc.nonce } : {}),
        ...(codeDoc.scopes.includes('fhirUser')
          ? { fhirUser: `Practitioner/${String(user._id)}` }
          : {}),
      },
      { subject: String(user._id), expiresIn: '15m' },
    );
  }

  if (codeDoc.launchPatientId) {
    result.patient = String(codeDoc.launchPatientId);
  }

  await recordAudit({
    tenantId: String(tenant._id),
    actorId: String(user._id),
    actorRoles: user.roles,
    action: 'login',
    resourceType: 'session',
    changedFields: ['oauth_token'],
    ip: context.ip,
    requestId: context.requestId,
  });

  return result;
}

export async function exchangeRefreshGrant(
  refreshToken: string,
  context: { ip?: string; requestId?: string },
): Promise<Record<string, unknown>> {
  const rotated = await refreshSession(refreshToken, context);
  return {
    access_token: rotated.token,
    token_type: 'Bearer',
    expires_in: 900,
    scope: rotated.user.scopes.join(' '),
    refresh_token: rotated.refreshToken,
  };
}
