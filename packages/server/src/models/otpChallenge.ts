import { Schema, model, type InferSchemaType } from 'mongoose';
import type { CreatedDoc } from '../lib/doc.js';

/**
 * A single live email one-time code. Only the hash is stored. The TTL index
 * deletes the row after it expires; reads still check `expiresAt` because
 * MongoDB sweeps the collection about once a minute.
 */
const otpChallengeSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    consumedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

otpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpChallengeSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });

export type OtpChallengeDoc = CreatedDoc<InferSchemaType<typeof otpChallengeSchema>>;
export const OtpChallenge = model('OtpChallenge', otpChallengeSchema);
