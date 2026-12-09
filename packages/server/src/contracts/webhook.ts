import { z } from 'zod';

export const IntegrationSourceSchema = z.enum(['fhir', 'hl7v2', 'device']);
export type IntegrationSource = z.infer<typeof IntegrationSourceSchema>;

export const IntegrationSourceParamSchema = z.object({ source: IntegrationSourceSchema }).strict();

/**
 * Webhook envelope. The raw body is HMAC-verified before this schema runs, so a
 * forged payload never reaches the parser.
 */
export const WebhookEnvelopeSchema = z
  .object({
    /** Sender-side unique id. Used for idempotency. */
    eventId: z.string().trim().min(1).max(200),
    /** Tenant the sender is contracted with. Resolved to a tenant before ingest. */
    tenantSlug: z.string().trim().min(2).max(64),
    sentAt: z.string().datetime({ offset: true }),
    payload: z.unknown(),
  })
  .strict();
export type WebhookEnvelope = z.infer<typeof WebhookEnvelopeSchema>;
