import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const timeEntrySchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    program: { type: String, enum: ['CCM', 'RPM', 'BHI', 'PCM', 'APCM'], required: true },
    serviceDate: { type: Date, required: true },
    /** Billing month key, e.g. "2026-12". Makes monthly reconciliation a single query. */
    billingMonth: { type: String, required: true, index: true },
    minutes: { type: Number, required: true, min: 1, max: 240 },
    activity: {
      type: String,
      enum: ['outreach', 'care_coordination', 'education', 'device_review', 'documentation'],
      required: true,
    },
    note: { type: String, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['draft', 'submitted', 'approved', 'rejected'],
      default: 'submitted',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewReason: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

timeEntrySchema.index({ tenantId: 1, billingMonth: 1, status: 1 });
timeEntrySchema.index({ tenantId: 1, userId: 1, serviceDate: -1 });

export type TimeEntryDoc = Doc<InferSchemaType<typeof timeEntrySchema>>;
export const TimeEntry = model('TimeEntry', timeEntrySchema);
