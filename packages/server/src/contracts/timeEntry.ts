import { z } from 'zod';
import { ObjectIdSchema } from './common.js';
import { ProgramSchema } from './patient.js';

export const TimeEntryStatusSchema = z.enum(['draft', 'submitted', 'approved', 'rejected']);
export type TimeEntryStatus = z.infer<typeof TimeEntryStatusSchema>;

export const CreateTimeEntrySchema = z
  .object({
    patientId: ObjectIdSchema,
    program: ProgramSchema,
    /** Service date, not the day the note was typed. */
    serviceDate: z.string().date('Must be YYYY-MM-DD'),
    minutes: z.number().int().min(1).max(240, 'A single entry cannot exceed 240 minutes'),
    activity: z.enum([
      'outreach',
      'care_coordination',
      'education',
      'device_review',
      'documentation',
    ]),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
export type CreateTimeEntryInput = z.infer<typeof CreateTimeEntrySchema>;

export const ReviewTimeEntrySchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict()
  .refine((value) => value.decision !== 'reject' || Boolean(value.reason), {
    message: 'A reason is required to reject an entry',
    path: ['reason'],
  });
export type ReviewTimeEntryInput = z.infer<typeof ReviewTimeEntrySchema>;

export const ListTimeEntriesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: TimeEntryStatusSchema.optional(),
    patientId: ObjectIdSchema.optional(),
    userId: ObjectIdSchema.optional(),
    /** Billing month, e.g. 2026-12. */
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Must be YYYY-MM')
      .optional(),
  })
  .strict();
export type ListTimeEntriesQuery = z.infer<typeof ListTimeEntriesQuerySchema>;
