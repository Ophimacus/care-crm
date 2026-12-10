import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deviceAdapter } from '../integrations/deviceAdapter.js';
import { fhirAdapter } from '../integrations/fhirAdapter.js';
import { hl7Adapter } from '../integrations/hl7Adapter.js';

describe('Governed integration adapters', () => {
  it('parses FHIR R4 Bundle observations', () => {
    const items = fhirAdapter.parse({
      resourceType: 'Bundle',
      entry: [
        {
          resource: {
            resourceType: 'Observation',
            id: 'obs-1',
            code: { coding: [{ code: '85354-9' }] },
            subject: { identifier: { value: 'MRN-1001' } },
            effectiveDateTime: '2026-12-09T10:00:00Z',
            component: [
              { code: { coding: [{ code: '8480-6' }] }, valueQuantity: { value: 130 } },
              { code: { coding: [{ code: '8462-4' }] }, valueQuantity: { value: 84 } },
            ],
          },
        },
      ],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0]?.type, 'blood_pressure');
    assert.equal(items[0]?.systolic, 130);
    assert.equal(items[0]?.diastolic, 84);
  });

  it('groups HL7 v2 ORU^R01 OBX segments by OBX-4', () => {
    const msg = [
      'MSH|^~\\&|EHR|FAC|CRM|FAC|20261209120000||ORU^R01|MSG1|P|2.5.1',
      'PID|1||MRN-1002||Okafor^James',
      'OBX|1|NM|8480-6^Systolic|1|136|mmHg|||||F|||20261209120000',
      'OBX|2|NM|8462-4^Diastolic|1|88|mmHg|||||F|||20261209120000',
    ].join('\r');
    const items = hl7Adapter.parse(msg);
    assert.equal(items.length, 1);
    assert.equal(items[0]?.patientExternalId, 'MRN-1002');
    assert.equal(items[0]?.systolic, 136);
    assert.equal(items[0]?.diastolic, 88);
  });

  it('converts pounds to kilograms on device gateway weight readings', () => {
    const items = deviceAdapter.parse({
      deviceId: 'scale-09',
      readings: [
        {
          id: 'r1',
          patientId: 'MRN-1001',
          type: 'weight',
          value: 165,
          unit: 'lb',
          measuredAt: '2026-12-09T12:00:00Z',
        },
      ],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0]?.weightKg, 74.84);
  });
});
