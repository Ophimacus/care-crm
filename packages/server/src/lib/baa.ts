import { AppError } from './errors.js';

export function isBaaSigned(tenant: { baaSignedAt?: Date | null }): boolean {
  return Boolean(tenant.baaSignedAt && new Date(tenant.baaSignedAt).getTime() <= Date.now());
}

/**
 * HIPAA §164.502(e): a practice must have an executed Business Associate
 * Agreement before staff can authenticate or integrations can ingest ePHI.
 */
export function assertBaaSigned(tenant: { baaSignedAt?: Date | null }): void {
  if (!isBaaSigned(tenant)) {
    throw new AppError(
      403,
      'BAA_REQUIRED',
      'Practice onboarding is incomplete: a signed Business Associate Agreement is required.',
    );
  }
}
