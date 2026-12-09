import { badRequest } from '../lib/errors.js';
import type { CanonicalObservationInput } from '../contracts/observation.js';
import type { IngestAdapter } from './adapter.js';

interface DeviceReading {
  id?: string;
  patientId?: string;
  type?: string;
  value?: number;
  unit?: string;
  systolic?: number;
  diastolic?: number;
  measuredAt?: string;
}

interface DevicePayload {
  deviceId?: string;
  readings?: DeviceReading[];
}

const LB_TO_KG = 0.45359237;

/**
 * Cellular medical device gateway. Devices are dumb on purpose: they send a
 * reading, we own the mapping, the unit conversion and the bounds check.
 */
export const deviceAdapter: IngestAdapter = {
  source: 'device',
  version: 'gateway-v1',

  parse(payload: unknown): CanonicalObservationInput[] {
    if (typeof payload !== 'object' || payload === null) {
      throw badRequest('Device payload must be an object.');
    }

    const { deviceId, readings } = payload as DevicePayload;
    if (!deviceId) throw badRequest('Device payload has no deviceId.');
    if (!Array.isArray(readings) || readings.length === 0) {
      throw badRequest('Device payload has no readings.');
    }

    const results: CanonicalObservationInput[] = [];

    readings.forEach((reading, index) => {
      if (!reading.patientId || !reading.measuredAt) {
        throw badRequest(`Reading ${index} is missing patientId or measuredAt.`);
      }
      const externalId = reading.id ?? `${deviceId}-${reading.measuredAt}-${index}`;
      const base = {
        patientExternalId: reading.patientId,
        measuredAt: reading.measuredAt,
        externalId,
        deviceId,
      };

      switch (reading.type) {
        case 'blood_pressure': {
          if (reading.systolic === undefined || reading.diastolic === undefined) {
            throw badRequest(`Reading ${index} is a blood pressure without both values.`);
          }
          results.push({
            ...base,
            type: 'blood_pressure',
            systolic: Math.round(reading.systolic),
            diastolic: Math.round(reading.diastolic),
          });
          break;
        }
        case 'heart_rate':
        case 'spo2':
        case 'glucose': {
          if (reading.value === undefined) {
            throw badRequest(`Reading ${index} has no value.`);
          }
          const value = Math.round(reading.value);
          if (reading.type === 'heart_rate')
            results.push({ ...base, type: 'heart_rate', heartRate: value });
          if (reading.type === 'spo2') results.push({ ...base, type: 'spo2', spo2: value });
          if (reading.type === 'glucose')
            results.push({ ...base, type: 'glucose', glucoseMgDl: value });
          break;
        }
        case 'weight': {
          if (reading.value === undefined) {
            throw badRequest(`Reading ${index} has no value.`);
          }
          const weightKg = reading.unit === 'lb' ? reading.value * LB_TO_KG : reading.value;
          results.push({ ...base, type: 'weight', weightKg: Number(weightKg.toFixed(2)) });
          break;
        }
        default:
          throw badRequest(`Reading ${index} has an unsupported type "${reading.type ?? 'none'}".`);
      }
    });

    return results;
  },
};
