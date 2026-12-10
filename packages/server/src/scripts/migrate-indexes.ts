import { connectDatabase, disconnectDatabase } from '../db/connect.js';
import { logger } from '../lib/logger.js';
import { AuditLog } from '../models/auditLog.js';
import { AuthCode } from '../models/authCode.js';
import { OAuthClient } from '../models/oauthClient.js';
import { Observation } from '../models/observation.js';
import { OtpChallenge } from '../models/otpChallenge.js';
import { Patient } from '../models/patient.js';
import { RateLimitBucket } from '../models/rateLimitBucket.js';
import { RefreshToken } from '../models/refreshToken.js';
import { Task } from '../models/task.js';
import { Tenant } from '../models/tenant.js';
import { TimeEntry } from '../models/timeEntry.js';
import { User } from '../models/user.js';
import { WebhookEvent } from '../models/webhookEvent.js';

const MODELS = [
  Tenant,
  User,
  Patient,
  Observation,
  Task,
  TimeEntry,
  AuditLog,
  WebhookEvent,
  OtpChallenge,
  RefreshToken,
  OAuthClient,
  AuthCode,
  RateLimitBucket,
];

/**
 * Production index migration. `autoIndex` is off in production, so run this
 * before starting new server instances or rolling schema updates.
 */
async function main(): Promise<void> {
  await connectDatabase();

  for (const model of MODELS) {
    const dropped = await model.syncIndexes();
    logger.info({ model: model.modelName, dropped }, 'indexes synchronized');
  }

  await disconnectDatabase();
}

main().catch(async (error) => {
  logger.error({ err: error }, 'index migration failed');
  await disconnectDatabase();
  process.exit(1);
});
