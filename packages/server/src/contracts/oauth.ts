import { z } from 'zod';
import { ObjectIdSchema } from './common.js';

export const AuthorizeQuerySchema = z
  .object({
    response_type: z.literal('code'),
    client_id: z.string().trim().min(2).max(100),
    redirect_uri: z.string().url().max(500),
    scope: z.string().trim().min(1).max(1000),
    state: z.string().trim().min(4).max(300),
    code_challenge: z.string().trim().min(43).max(128),
    code_challenge_method: z.literal('S256'),
    nonce: z.string().trim().min(4).max(200).optional(),
    launch: z.string().trim().max(200).optional(),
    patient: ObjectIdSchema.optional(),
  })
  .strict();
export type AuthorizeQuery = z.infer<typeof AuthorizeQuerySchema>;

export const AuthorizeSubmitSchema = AuthorizeQuerySchema.extend({
  tenantSlug: z.string().trim().min(2).max(64),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(200),
  mfaCode: z
    .string()
    .regex(/^\d{6}$/, 'MFA code must be 6 digits')
    .optional(),
}).strict();
export type AuthorizeSubmitInput = z.infer<typeof AuthorizeSubmitSchema>;

export const TokenAuthorizationCodeSchema = z
  .object({
    grant_type: z.literal('authorization_code'),
    code: z.string().trim().min(16).max(500),
    redirect_uri: z.string().url().max(500),
    client_id: z.string().trim().min(2).max(100),
    code_verifier: z
      .string()
      .trim()
      .min(43)
      .max(128)
      .regex(/^[A-Za-z0-9._~-]+$/, 'Invalid PKCE code_verifier'),
  })
  .strict();

export const TokenRefreshSchema = z
  .object({
    grant_type: z.literal('refresh_token'),
    refresh_token: z.string().trim().min(20).max(512),
    client_id: z.string().trim().min(2).max(100).optional(),
  })
  .strict();

export const OAuthTokenSchema = z.discriminatedUnion('grant_type', [
  TokenAuthorizationCodeSchema,
  TokenRefreshSchema,
]);
export type OAuthTokenInput = z.infer<typeof OAuthTokenSchema>;
