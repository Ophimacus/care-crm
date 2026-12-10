import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

/**
 * Registered OAuth 2.0 / SMART on FHIR application. Public apps rely on PKCE
 * (S256) and exact redirect URI matching.
 */
const oauthClientSchema = new Schema(
  {
    clientId: { type: String, required: true, unique: true, trim: true, maxlength: 100 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    redirectUris: { type: [String], required: true },
    allowedScopes: { type: [String], required: true },
    confidential: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
  },
  { timestamps: true },
);

export type OAuthClientDoc = Doc<InferSchemaType<typeof oauthClientSchema>>;
export const OAuthClient = model('OAuthClient', oauthClientSchema);
