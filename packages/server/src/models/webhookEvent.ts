import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

/**
 * Idempotency ledger for inbound webhooks. A retried delivery from an EHR or a
 * device gateway must not create a second observation.
 */
const webhookEventSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    source: { type: String, enum: ['fhir', 'hl7v2', 'device'], required: true },
    eventId: { type: String, required: true, maxlength: 200 },
    payloadHash: { type: String, required: true, maxlength: 128 },
    status: { type: String, enum: ['processed', 'failed', 'duplicate'], default: 'processed' },
    observationCount: { type: Number, default: 0 },
    error: { type: String, maxlength: 500 },
  },
  { timestamps: true },
);

webhookEventSchema.index({ tenantId: 1, source: 1, eventId: 1 }, { unique: true });

export type WebhookEventDoc = Doc<InferSchemaType<typeof webhookEventSchema>>;
export const WebhookEvent = model('WebhookEvent', webhookEventSchema);
