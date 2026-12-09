import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const tenantSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    timezone: { type: String, default: 'America/New_York' },
    /** HIPAA: no tenant is usable without a signed Business Associate Agreement. */
    baaSignedAt: { type: Date },
  },
  { timestamps: true },
);

export type TenantDoc = Doc<InferSchemaType<typeof tenantSchema>>;
export const Tenant = model('Tenant', tenantSchema);
