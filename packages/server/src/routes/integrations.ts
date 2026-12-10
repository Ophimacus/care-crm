import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { env } from '../config/env.js';
import { CanonicalObservationSchema, type CanonicalObservation } from '../contracts/observation.js';
import {
  IntegrationSourceParamSchema,
  WebhookEnvelopeSchema,
  type IntegrationSource,
  type WebhookEnvelope,
} from '../contracts/webhook.js';
import { adapters } from '../integrations/index.js';
import { assertBaaSigned } from '../lib/baa.js';
import { AppError, isDuplicateKeyError } from '../lib/errors.js';
import { verifySignature } from '../lib/hmac.js';
import { logger } from '../lib/logger.js';
import { rateLimitMiddleware, webhookLimiter } from '../lib/rateLimit.js';
import { validate, validatedBody, validatedParams } from '../middleware/validate.js';
import { Tenant, type TenantDoc } from '../models/tenant.js';
import { WebhookEvent } from '../models/webhookEvent.js';
import { recordAudit } from '../services/auditService.js';
import { ingestObservations } from '../services/observationService.js';

export const integrationsRouter = Router();

/**
 * HMAC check runs before the body schema so an unauthenticated caller cannot
 * probe the payload contract.
 */
const verifyWebhookSignature: RequestHandler = (req, _res, next) => {
  const signature = req.header('x-webhook-signature');
  if (!signature || !req.rawBody || !verifySignature(env.WEBHOOK_SECRET, req.rawBody, signature)) {
    next(new AppError(401, 'SIGNATURE_INVALID', 'Webhook signature is missing or invalid.'));
    return;
  }
  next();
};

const recordFailedWebhook = async (
  tenantId: TenantDoc['_id'],
  source: IntegrationSource,
  eventId: string,
  payloadHash: string,
  error: unknown,
): Promise<void> => {
  const message = error instanceof Error ? error.message.slice(0, 500) : 'Unknown ingest error';
  await WebhookEvent.findOneAndUpdate(
    { tenantId, source, eventId, status: 'failed' },
    { $set: { payloadHash, error: message } },
  ).then(async (updated) => {
    if (updated) return;
    try {
      await WebhookEvent.create({
        tenantId,
        source,
        eventId,
        payloadHash,
        status: 'failed',
        error: message,
      });
    } catch (createErr) {
      if (!isDuplicateKeyError(createErr)) throw createErr;
    }
  });
};

integrationsRouter.post(
  '/:source/observations',
  rateLimitMiddleware(
    webhookLimiter,
    (req) => `${req.ip ?? 'unknown'}:${req.params.source ?? 'unknown'}`,
  ),
  verifyWebhookSignature,
  validate({ params: IntegrationSourceParamSchema, body: WebhookEnvelopeSchema }),
  async (req, res) => {
    const { source } = validatedParams<{ source: IntegrationSource }>(req);
    const envelope = validatedBody<WebhookEnvelope>(req);

    const tenant = await Tenant.findOne({
      slug: envelope.tenantSlug,
      status: 'active',
    }).lean<TenantDoc>();
    if (!tenant) {
      throw new AppError(401, 'SIGNATURE_INVALID', 'Unknown tenant.');
    }
    assertBaaSigned(tenant);

    const existing = await WebhookEvent.findOne({
      tenantId: tenant._id,
      source,
      eventId: envelope.eventId,
    })
      .select('status')
      .lean<{ status?: string }>();
    if (existing?.status === 'processed') {
      res.status(200).json({ status: 'duplicate', eventId: envelope.eventId });
      return;
    }

    const payloadHash = createHash('sha256')
      .update(req.rawBody ?? Buffer.alloc(0))
      .digest('hex');

    // Parse and validate before marking processed so a failed 400 delivery can
    // be corrected and retried with the same eventId.
    let accepted: CanonicalObservation[];
    let rejected: Array<{ index: number; issues: string[] }>;
    try {
      const adapter = adapters[source];
      const candidates = adapter.parse(envelope.payload);

      accepted = [];
      rejected = [];

      candidates.forEach((candidate, index) => {
        const parsed = CanonicalObservationSchema.safeParse(candidate);
        if (parsed.success) {
          accepted.push(parsed.data);
        } else {
          rejected.push({
            index,
            issues: parsed.error.issues.map(
              (issue) => `${issue.path.map(String).join('.')}: ${issue.message}`,
            ),
          });
        }
      });
    } catch (error) {
      await recordFailedWebhook(tenant._id, source, envelope.eventId, payloadHash, error);
      throw error;
    }

    // Claim idempotency atomically: promote an earlier failed attempt or insert fresh.
    const promoted = await WebhookEvent.findOneAndUpdate(
      { tenantId: tenant._id, source, eventId: envelope.eventId, status: 'failed' },
      { $set: { status: 'processed', payloadHash, error: undefined } },
      { new: true },
    );

    if (!promoted) {
      try {
        await WebhookEvent.create({
          tenantId: tenant._id,
          source,
          eventId: envelope.eventId,
          payloadHash,
          status: 'processed',
        });
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          res.status(200).json({ status: 'duplicate', eventId: envelope.eventId });
          return;
        }
        throw error;
      }
    }

    try {
      const result = await ingestObservations(tenant._id.toString(), source, accepted);

      await WebhookEvent.updateOne(
        { tenantId: tenant._id, source, eventId: envelope.eventId },
        { $set: { observationCount: result.inserted } },
      );

      await recordAudit({
        tenantId: tenant._id.toString(),
        action: 'ingest',
        resourceType: 'webhook',
        resourceId: envelope.eventId,
        changedFields: ['observations'],
        ip: req.ip ?? undefined,
        requestId: req.requestId,
      });

      res.status(202).json({
        status: 'accepted',
        eventId: envelope.eventId,
        inserted: result.inserted,
        duplicates: result.duplicates,
        unmatchedPatients: result.unmatchedPatients,
        rejected,
      });
    } catch (error) {
      await recordFailedWebhook(tenant._id, source, envelope.eventId, payloadHash, error);
      logger.error({ err: error, source, eventId: envelope.eventId }, 'webhook ingest failed');
      throw error;
    }
  },
);
