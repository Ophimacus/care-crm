import { Schema, model, type InferSchemaType } from 'mongoose';
import type { CreatedDoc } from '../lib/doc.js';

/**
 * Rotating refresh tokens. Only the HMAC hash is stored. Reuse of an already
 * rotated token revokes the whole token family.
 */
const refreshTokenSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    familyId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    amr: { type: [String], default: ['pwd'] },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedByHash: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ tenantId: 1, userId: 1, familyId: 1 });

export type RefreshTokenDoc = CreatedDoc<InferSchemaType<typeof refreshTokenSchema>>;
export const RefreshToken = model('RefreshToken', refreshTokenSchema);
