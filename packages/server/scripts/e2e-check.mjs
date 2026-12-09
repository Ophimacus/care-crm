/**
 * End-to-end check. Starts an in-memory MongoDB, runs the real seed, starts the
 * real app, then drives the HTTP API and reads the database back.
 *
 * Run with `npm run e2e` from the repo root. Exits non-zero on any failure.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
const DEMO_MFA_SECRET = 'JBSWY3DPEHPK3PXP';
const DEMO_PASSWORD = 'Care#Demo2026!';

const failures = [];
const check = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(label);
};

const mongod = await MongoMemoryServer.create({ instance: { dbName: 'care_crm' } });
const uri = mongod.getUri('care_crm');
console.log(`in-memory mongodb: ${uri}`);

process.env.MONGODB_URI = uri;
process.env.NODE_ENV = 'development';
process.env.PORT = String(PORT);
process.env.LOG_LEVEL = 'warn';
// The check must run with no .env file (CI has none), so it supplies its own
// throwaway secrets. Real deployments get these from a secret store.
process.env.JWT_SECRET ??= 'e2e-only-jwt-secret-0123456789abcdef';
process.env.WEBHOOK_SECRET ??= 'e2e-only-webhook-secret-0123456789';
process.env.REQUIRE_MFA ??= 'true';

const seedExit = await new Promise((resolve) => {
  const child = spawn(process.execPath, ['dist/scripts/seed.js'], {
    cwd: serverDir,
    env: { ...process.env, MONGODB_URI: uri },
    stdio: 'inherit',
  });
  child.on('exit', (code) => resolve(code));
});
if (seedExit !== 0) {
  console.error(`seed failed with exit code ${seedExit}`);
  await mongod.stop();
  process.exit(1);
}

const { Types } = await import('mongoose');
const { connectDatabase, disconnectDatabase } = await import('../dist/db/connect.js');
const { createApp } = await import('../dist/app.js');
const { currentTotp } = await import('../dist/lib/totp.js');
const { hashPassword } = await import('../dist/lib/password.js');
const { AuditLog } = await import('../dist/models/auditLog.js');
const { Observation } = await import('../dist/models/observation.js');
const { Patient } = await import('../dist/models/patient.js');
const { Tenant } = await import('../dist/models/tenant.js');
const { User } = await import('../dist/models/user.js');

await connectDatabase();
const httpServer = createApp().listen(PORT, '127.0.0.1');
await new Promise((resolve) => httpServer.once('listening', resolve));

const call = async (label, route, init) => {
  const response = await fetch(BASE + route, init);
  const body = await response.json().catch(() => null);
  console.log(`  ${label}: ${response.status}`);
  return { status: response.status, body };
};

const post = (token, body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});

const loginAs = (tenantSlug, email) =>
  call(`login ${tenantSlug}`, '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tenantSlug,
      email,
      password: DEMO_PASSWORD,
      mfaCode: currentTotp(DEMO_MFA_SECRET),
    }),
  });

try {
  const login = await loginAs('demo-clinic', 'admin@demo-clinic.test');
  check('login returns 200', login.status === 200);
  const token = login.body?.token;
  if (!token) throw new Error('login did not return a token');

  const list = await call('list patients', '/api/v1/patients', {
    headers: { authorization: `Bearer ${token}` },
  });
  check('seeded patients are listed', list.status === 200 && list.body?.data?.length === 3);

  const created = await call(
    'create patient',
    '/api/v1/patients',
    post(token, {
      mrn: 'MRN-2001',
      firstName: 'Test',
      lastName: 'Patient',
      dateOfBirth: '1960-01-15',
      program: 'CCM',
      phone: '+1 555 0199',
    }),
  );
  check('create patient returns 201', created.status === 201);
  const patientId = created.body?.data?.id;
  if (!patientId) throw new Error('patient create did not return an id');

  const reading = await call(
    'post reading 142/91',
    `/api/v1/patients/${patientId}/observations`,
    post(token, {
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 142,
      diastolic: 91,
    }),
  );
  check('post reading returns 201', reading.status === 201);

  const outOfBounds = await call(
    'post reading systolic 900',
    `/api/v1/patients/${patientId}/observations`,
    post(token, {
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 900,
      diastolic: 91,
    }),
  );
  check('out-of-bounds reading is rejected with 400', outOfBounds.status === 400);

  const readings = await call('list readings', `/api/v1/patients/${patientId}/observations`, {
    headers: { authorization: `Bearer ${token}` },
  });
  check(
    'only the valid reading is stored',
    readings.status === 200 && readings.body?.data?.length === 1,
  );

  const audit = await call('list audit logs', '/api/v1/audit-logs?limit=50', {
    headers: { authorization: `Bearer ${token}` },
  });
  check('audit log read returns 200', audit.status === 200);

  const auditRows = await AuditLog.find({}).sort({ createdAt: 1 }).lean();
  const patientAudit = auditRows.filter(
    (row) => row.resourceType === 'patient' && row.resourceId === patientId,
  );
  const observationAudit = auditRows.filter(
    (row) => row.resourceType === 'observation' && row.resourceId === reading.body?.data?.id,
  );
  check('audit row written for the patient create', patientAudit.length === 1);
  check('audit row written for the reading create', observationAudit.length === 1);
  check(
    'audit rows store field names, not values',
    [...patientAudit, ...observationAudit].every(
      (row) => row.changedFields.length > 0 && !JSON.stringify(row.changedFields).includes('Test'),
    ),
  );

  const storedObservation = await Observation.find({
    patientId: new Types.ObjectId(patientId),
  }).lean();
  check('database holds exactly one reading', storedObservation.length === 1);
  check('stored reading keeps the values sent', storedObservation[0]?.systolic === 142);

  const storedPatient = await Patient.findById(patientId).lean();
  check('patient is stored in the demo tenant', storedPatient?.mrn === 'MRN-2001');

  const otherTenant = await Tenant.create({
    name: 'Other Clinic',
    slug: 'other-clinic',
    status: 'active',
    baaSignedAt: new Date(),
  });
  await User.create({
    tenantId: otherTenant._id,
    email: 'admin@other-clinic.test',
    displayName: 'Other Admin',
    roles: ['org_admin'],
    scopes: ['patient/Patient.rs'],
    passwordHash: await hashPassword(DEMO_PASSWORD),
    mfaEnabled: true,
    mfaSecret: DEMO_MFA_SECRET,
    status: 'active',
  });

  const otherLogin = await loginAs('other-clinic', 'admin@other-clinic.test');
  const crossTenant = await call(
    'tenant B reads tenant A patient',
    `/api/v1/patients/${patientId}`,
    {
      headers: { authorization: `Bearer ${otherLogin.body?.token}` },
    },
  );
  check('cross-tenant read returns 404', crossTenant.status === 404);

  console.log('\n=== audit rows in database ===');
  for (const row of auditRows) {
    console.log(
      `  ${row.action.padEnd(12)} ${row.resourceType.padEnd(12)} fields=[${row.changedFields.join(',')}]`,
    );
  }
} finally {
  httpServer.close();
  await disconnectDatabase();
  await mongod.stop();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nall checks passed');
