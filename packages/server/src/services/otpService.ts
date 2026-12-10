import { env } from '../config/env.js';
import { isBaaSigned } from '../lib/baa.js';
import { AppError } from '../lib/errors.js';
import { sendMail } from '../lib/mailer.js';
import { generateOtp, hashOtp, otpMatches } from '../lib/otp.js';
import { OtpChallenge } from '../models/otpChallenge.js';
import { Tenant } from '../models/tenant.js';
import { User } from '../models/user.js';
import { recordAudit } from './auditService.js';

const MAX_ATTEMPTS = 5;

export interface OtpRequestInput {
  tenantSlug: string;
  email: string;
}

/**
 * Sends a sign-in code by email. The reply never says whether the account
 * exists, so the route cannot be used to list users.
 */
export async function requestEmailOtp(
  input: OtpRequestInput,
  context: { ip?: string; requestId?: string },
): Promise<void> {
  const tenant = await Tenant.findOne({ slug: input.tenantSlug, status: 'active' }).lean();
  if (!tenant || !isBaaSigned(tenant)) return;

  const user = await User.findOne({
    tenantId: tenant._id,
    email: input.email,
    status: 'active',
  }).lean();
  if (!user) return;

  const tenantId = String(tenant._id);
  const userId = String(user._id);

  // Only the newest code stays valid.
  await OtpChallenge.updateMany(
    { tenantId, userId, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  );

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000);
  await OtpChallenge.create({
    tenantId,
    userId,
    codeHash: hashOtp(code, tenantId, userId),
    expiresAt,
  });

  try {
    await sendMail({
      to: user.email,
      subject: 'Your Care CRM sign-in code',
      text: [
        `Your sign-in code is ${code}.`,
        '',
        `It expires in ${env.OTP_TTL_MINUTES} minutes.`,
        'Do not share this code. Care CRM staff will never ask you for it.',
        '',
        'If you did not try to sign in, ignore this message.',
      ].join('\n'),
    });
  } catch {
    await recordAudit({
      tenantId,
      actorId: userId,
      actorRoles: user.roles,
      action: 'otp_request',
      resourceType: 'session',
      outcome: 'failure',
      ip: context.ip,
      requestId: context.requestId,
    });
    throw new AppError(502, 'UPSTREAM_FAILED', 'The code could not be sent by email.');
  }

  await recordAudit({
    tenantId,
    actorId: userId,
    actorRoles: user.roles,
    action: 'otp_request',
    resourceType: 'session',
    outcome: 'success',
    ip: context.ip,
    requestId: context.requestId,
  });
}

/**
 * Checks a code against the newest live challenge and burns it on success.
 * Returns false for an expired, used or over-attempted challenge.
 */
export async function consumeEmailOtp(
  tenantId: string,
  userId: string,
  code: string,
): Promise<boolean> {
  const challenge = await OtpChallenge.findOne({ tenantId, userId, consumedAt: null }).sort({
    createdAt: -1,
  });

  if (!challenge || challenge.attempts >= MAX_ATTEMPTS) return false;
  if (challenge.expiresAt.getTime() <= Date.now()) return false;

  if (!otpMatches(code, challenge.codeHash, tenantId, userId)) {
    await OtpChallenge.updateOne({ _id: challenge._id }, { $inc: { attempts: 1 } });
    return false;
  }

  const consumed = await OtpChallenge.findOneAndUpdate(
    { _id: challenge._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  );
  return Boolean(consumed);
}
