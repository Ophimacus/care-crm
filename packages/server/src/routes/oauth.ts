import { Router } from 'express';
import {
  AuthorizeQuerySchema,
  AuthorizeSubmitSchema,
  OAuthTokenSchema,
  type AuthorizeQuery,
  type AuthorizeSubmitInput,
  type OAuthTokenInput,
} from '../contracts/oauth.js';
import { AppError } from '../lib/errors.js';
import { FixedWindowLimiter } from '../lib/rateLimit.js';
import { authenticate } from '../middleware/auth.js';
import { validate, validatedBody, validatedQuery } from '../middleware/validate.js';
import { getSessionUser } from '../services/authService.js';
import {
  exchangeAuthorizationCode,
  exchangeRefreshGrant,
  issueAuthorizationCode,
  validateOAuthClient,
} from '../services/oauthService.js';

const oauthTokenLimiter = new FixedWindowLimiter(30, 5 * 60 * 1000, 'oauth-token');

export const oauthRouter = Router();

/**
 * SMART on FHIR / OAuth 2.0 Authorization Endpoint (PKCE S256 required).
 * GET validates the client, redirect_uri, scopes and PKCE challenge.
 */
oauthRouter.get('/authorize', validate({ query: AuthorizeQuerySchema }), async (req, res) => {
  const query = validatedQuery<AuthorizeQuery>(req);
  const { client, requestedScopes } = await validateOAuthClient(query);
  res.json({
    data: {
      clientId: client.clientId,
      clientName: client.name,
      redirectUri: query.redirect_uri,
      scopes: requestedScopes,
      state: query.state,
      codeChallengeMethod: query.code_challenge_method,
    },
  });
});

/**
 * Authenticates the practitioner/coordinator (with MFA) and issues a
 * single-use authorization code bound to the PKCE code challenge.
 */
oauthRouter.post('/authorize', validate({ body: AuthorizeSubmitSchema }), async (req, res) => {
  const input = validatedBody<AuthorizeSubmitInput>(req);
  const result = await issueAuthorizationCode(input, {
    ip: req.ip ?? undefined,
    requestId: req.requestId,
  });
  res.json({ data: result });
});

/** OAuth 2.0 Token Endpoint (authorization_code with PKCE, or refresh_token). */
oauthRouter.post('/token', validate({ body: OAuthTokenSchema }), async (req, res) => {
  const input = validatedBody<OAuthTokenInput>(req);
  if (!(await oauthTokenLimiter.consume(`oauth:${req.ip ?? 'unknown'}`))) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many token requests. Try again shortly.');
  }

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');

  const context = { ip: req.ip ?? undefined, requestId: req.requestId };
  const payload =
    input.grant_type === 'authorization_code'
      ? await exchangeAuthorizationCode(input, context)
      : await exchangeRefreshGrant(input.refresh_token, context);

  res.json(payload);
});

/** OIDC UserInfo endpoint for SMART apps. */
oauthRouter.get('/userinfo', authenticate(), async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  const user = await getSessionUser(auth.tenantId, auth.userId);
  res.json({
    sub: user.id,
    tid: user.tenantId,
    tenant_slug: user.tenantSlug,
    name: user.displayName,
    email: user.email,
    roles: user.roles,
    fhirUser: `Practitioner/${user.id}`,
  });
});
