import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CreateObservationSchema,
  CreatePatientSchema,
  OAuthTokenSchema,
  ReviewTimeEntrySchema,
  TASK_TRANSITIONS,
} from '../contracts/index.js';

describe('Zod contracts', () => {
  it('accepts valid blood pressure and rejects out-of-bounds or inverted readings', () => {
    const valid = CreateObservationSchema.safeParse({
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 128,
      diastolic: 82,
    });
    assert.equal(valid.success, true);

    const tooHigh = CreateObservationSchema.safeParse({
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 900,
      diastolic: 80,
    });
    assert.equal(tooHigh.success, false);

    const inverted = CreateObservationSchema.safeParse({
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 90,
      diastolic: 110,
    });
    assert.equal(inverted.success, false);

    const future = CreateObservationSchema.safeParse({
      type: 'heart_rate',
      measuredAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      heartRate: 75,
    });
    assert.equal(future.success, false);
  });

  it('rejects unknown keys like tenantId on CreatePatientSchema', () => {
    const res = CreatePatientSchema.safeParse({
      mrn: 'MRN-99',
      firstName: 'Ada',
      lastName: 'Lovelace',
      dateOfBirth: '1980-01-01',
      program: 'CCM',
      tenantId: '650000000000000000000001',
    });
    assert.equal(res.success, false);
  });

  it('requires a reason when rejecting a time entry', () => {
    const bad = ReviewTimeEntrySchema.safeParse({ decision: 'reject' });
    assert.equal(bad.success, false);

    const ok = ReviewTimeEntrySchema.safeParse({
      decision: 'reject',
      reason: 'Missing outreach timestamp',
    });
    assert.equal(ok.success, true);
  });

  it('defines terminal states with no outbound transitions', () => {
    assert.deepEqual(TASK_TRANSITIONS.done, []);
    assert.deepEqual(TASK_TRANSITIONS.cancelled, []);
    assert.ok(TASK_TRANSITIONS.open.includes('in_progress'));
  });

  it('validates PKCE verifier format on OAuthTokenSchema', () => {
    const shortVerifier = OAuthTokenSchema.safeParse({
      grant_type: 'authorization_code',
      code: '0123456789abcdef0123',
      redirect_uri: 'http://127.0.0.1:5173/oauth/callback',
      client_id: 'smart-ehr-demo',
      code_verifier: 'too-short',
    });
    assert.equal(shortVerifier.success, false);
  });
});
