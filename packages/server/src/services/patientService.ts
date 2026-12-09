import { Types } from 'mongoose';
import { paginationMeta, toSkip } from '../contracts/common.js';
import type {
  CreatePatientInput,
  ListPatientsQuery,
  UpdatePatientInput,
} from '../contracts/patient.js';
import { badRequest, conflict, isDuplicateKeyError, notFound } from '../lib/errors.js';
import { Patient, type PatientDoc } from '../models/patient.js';

export interface PatientDto {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  phone?: string;
  email?: string;
  program: string;
  status: string;
  timezone: string;
  primaryClinicianId?: string;
  consent: { ccmConsentAt?: string; rpmConsentAt?: string; bhiConsentAt?: string };
  createdAt: string;
  updatedAt: string;
}

const iso = (value?: Date | null): string | undefined =>
  value ? new Date(value).toISOString() : undefined;

const toDto = (doc: PatientDoc): PatientDto => ({
  id: String(doc._id),
  mrn: doc.mrn,
  firstName: doc.firstName,
  lastName: doc.lastName,
  dateOfBirth: new Date(doc.dateOfBirth).toISOString().slice(0, 10),
  phone: doc.phone ?? undefined,
  email: doc.email ?? undefined,
  program: doc.program,
  status: doc.status,
  timezone: doc.timezone ?? 'America/New_York',
  primaryClinicianId: doc.primaryClinicianId ? String(doc.primaryClinicianId) : undefined,
  consent: {
    ccmConsentAt: iso(doc.consent?.ccmConsentAt),
    rpmConsentAt: iso(doc.consent?.rpmConsentAt),
    bhiConsentAt: iso(doc.consent?.bhiConsentAt),
  },
  createdAt: new Date(doc.createdAt).toISOString(),
  updatedAt: new Date(doc.updatedAt).toISOString(),
});

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every query starts with the tenant from the token. There is no other path in. */
const tenantFilter = (tenantId: string) => ({ tenantId: new Types.ObjectId(tenantId) });

export async function listPatients(tenantId: string, query: ListPatientsQuery) {
  const filter: Record<string, unknown> = { ...tenantFilter(tenantId), archivedAt: null };
  if (query.status) filter.status = query.status;
  if (query.program) filter.program = query.program;
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ mrn: rx }, { firstName: rx }, { lastName: rx }];
  }

  const [docs, total] = await Promise.all([
    Patient.find(filter)
      .sort({ lastName: 1, firstName: 1 })
      .skip(toSkip(query.page, query.limit))
      .limit(query.limit)
      .lean<PatientDoc[]>(),
    Patient.countDocuments(filter),
  ]);

  return { data: docs.map(toDto), meta: paginationMeta(query.page, query.limit, total) };
}

export async function getPatient(tenantId: string, patientId: string): Promise<PatientDto> {
  const doc = await Patient.findOne({
    _id: patientId,
    ...tenantFilter(tenantId),
    archivedAt: null,
  }).lean<PatientDoc>();
  if (!doc) throw notFound('Patient');
  return toDto(doc);
}

/** Cross-tenant ids must look like missing records, not forbidden ones. */
export async function assertPatientInTenant(tenantId: string, patientId: string): Promise<void> {
  const exists = await Patient.exists({
    _id: patientId,
    ...tenantFilter(tenantId),
    archivedAt: null,
  });
  if (!exists) throw notFound('Patient');
}

export async function createPatient(
  tenantId: string,
  input: CreatePatientInput,
): Promise<PatientDto> {
  try {
    const doc = await Patient.create({
      ...tenantFilter(tenantId),
      mrn: input.mrn,
      firstName: input.firstName,
      lastName: input.lastName,
      dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00.000Z`),
      phone: input.phone,
      email: input.email,
      program: input.program,
      status: input.status,
      timezone: input.timezone,
      primaryClinicianId: input.primaryClinicianId
        ? new Types.ObjectId(input.primaryClinicianId)
        : undefined,
      consent: {
        ccmConsentAt: input.consent.ccmConsentAt ? new Date(input.consent.ccmConsentAt) : undefined,
        rpmConsentAt: input.consent.rpmConsentAt ? new Date(input.consent.rpmConsentAt) : undefined,
        bhiConsentAt: input.consent.bhiConsentAt ? new Date(input.consent.bhiConsentAt) : undefined,
      },
    });
    return toDto(doc.toObject() as unknown as PatientDoc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflict('A patient with this MRN already exists in this practice.');
    }
    throw error;
  }
}

export async function updatePatient(
  tenantId: string,
  patientId: string,
  input: UpdatePatientInput,
): Promise<PatientDto> {
  const set: Record<string, unknown> = {};

  if (input.mrn !== undefined) set.mrn = input.mrn;
  if (input.firstName !== undefined) set.firstName = input.firstName;
  if (input.lastName !== undefined) set.lastName = input.lastName;
  if (input.dateOfBirth !== undefined) {
    set.dateOfBirth = new Date(`${input.dateOfBirth}T00:00:00.000Z`);
  }
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.email !== undefined) set.email = input.email;
  if (input.program !== undefined) set.program = input.program;
  if (input.status !== undefined) set.status = input.status;
  if (input.timezone !== undefined) set.timezone = input.timezone;
  if (input.primaryClinicianId !== undefined) {
    set.primaryClinicianId = new Types.ObjectId(input.primaryClinicianId);
  }
  if (input.consent) {
    for (const key of ['ccmConsentAt', 'rpmConsentAt', 'bhiConsentAt'] as const) {
      const value = input.consent[key];
      if (value !== undefined) set[`consent.${key}`] = new Date(value);
    }
  }

  if (Object.keys(set).length === 0) {
    throw badRequest('No updatable fields were provided.');
  }

  try {
    const doc = await Patient.findOneAndUpdate(
      { _id: patientId, ...tenantFilter(tenantId), archivedAt: null },
      { $set: set },
      { new: true, runValidators: true },
    ).lean<PatientDoc>();
    if (!doc) throw notFound('Patient');
    return toDto(doc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflict('A patient with this MRN already exists in this practice.');
    }
    throw error;
  }
}

/** Soft delete. Billing and clinical history must remain readable. */
export async function archivePatient(tenantId: string, patientId: string): Promise<void> {
  const doc = await Patient.findOneAndUpdate(
    { _id: patientId, ...tenantFilter(tenantId), archivedAt: null },
    { $set: { archivedAt: new Date(), status: 'discharged' } },
    { new: true },
  ).lean<PatientDoc>();
  if (!doc) throw notFound('Patient');
}

export const patientChangedFields = (input: UpdatePatientInput): string[] =>
  Object.keys(input).filter((key) => input[key as keyof UpdatePatientInput] !== undefined);
