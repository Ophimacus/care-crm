import mongoose, { Types } from 'mongoose';
import { paginationMeta, toSkip } from '../contracts/common.js';
import type {
  CanonicalObservation,
  CreateObservationInput,
  ListObservationsQuery,
  ObservationSource,
} from '../contracts/observation.js';
import { notFound } from '../lib/errors.js';
import { Observation, type ObservationDoc } from '../models/observation.js';
import { Patient, type PatientDoc } from '../models/patient.js';
import { assertPatientInTenant } from './patientService.js';

export interface ObservationDto {
  id: string;
  patientId: string;
  type: string;
  measuredAt: string;
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
  weightKg?: number;
  spo2?: number;
  glucoseMgDl?: number;
  source: string;
  deviceId?: string;
  note?: string;
  createdAt: string;
}

const toDto = (doc: ObservationDoc): ObservationDto => ({
  id: String(doc._id),
  patientId: String(doc.patientId),
  type: doc.type,
  measuredAt: new Date(doc.measuredAt).toISOString(),
  systolic: doc.systolic ?? undefined,
  diastolic: doc.diastolic ?? undefined,
  heartRate: doc.heartRate ?? undefined,
  weightKg: doc.weightKg ?? undefined,
  spo2: doc.spo2 ?? undefined,
  glucoseMgDl: doc.glucoseMgDl ?? undefined,
  source: doc.source,
  deviceId: doc.deviceId ?? undefined,
  note: doc.note ?? undefined,
  createdAt: new Date(doc.createdAt).toISOString(),
});

const tenantFilter = (tenantId: string) => ({ tenantId: new Types.ObjectId(tenantId) });

export async function createObservation(
  tenantId: string,
  patientId: string,
  input: CreateObservationInput,
  actorId: string,
): Promise<ObservationDto> {
  await assertPatientInTenant(tenantId, patientId);

  const doc = await Observation.create({
    ...tenantFilter(tenantId),
    patientId: new Types.ObjectId(patientId),
    type: input.type,
    measuredAt: input.measuredAt,
    systolic: input.systolic,
    diastolic: input.diastolic,
    heartRate: input.heartRate,
    weightKg: input.weightKg,
    spo2: input.spo2,
    glucoseMgDl: input.glucoseMgDl,
    source: 'manual',
    deviceId: input.deviceId,
    note: input.note,
    recordedBy: new Types.ObjectId(actorId),
  });

  return toDto(doc.toObject() as unknown as ObservationDoc);
}

export async function listObservations(
  tenantId: string,
  patientId: string,
  query: ListObservationsQuery,
) {
  await assertPatientInTenant(tenantId, patientId);

  const filter: Record<string, unknown> = {
    ...tenantFilter(tenantId),
    patientId: new Types.ObjectId(patientId),
  };
  if (query.type) filter.type = query.type;
  if (query.from || query.to) {
    filter.measuredAt = mongoose.trusted({
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    });
  }

  const [docs, total] = await Promise.all([
    Observation.find(filter)
      .sort({ measuredAt: -1 })
      .skip(toSkip(query.page, query.limit))
      .limit(query.limit)
      .lean<ObservationDoc[]>(),
    Observation.countDocuments(filter),
  ]);

  return { data: docs.map(toDto), meta: paginationMeta(query.page, query.limit, total) };
}

export interface IngestResult {
  inserted: number;
  duplicates: number;
  unmatchedPatients: string[];
}

const SOURCE_MAP: Record<'fhir' | 'hl7v2' | 'device', ObservationSource> = {
  fhir: 'ehr_fhir',
  hl7v2: 'ehr_hl7v2',
  device: 'device',
};

/**
 * Idempotent ingest. The unique index on (tenantId, source, externalId) plus an
 * upsert means a retried webhook cannot duplicate a reading.
 */
export async function ingestObservations(
  tenantId: string,
  source: 'fhir' | 'hl7v2' | 'device',
  items: CanonicalObservation[],
): Promise<IngestResult> {
  if (items.length === 0) return { inserted: 0, duplicates: 0, unmatchedPatients: [] };

  const externalIds = [...new Set(items.map((item) => item.patientExternalId))];
  const patients = await Patient.find({
    ...tenantFilter(tenantId),
    mrn: mongoose.trusted({ $in: externalIds }),
    archivedAt: null,
  }).lean<PatientDoc[]>();

  const patientByMrn = new Map(patients.map((patient) => [patient.mrn, patient]));
  const unmatched = new Set<string>();
  const observationSource = SOURCE_MAP[source];

  const operations = items.flatMap((item) => {
    const patient = patientByMrn.get(item.patientExternalId);
    if (!patient) {
      unmatched.add(item.patientExternalId);
      return [];
    }
    return [
      {
        updateOne: {
          filter: {
            ...tenantFilter(tenantId),
            source: observationSource,
            externalId: item.externalId,
          },
          update: {
            $setOnInsert: {
              ...tenantFilter(tenantId),
              patientId: patient._id,
              type: item.type,
              measuredAt: item.measuredAt,
              systolic: item.systolic,
              diastolic: item.diastolic,
              heartRate: item.heartRate,
              weightKg: item.weightKg,
              spo2: item.spo2,
              glucoseMgDl: item.glucoseMgDl,
              source: observationSource,
              deviceId: item.deviceId,
              externalId: item.externalId,
            },
          },
          upsert: true,
        },
      },
    ];
  });

  if (operations.length === 0) {
    return { inserted: 0, duplicates: 0, unmatchedPatients: [...unmatched] };
  }

  const result = await Observation.bulkWrite(operations, { ordered: false });
  const inserted = result.upsertedCount ?? 0;

  return {
    inserted,
    duplicates: operations.length - inserted,
    unmatchedPatients: [...unmatched],
  };
}

export async function getObservation(
  tenantId: string,
  observationId: string,
): Promise<ObservationDto> {
  const doc = await Observation.findOne({
    _id: observationId,
    ...tenantFilter(tenantId),
  }).lean<ObservationDoc>();
  if (!doc) throw notFound('Observation');
  return toDto(doc);
}
