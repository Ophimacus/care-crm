import 'dotenv/config';
import { z } from 'zod';

/**
 * Pattern 1 (part A): the process refuses to start on a bad configuration.
 * A missing secret must never degrade into an unauthenticated server.
 */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).optional(),
    // 0 means "let the OS pick a free port". Useful for short-lived scripts.
    PORT: z.coerce.number().int().min(0).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

    JWT_ALGORITHM: z.enum(['RS256', 'HS256']).default('RS256'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_PRIVATE_KEY: z.string().min(1).optional(),
    JWT_PUBLIC_KEY: z.string().min(1).optional(),
    JWT_KEY_ID: z.string().min(1).default('care-crm-key-1'),
    JWT_ISSUER: z.string().min(1).default('care-crm'),
    JWT_AUDIENCE: z.string().min(1).default('care-crm-api'),
    ACCESS_TOKEN_TTL: z.string().min(2).default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),

    /** Comma-separated allowed CORS origins for the React app. */
    WEB_ORIGIN: z.string().min(1).default('http://127.0.0.1:5173'),
    SERVE_WEB: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    WEBHOOK_SECRET: z.string().min(16, 'WEBHOOK_SECRET must be at least 16 characters'),

    /** Shared rate limit store. Production defaults to MongoDB when not set. */
    RATE_LIMIT_STORE: z.enum(['memory', 'mongo']).optional(),

    /** Optional external WORM / SIEM audit shipping targets. */
    AUDIT_SINK_URL: z.string().url().optional(),
    AUDIT_SINK_TOKEN: z.string().min(1).optional(),
    AUDIT_SINK_FILE: z.string().min(1).optional(),
    AUDIT_SINK_REQUIRED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    /** SMTP relay. Defaults to a local capture server (Maildev) for development. */
    SMTP_HOST: z.string().min(1).default('127.0.0.1'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(3).default('Care CRM <no-reply@care-crm.test>'),

    /** Email one-time code lifetime and an optional separate hash key. */
    OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(30).default(10),
    OTP_PEPPER: z.string().min(16).optional(),
    /** HIPAA posture: every token must come from an MFA login. Off only for local dev. */
    REQUIRE_MFA: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((value, ctx) => {
    if (
      value.NODE_ENV === 'production' &&
      value.JWT_ALGORITHM === 'RS256' &&
      (!value.JWT_PRIVATE_KEY || !value.JWT_PUBLIC_KEY)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_PRIVATE_KEY'],
        message: 'JWT_PRIVATE_KEY and JWT_PUBLIC_KEY are required for RS256 in production',
      });
    }
  });

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
export const resolvedHost = env.HOST ?? (isProduction ? '0.0.0.0' : '127.0.0.1');
export const resolvedRateLimitStore = env.RATE_LIMIT_STORE ?? (isProduction ? 'mongo' : 'memory');
