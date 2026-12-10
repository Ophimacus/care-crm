import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const userSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    displayName: { type: String, required: true, trim: true, maxlength: 120 },
    roles: {
      type: [String],
      enum: ['org_admin', 'care_coordinator', 'clinician', 'billing', 'auditor'],
      required: true,
      validate: {
        validator: (value: string[]) => value.length > 0,
        message: 'A user needs at least one role',
      },
    },
    scopes: { type: [String], default: [] },
    passwordHash: { type: String, required: true, select: false },
    /** Base32 TOTP secret. Never returned by any endpoint. */
    mfaSecret: { type: String, select: false },
    /** Last consumed 30-second TOTP counter step, preventing same-window replay. */
    lastTotpStep: { type: Number, select: false },
    mfaEnabled: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

// Email is unique inside a tenant, not globally: two practices may employ the same person.
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });

export type UserDoc = Doc<InferSchemaType<typeof userSchema>>;
export const User = model('User', userSchema);
