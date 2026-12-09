import { badRequest } from '../lib/errors.js';
import type { CanonicalObservationInput } from '../contracts/observation.js';
import type { IngestAdapter } from './adapter.js';

const FIELD_SEPARATOR = '|';
const COMPONENT_SEPARATOR = '^';

const component = (value: string | undefined, index = 0): string =>
  (value ?? '').split(COMPONENT_SEPARATOR)[index] ?? '';

/** HL7 v2 timestamp (YYYYMMDDHHMMSS) to ISO-8601 UTC. */
const toIso = (value: string | undefined): string | null => {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const year = digits.slice(0, 4);
  const month = digits.slice(4, 6);
  const day = digits.slice(6, 8);
  const hour = digits.slice(8, 10) || '00';
  const minute = digits.slice(10, 12) || '00';
  const second = digits.slice(12, 14) || '00';
  return `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
};

const LOINC_TO_FIELD: Record<string, 'systolic' | 'diastolic' | 'heartRate' | 'weightKg' | 'spo2' | 'glucoseMgDl'> = {
  '8480-6': 'systolic',
  '8462-4': 'diastolic',
  '8867-4': 'heartRate',
  '29463-7': 'weightKg',
  '2708-6': 'spo2',
  '59408-5': 'spo2',
  '2339-0': 'glucoseMgDl',
};

interface Group {
  measuredAt: string;
  values: Partial<Record<'systolic' | 'diastolic' | 'heartRate' | 'weightKg' | 'spo2' | 'glucoseMgDl', number>>;
}

/**
 * HL7 v2 ORU^R01: reads PID-3 for the patient and OBX segments for results.
 * OBX-4 (observation sub-id) groups a blood-pressure panel together.
 */
export const hl7Adapter: IngestAdapter = {
  source: 'hl7v2',
  version: '2.5.1',

  parse(payload: unknown): CanonicalObservationInput[] {
    if (typeof payload !== 'string') {
      throw badRequest('HL7 v2 payload must be a raw message string.');
    }

    const segments = payload.split(/\r\n|\r|\n/).filter((segment) => segment.trim().length > 0);
    const msh = segments.find((segment) => segment.startsWith('MSH'));
    if (!msh) throw badRequest('HL7 message has no MSH segment.');

    const mshFields = msh.split(FIELD_SEPARATOR);
    const messageControlId = mshFields[9] || `msg-${Date.now()}`;
    const messageTime = toIso(mshFields[6]) ?? new Date().toISOString();

    const pid = segments.find((segment) => segment.startsWith('PID'));
    if (!pid) throw badRequest('HL7 message has no PID segment.');
    const patientExternalId = component(pid.split(FIELD_SEPARATOR)[3]);
    if (!patientExternalId) throw badRequest('PID-3 (patient id) is missing.');

    const groups = new Map<string, Group>();
    let index = 0;

    for (const segment of segments) {
      if (!segment.startsWith('OBX')) continue;
      const fields = segment.split(FIELD_SEPARATOR);
      const code = component(fields[3]);
      const field = LOINC_TO_FIELD[code];
      if (!field) continue;

      const rawValue = Number.parseFloat(component(fields[5]));
      if (!Number.isFinite(rawValue)) continue;

      const subId = fields[4] || toIso(fields[14]) || messageTime;
      const measuredAt = toIso(fields[14]) ?? messageTime;

      const group = groups.get(subId) ?? { measuredAt, values: {} };
      group.values[field] = rawValue;
      groups.set(subId, group);
      index += 1;
    }

    if (groups.size === 0) {
      throw badRequest('HL7 message contains no supported OBX results.');
    }

    const results: CanonicalObservationInput[] = [];
    let position = 0;

    for (const group of groups.values()) {
      position += 1;
      const externalId = `${messageControlId}-${position}`;
      const { systolic, diastolic, heartRate, weightKg, spo2, glucoseMgDl } = group.values;

      if (systolic !== undefined && diastolic !== undefined) {
        results.push({
          patientExternalId,
          measuredAt: group.measuredAt,
          externalId,
          type: 'blood_pressure',
          systolic: Math.round(systolic),
          diastolic: Math.round(diastolic),
        });
        continue;
      }
      if (heartRate !== undefined) {
        results.push({
          patientExternalId,
          measuredAt: group.measuredAt,
          externalId,
          type: 'heart_rate',
          heartRate: Math.round(heartRate),
        });
        continue;
      }
      if (weightKg !== undefined) {
        results.push({
          patientExternalId,
          measuredAt: group.measuredAt,
          externalId,
          type: 'weight',
          weightKg,
        });
        continue;
      }
      if (spo2 !== undefined) {
        results.push({
          patientExternalId,
          measuredAt: group.measuredAt,
          externalId,
          type: 'spo2',
          spo2: Math.round(spo2),
        });
        continue;
      }
      if (glucoseMgDl !== undefined) {
        results.push({
          patientExternalId,
          measuredAt: group.measuredAt,
          externalId,
          type: 'glucose',
          glucoseMgDl: Math.round(glucoseMgDl),
        });
      }
    }

    if (results.length === 0) {
      throw badRequest('HL7 message contains no complete results.');
    }
    return results;
  },
};
