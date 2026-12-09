import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const patientSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    /** Medical record number as the practice knows it. Unique per tenant. */
    mrn: { type: String, required: true, trim: true, maxlength: 64 },
    firstName: { type: String, required: true, trim: true, maxlength: 100 },
    lastName: { type: String, required: true, trim: true, maxlength: 100 },
    dateOfBirth: { type: Date, required: true },
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },
    program: {
      type: String,
      enum: ['CCM', 'RPM', 'BHI', 'PCM', 'APCM'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['enrolled', 'paused', 'discharged'],
      default: 'enrolled',
      index: true,
    },
    timezone: { type: String, default: 'America/New_York' },
    primaryClinicianId: { type: Schema.Types.ObjectId, ref: 'User' },
    consent: {
      ccmConsentAt: { type: Date },
      rpmConsentAt: { type: Date },
      bhiConsentAt: { type: Date },
    },
    /** Soft delete. Clinical and billing history must stay readable. */
    archivedAt: { type: Date },
  },
  { timestamps: true },
);

patientSchema.index({ tenantId: 1, mrn: 1 }, { unique: true });
patientSchema.index({ tenantId: 1, status: 1, program: 1 });
patientSchema.index({ tenantId: 1, lastName: 1, firstName: 1 });

export type PatientDoc = Doc<InferSchemaType<typeof patientSchema>>;
export const Patient = model('Patient', patientSchema);
