import { z } from 'zod';

export const RoleSchema = z.enum([
  'org_admin',
  'care_coordinator',
  'clinician',
  'billing',
  'auditor',
]);
export type Role = z.infer<typeof RoleSchema>;

/**
 * Least-privilege SMART-on-FHIR style scopes. The CRM only asks for what the
 * operational workflow needs; it never requests write access to clinical records
 * it does not own.
 */
export const ScopeSchema = z.enum([
  'openid',
  'profile',
  'fhirUser',
  'launch/patient',
  'patient/Patient.rs',
  'patient/Patient.c',
  'patient/Patient.u',
  'patient/Observation.rs',
  'patient/Observation.c',
  'user/CarePlan.rs',
  'user/CarePlan.write',
  'user/Task.rs',
  'user/Task.write',
  'user/TimeEntry.rs',
  'user/TimeEntry.write',
  'user/AuditLog.rs',
]);
export type Scope = z.infer<typeof ScopeSchema>;

export const LoginSchema = z
  .object({
    tenantSlug: z.string().trim().min(2).max(64),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(12, 'Password must be at least 12 characters').max(200),
    /** TOTP code. Required when the user has MFA enrolled. */
    mfaCode: z
      .string()
      .regex(/^\d{6}$/, 'MFA code must be 6 digits')
      .optional(),
  })
  .strict();
export type LoginInput = z.infer<typeof LoginSchema>;

/** Ask for a sign-in code by email. The reply is the same for unknown accounts. */
export const EmailOtpRequestSchema = z
  .object({
    tenantSlug: z.string().trim().min(2).max(64),
    email: z.string().trim().toLowerCase().email().max(254),
  })
  .strict();
export type EmailOtpRequestInput = z.infer<typeof EmailOtpRequestSchema>;

export const RefreshTokenRequestSchema = z
  .object({
    refreshToken: z.string().trim().min(20).max(512),
  })
  .strict();
export type RefreshTokenRequestInput = z.infer<typeof RefreshTokenRequestSchema>;

export const TokenPayloadSchema = z.object({
  sub: z.string().min(1),
  tid: z.string().min(1),
  roles: z.array(RoleSchema).min(1),
  scopes: z.array(ScopeSchema),
  /** Authentication methods. `otp` present means MFA was satisfied. */
  amr: z.array(z.string()),
  iss: z.string(),
  aud: z.string(),
  iat: z.number(),
  exp: z.number(),
});
export type TokenPayload = z.infer<typeof TokenPayloadSchema>;

export interface AuthContext {
  userId: string;
  tenantId: string;
  roles: Role[];
  scopes: Scope[];
  mfaSatisfied: boolean;
}
