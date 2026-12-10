import { Schema, model, type InferSchemaType } from 'mongoose';
import type { CreatedDoc } from '../lib/doc.js';

/**
 * Short-lived, single-use OAuth 2.0 authorization code bound to a PKCE S256
 * code challenge. Only the HMAC hash of the code is stored.
 */
const authCodeSchema = new Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    clientId: { type: String, required: true, index: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    redirectUri: { type: String, required: true },
    scopes: { type: [String], required: true },
    amr: { type: [String], required: true },
    codeChallenge: { type: String, required: true },
    codeChallengeMethod: { type: String, enum: ['S256'], default: 'S256' },
    nonce: { type: String },
    launchPatientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

authCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AuthCodeDoc = CreatedDoc<InferSchemaType<typeof authCodeSchema>>;
export const AuthCode = model('AuthCode', authCodeSchema);
