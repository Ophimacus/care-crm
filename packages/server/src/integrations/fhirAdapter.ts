import { badRequest } from '../lib/errors.js';
import type { CanonicalObservationInput, VitalType } from '../contracts/observation.js';
import type { IngestAdapter } from './adapter.js';

interface FhirCoding {
  system?: string;
  code?: string;
}

interface FhirQuantity {
  value?: number;
  unit?: string;
}

interface FhirObservation {
  resourceType?: string;
  id?: string;
  code?: { coding?: FhirCoding[] };
  subject?: { reference?: string; identifier?: { value?: string } };
  effectiveDateTime?: string;
  effectivePeriod?: { start?: string };
  valueQuantity?: FhirQuantity;
  component?: Array<{ code?: { coding?: FhirCoding[] }; valueQuantity?: FhirQuantity }>;
}

const LOINC_TO_TYPE: Record<string, VitalType> = {
  '85354-9': 'blood_pressure',
  '8480-6': 'blood_pressure',
  '8462-4': 'blood_pressure',
  '8867-4': 'heart_rate',
  '29463-7': 'weight',
  '2708-6': 'spo2',
  '59408-5': 'spo2',
  '2339-0': 'glucose',
};

const codesOf = (coding?: FhirCoding[]): string[] =>
  (coding ?? []).map((entry) => entry.code).filter((code): code is string => Boolean(code));

const toCanonical = (resource: FhirObservation): CanonicalObservationInput | null => {
  const patientExternalId =
    resource.subject?.identifier?.value ?? resource.subject?.reference?.split('/').pop();
  const measuredAt = resource.effectiveDateTime ?? resource.effectivePeriod?.start;
  if (!patientExternalId || !resource.id || !measuredAt) return null;

  const codes = codesOf(resource.code?.coding);
  const components = resource.component ?? [];
  const componentValue = (code: string): number | undefined =>
    components.find((component) => codesOf(component.code?.coding).includes(code))?.valueQuantity
      ?.value;

  const base = { patientExternalId, measuredAt, externalId: resource.id };

  const isBloodPressure = codes.some((code) => LOINC_TO_TYPE[code] === 'blood_pressure');
  if (isBloodPressure) {
    const systolic =
      componentValue('8480-6') ??
      (codes.includes('8480-6') ? resource.valueQuantity?.value : undefined);
    const diastolic =
      componentValue('8462-4') ??
      (codes.includes('8462-4') ? resource.valueQuantity?.value : undefined);
    if (systolic === undefined || diastolic === undefined) return null;
    return {
      ...base,
      type: 'blood_pressure',
      systolic: Math.round(systolic),
      diastolic: Math.round(diastolic),
    };
  }

  const value = resource.valueQuantity?.value;
  if (value === undefined) return null;

  if (codes.includes('8867-4'))
    return { ...base, type: 'heart_rate', heartRate: Math.round(value) };
  if (codes.includes('29463-7')) return { ...base, type: 'weight', weightKg: value };
  if (codes.includes('2708-6') || codes.includes('59408-5')) {
    return { ...base, type: 'spo2', spo2: Math.round(value) };
  }
  if (codes.includes('2339-0')) return { ...base, type: 'glucose', glucoseMgDl: Math.round(value) };
  return null;
};

/**
 * FHIR R4: accepts a Bundle of Observation resources, or a single Observation.
 * Unknown LOINC codes are ignored, not guessed.
 */
export const fhirAdapter: IngestAdapter = {
  source: 'fhir',
  version: 'R4',

  parse(payload: unknown): CanonicalObservationInput[] {
    if (typeof payload !== 'object' || payload === null) {
      throw badRequest('FHIR payload must be an object.');
    }

    const root = payload as {
      resourceType?: string;
      entry?: Array<{ resource?: FhirObservation }>;
    };
    const resources: FhirObservation[] =
      root.resourceType === 'Bundle'
        ? (root.entry ?? [])
            .map((entry) => entry.resource)
            .filter((r): r is FhirObservation => Boolean(r))
        : [root as FhirObservation];

    const observations = resources.filter((resource) => resource.resourceType === 'Observation');
    if (observations.length === 0) {
      throw badRequest('FHIR payload contains no Observation resources.');
    }

    return observations
      .map(toCanonical)
      .filter((item): item is CanonicalObservationInput => item !== null);
  },
};
