import { Router } from 'express';
import { ScopeSchema } from '../contracts/auth.js';
import { getJwks } from '../lib/jwtKeys.js';

export const wellKnownRouter = Router();

wellKnownRouter.get('/.well-known/jwks.json', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(getJwks());
});

wellKnownRouter.get('/.well-known/smart-configuration', (req, res) => {
  const origin = `${req.protocol}://${req.get('host') ?? '127.0.0.1:4000'}`;
  res.json({
    issuer: origin,
    jwks_uri: `${origin}/.well-known/jwks.json`,
    authorization_endpoint: `${origin}/api/v1/oauth/authorize`,
    token_endpoint: `${origin}/api/v1/oauth/token`,
    userinfo_endpoint: `${origin}/api/v1/oauth/userinfo`,
    grant_types_supported: ['authorization_code', 'refresh_token'],
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ScopeSchema.options,
    capabilities: [
      'launch-ehr',
      'launch-standalone',
      'client-public',
      'context-ehr-patient',
      'permission-patient',
      'permission-user',
      'sso-openid-connect',
    ],
  });
});
