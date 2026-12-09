import { Schema, model, type InferSchemaType } from 'mongoose';
import type { Doc } from '../lib/doc.js';

const noteSchema = new Schema(
  {
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const taskSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    type: {
      type: String,
      enum: ['outreach', 'care_plan_review', 'billing_exception', 'time_reconciliation'],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 4000 },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'blocked', 'done', 'cancelled'],
      default: 'open',
      index: true,
    },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    dueAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date },
    notes: { type: [noteSchema], default: [] },
  },
  { timestamps: true },
);

taskSchema.index({ tenantId: 1, status: 1, dueAt: 1 });
taskSchema.index({ tenantId: 1, assigneeId: 1, status: 1 });

export type TaskDoc = Doc<InferSchemaType<typeof taskSchema>>;
export const Task = model('Task', taskSchema);
