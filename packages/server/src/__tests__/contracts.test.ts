import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CreateObservationSchema,
  CreatePatientSchema,
  CreateUserSchema,
  OAuthTokenSchema,
  ReviewTimeEntrySchema,
  TASK_TRANSITIONS,
  deriveScopesForRoles,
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

  it('validates account creation payloads and rejects scope smuggling', () => {
    const ok = CreateUserSchema.safeParse({
      email: 'New.Person@Demo-Clinic.TEST',
      displayName: 'New Person',
      password: 'Care#Demo2026!',
      roles: ['billing'],
    });
    assert.equal(ok.success, true);
    if (ok.success) assert.equal(ok.data.email, 'new.person@demo-clinic.test');

    const smuggled = CreateUserSchema.safeParse({
      email: 'evil@demo-clinic.test',
      displayName: 'Evil',
      password: 'Care#Demo2026!',
      roles: ['billing'],
      scopes: ['user/AuditLog.rs'],
    });
    assert.equal(smuggled.success, false);

    const shortPassword = CreateUserSchema.safeParse({
      email: 'short@demo-clinic.test',
      displayName: 'Short',
      password: 'short',
      roles: ['auditor'],
    });
    assert.equal(shortPassword.success, false);
  });

  it('derives least-privilege scopes from roles server-side', () => {
    const billing = deriveScopesForRoles(['billing']);
    assert.ok(billing.includes('user/TimeEntry.write'));
    assert.ok(!billing.includes('patient/Observation.rs'));
    assert.ok(!billing.includes('user/AuditLog.rs'));

    const auditor = deriveScopesForRoles(['auditor']);
    assert.ok(auditor.includes('user/AuditLog.rs'));
    assert.ok(!auditor.includes('user/TimeEntry.write'));

    const admin = deriveScopesForRoles(['org_admin']);
    assert.ok(admin.includes('user/AuditLog.rs'));
    assert.ok(admin.includes('patient/Patient.c'));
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
