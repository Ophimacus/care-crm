import { Schema, model, type InferSchemaType } from 'mongoose';
import type { CreatedDoc } from '../lib/doc.js';

/**
 * Append-only audit trail. HIPAA §164.312(b) requires that access to ePHI is
 * recorded. There is no update or delete path for this collection.
 */
const auditLogSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRoles: { type: [String], default: [] },
    action: {
      type: String,
      enum: [
        'create',
        'read',
        'update',
        'delete',
        'login',
        'login_failed',
        'token_refresh',
        'logout',
        'otp_request',
        'ingest',
        'review',
      ],
      required: true,
    },
    resourceType: {
      type: String,
      enum: [
        'patient',
        'observation',
        'task',
        'time_entry',
        'user',
        'tenant',
        'session',
        'webhook',
      ],
      required: true,
    },
    resourceId: { type: String },
    /** Field names that changed, never the values. Keeps PHI out of the audit store. */
    changedFields: { type: [String], default: [] },
    outcome: { type: String, enum: ['success', 'failure'], default: 'success' },
    ip: { type: String, maxlength: 64 },
    requestId: { type: String, maxlength: 64 },
    /** Monotonic per-tenant sequence number + SHA-256 hash chain. */
    seq: { type: Number, min: 1 },
    prevHash: { type: String, maxlength: 128 },
    entryHash: { type: String, maxlength: 128 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ tenantId: 1, createdAt: -1 });
auditLogSchema.index({ tenantId: 1, seq: -1 });
auditLogSchema.index(
  { tenantId: 1, seq: 1 },
  { unique: true, partialFilterExpression: { seq: { $type: 'number' } } },
);
auditLogSchema.index({ tenantId: 1, resourceType: 1, resourceId: 1, createdAt: -1 });

export type AuditLogDoc = CreatedDoc<InferSchemaType<typeof auditLogSchema>>;
export const AuditLog = model('AuditLog', auditLogSchema);
