import pino from 'pino';
import { env, isProduction } from '../config/env.js';

/**
 * PHI must not reach logs. We redact the known PHI-bearing paths and never log
 * request bodies. Correlation ids are logged instead.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: 'care-crm-server', env: env.NODE_ENV },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-webhook-signature"]',
      'req.body',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.mfaCode',
      '*.firstName',
      '*.lastName',
      '*.dateOfBirth',
      '*.phone',
      '*.email',
      '*.note',
      '*.mrn',
    ],
    censor: '[redacted]',
  },
  transport: isProduction ? undefined : { target: 'pino/file', options: { destination: 1 } },
});
