import { z } from 'zod';
import { IsoDateTimeSchema } from './common.js';

export const VitalTypeSchema = z.enum([
  'blood_pressure',
  'heart_rate',
  'weight',
  'spo2',
  'glucose',
]);
export type VitalType = z.infer<typeof VitalTypeSchema>;

export const ObservationSourceSchema = z.enum(['manual', 'device', 'ehr_fhir', 'ehr_hl7v2']);
export type ObservationSource = z.infer<typeof ObservationSourceSchema>;

const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

/**
 * Physiological bounds. These are the boundary guard for vitals: a systolic of
 * 900 is a data-quality incident, not a reading, and must never be persisted.
 */
export const CreateObservationSchema = z
  .object({
    type: VitalTypeSchema,
    measuredAt: IsoDateTimeSchema,
    systolic: z.number().int().min(40).max(300).optional(),
    diastolic: z.number().int().min(20).max(200).optional(),
    heartRate: z.number().int().min(20).max(300).optional(),
    weightKg: z.number().min(1).max(500).optional(),
    spo2: z.number().int().min(50).max(100).optional(),
    glucoseMgDl: z.number().int().min(10).max(1000).optional(),
    deviceId: z.string().trim().max(120).optional(),
    note: z.string().trim().max(2000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const now = Date.now();
    const measuredAt = value.measuredAt.getTime();

    if (measuredAt > now + MAX_FUTURE_SKEW_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['measuredAt'],
        message: 'measuredAt cannot be in the future',
      });
    }
    if (measuredAt < now - MAX_AGE_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['measuredAt'],
        message: 'measuredAt is older than 365 days',
      });
    }

    const require = (
      field: 'systolic' | 'diastolic' | 'heartRate' | 'weightKg' | 'spo2' | 'glucoseMgDl',
    ) => {
      if (value[field] === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${field} is required for type "${value.type}"`,
        });
      }
    };

    switch (value.type) {
      case 'blood_pressure':
        require('systolic');
        require('diastolic');
        if (
          value.systolic !== undefined &&
          value.diastolic !== undefined &&
          value.diastolic >= value.systolic
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['diastolic'],
            message: 'diastolic must be lower than systolic',
          });
        }
        break;
      case 'heart_rate':
        require('heartRate');
        break;
      case 'weight':
        require('weightKg');
        break;
      case 'spo2':
        require('spo2');
        break;
      case 'glucose':
        require('glucoseMgDl');
        break;
    }
  });
export type CreateObservationInput = z.infer<typeof CreateObservationSchema>;

export const ListObservationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    type: VitalTypeSchema.optional(),
    from: IsoDateTimeSchema.optional(),
    to: IsoDateTimeSchema.optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be before to',
    path: ['from'],
  });
export type ListObservationsQuery = z.infer<typeof ListObservationsQuerySchema>;

/**
 * Canonical shape produced by every integration adapter. Adapters translate
 * vendor payloads into this; the API validates it again before persisting.
 */
export const CanonicalObservationSchema = z
  .object({
    patientExternalId: z.string().trim().min(1).max(120),
    type: VitalTypeSchema,
    measuredAt: IsoDateTimeSchema,
    systolic: z.number().int().min(40).max(300).optional(),
    diastolic: z.number().int().min(20).max(200).optional(),
    heartRate: z.number().int().min(20).max(300).optional(),
    weightKg: z.number().min(1).max(500).optional(),
    spo2: z.number().int().min(50).max(100).optional(),
    glucoseMgDl: z.number().int().min(10).max(1000).optional(),
    deviceId: z.string().trim().max(120).optional(),
    externalId: z.string().trim().min(1).max(200),
  })
  .strict();
export type CanonicalObservation = z.infer<typeof CanonicalObservationSchema>;
/** What an adapter emits: raw strings, before the boundary guard normalises them. */
export type CanonicalObservationInput = z.input<typeof CanonicalObservationSchema>;
