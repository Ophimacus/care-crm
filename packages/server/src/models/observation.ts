import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const observationSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    type: {
      type: String,
      enum: ['blood_pressure', 'heart_rate', 'weight', 'spo2', 'glucose'],
      required: true,
    },
    measuredAt: { type: Date, required: true },
    systolic: { type: Number, min: 40, max: 300 },
    diastolic: { type: Number, min: 20, max: 200 },
    heartRate: { type: Number, min: 20, max: 300 },
    weightKg: { type: Number, min: 1, max: 500 },
    spo2: { type: Number, min: 50, max: 100 },
    glucoseMgDl: { type: Number, min: 10, max: 1000 },
    source: {
      type: String,
      enum: ['manual', 'device', 'ehr_fhir', 'ehr_hl7v2'],
      required: true,
    },
    deviceId: { type: String, trim: true, maxlength: 120 },
    /** Sender-side id. Unique per tenant + source, which makes ingest idempotent. */
    externalId: { type: String, trim: true, maxlength: 200 },
    note: { type: String, trim: true, maxlength: 2000 },
    /** Data-quality markers only. No clinical interpretation is stored here. */
    flags: { type: [String], default: [] },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

observationSchema.index({ tenantId: 1, patientId: 1, measuredAt: -1 });
observationSchema.index(
  { tenantId: 1, source: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } },
);

export type ObservationDoc = Doc<InferSchemaType<typeof observationSchema>>;
export const Observation = model('Observation', observationSchema);
