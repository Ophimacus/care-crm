import { z } from 'zod';

export const ProgramSchema = z.enum(['CCM', 'RPM', 'BHI', 'PCM', 'APCM']);
export type Program = z.infer<typeof ProgramSchema>;

export const PatientStatusSchema = z.enum(['enrolled', 'paused', 'discharged']);
export type PatientStatus = z.infer<typeof PatientStatusSchema>;

const NameSchema = z.string().trim().min(1).max(100);

export const CreatePatientSchema = z
  .object({
    mrn: z.string().trim().min(1).max(64),
    firstName: NameSchema,
    lastName: NameSchema,
    /** Calendar date only. Clinical age is derived, never stored. */
    dateOfBirth: z.string().date('Must be YYYY-MM-DD'),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/, 'Must be a dialable phone number')
      .optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    program: ProgramSchema,
    status: PatientStatusSchema.default('enrolled'),
    timezone: z.string().min(1).max(64).default('America/New_York'),
    primaryClinicianId: z
      .string()
      .regex(/^[a-f\d]{24}$/i, 'Must be a 24-character hex id')
      .optional(),
    /** Consent is required before any outreach. Stored as timestamps, not booleans. */
    consent: z
      .object({
        ccmConsentAt: z.string().datetime({ offset: true }).optional(),
        rpmConsentAt: z.string().datetime({ offset: true }).optional(),
        bhiConsentAt: z.string().datetime({ offset: true }).optional(),
      })
      .strict()
      .default({}),
  })
  .strict();
export type CreatePatientInput = z.infer<typeof CreatePatientSchema>;

export const UpdatePatientSchema = CreatePatientSchema.partial().strict();
export type UpdatePatientInput = z.infer<typeof UpdatePatientSchema>;

export const ListPatientsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().min(1).max(100).optional(),
    status: PatientStatusSchema.optional(),
    program: ProgramSchema.optional(),
  })
  .strict();
export type ListPatientsQuery = z.infer<typeof ListPatientsQuerySchema>;
