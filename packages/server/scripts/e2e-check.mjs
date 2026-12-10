/**
 * End-to-end check. Starts an in-memory MongoDB and a local SMTP capture
 * listener, runs the real seed, starts the real app, then drives the HTTP API
 * and reads the database back.
 *
 * Run with `npm run e2e` from the repo root. Exits non-zero on any failure.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
const DEMO_MFA_SECRET = 'JBSWY3DPEHPK3PXP';
const DEMO_PASSWORD = 'Care#Demo2026!';
const WEBHOOK_SECRET = 'e2e-only-webhook-secret-0123456789';

const failures = [];
const check = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(label);
};

/** Minimal SMTP capture server so email OTP works end-to-end without Maildev. */
function startSmtpCapture() {
  const messages = [];
  const server = net.createServer((socket) => {
    let dataMode = false;
    let body = '';
    let buffer = '';
    socket.write('220 care-crm.test ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (true) {
        const idx = buffer.indexOf('\r\n');
        if (idx === -1) break;
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (dataMode) {
          if (line === '.') {
            dataMode = false;
            messages.push(body);
            body = '';
            socket.write('250 2.0.0 Ok\r\n');
          } else {
            body += `${line}\r\n`;
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-care-crm.test\r\n250 OK\r\n');
        } else if (upper.startsWith('MAIL FROM') || upper.startsWith('RCPT TO')) {
          socket.write('250 2.1.0 Ok\r\n');
        } else if (upper === 'DATA') {
          dataMode = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : 1025,
        messages,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'care-crm-e2e-'));
const auditWormFile = path.join(tempDir, 'audit-worm.ndjson');

const smtp = await startSmtpCapture();
const mongod = await MongoMemoryServer.create({ instance: { dbName: 'care_crm' } });
const uri = mongod.getUri('care_crm');
console.log(`in-memory mongodb: ${uri}`);
console.log(`smtp capture port: ${smtp.port}`);

process.env.MONGODB_URI = uri;
process.env.NODE_ENV = 'development';
process.env.PORT = String(PORT);
process.env.LOG_LEVEL = 'warn';
process.env.JWT_ALGORITHM = 'RS256';
process.env.RATE_LIMIT_STORE = 'mongo';
process.env.AUDIT_SINK_FILE = auditWormFile;
process.env.AUDIT_SINK_REQUIRED = 'true';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = String(smtp.port);
process.env.SMTP_SECURE = 'false';
// The check must run with no .env file (CI has none), so it supplies its own
// throwaway secrets. Real deployments get these from a secret store.
process.env.JWT_SECRET ??= 'e2e-only-jwt-secret-0123456789abcdef';
process.env.WEBHOOK_SECRET ??= WEBHOOK_SECRET;
process.env.REQUIRE_MFA ??= 'true';

const runScript = (scriptRel, extraEnv = {}) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptRel], {
      cwd: serverDir,
      env: { ...process.env, MONGODB_URI: uri, ...extraEnv },
      stdio: 'inherit',
    });
    child.on('exit', (code) => resolve(code));
  });

// Verify seed refuses to run in production
const prodSeedExit = await runScript('dist/scripts/seed.js', {
  NODE_ENV: 'production',
  JWT_PRIVATE_KEY: 'unused-for-seed-guard-check',
  JWT_PUBLIC_KEY: 'unused-for-seed-guard-check',
});
check('seed refuses to run when NODE_ENV=production', prodSeedExit !== 0);

const seedExit = await runScript('dist/scripts/seed.js');
if (seedExit !== 0) {
  console.error(`seed failed with exit code ${seedExit}`);
  await smtp.close();
  await mongod.stop();
  await rm(tempDir, { recursive: true, force: true });
  process.exit(1);
}

const { Types } = await import('mongoose');
const { connectDatabase, disconnectDatabase } = await import('../dist/db/connect.js');
const { createApp } = await import('../dist/app.js');
const { signPayload } = await import('../dist/lib/hmac.js');
const { currentTotp } = await import('../dist/lib/totp.js');
const { hashPassword } = await import('../dist/lib/password.js');
const { AuditLog } = await import('../dist/models/auditLog.js');
const { Observation } = await import('../dist/models/observation.js');
const { Patient } = await import('../dist/models/patient.js');
const { RateLimitBucket } = await import('../dist/models/rateLimitBucket.js');
const { Tenant } = await import('../dist/models/tenant.js');
const { User } = await import('../dist/models/user.js');

await connectDatabase();
const httpServer = createApp().listen(PORT, '127.0.0.1');
await new Promise((resolve) => httpServer.once('listening', resolve));

const call = async (label, route, init) => {
  const response = await fetch(BASE + route, init);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  console.log(`  ${label}: ${response.status}`);
  return { status: response.status, body, text };
};

const requestWithToken = (method, token, body) => ({
  method,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});

const post = (token, body) => requestWithToken('POST', token, body);
const patch = (token, body) => requestWithToken('PATCH', token, body);

const loginAs = (tenantSlug, email, mfaCode = currentTotp(DEMO_MFA_SECRET)) =>
  call(`login ${email}`, '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tenantSlug,
      email,
      password: DEMO_PASSWORD,
      mfaCode,
    }),
  });

const postWebhook = (source, bodyObj, overrideSignature) => {
  const raw = JSON.stringify(bodyObj);
  const signature = overrideSignature ?? signPayload(WEBHOOK_SECRET, Buffer.from(raw, 'utf8'));
  return call(`webhook ${source}`, `/api/v1/integrations/${source}/observations`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-webhook-signature': signature,
    },
    body: raw,
  });
};

try {
  // 0. JWKS & SMART configuration discovery
  const jwks = await call('get jwks', '/.well-known/jwks.json');
  check(
    'JWKS exposes RS256 public key',
    jwks.status === 200 &&
      jwks.body?.keys?.[0]?.alg === 'RS256' &&
      jwks.body?.keys?.[0]?.kty === 'RSA',
  );

  const smartCfg = await call('get smart-configuration', '/.well-known/smart-configuration');
  check(
    'SMART discovery advertises S256 PKCE and endpoints',
    smartCfg.status === 200 &&
      smartCfg.body?.code_challenge_methods_supported?.includes('S256') &&
      typeof smartCfg.body?.token_endpoint === 'string',
  );

  // 1. TOTP login, replay rejection, refresh rotation, and reuse revocation
  const adminTotp = currentTotp(DEMO_MFA_SECRET);
  const login = await loginAs('demo-clinic', 'admin@demo-clinic.test', adminTotp);
  check(
    'login returns 200 with refreshToken',
    login.status === 200 && Boolean(login.body?.refreshToken),
  );
  const token = login.body?.token;
  const refresh1 = login.body?.refreshToken;
  if (!token || !refresh1) throw new Error('login did not return access + refresh token');

  const totpReplay = await loginAs('demo-clinic', 'admin@demo-clinic.test', adminTotp);
  check('TOTP replay with same code is rejected with 401', totpReplay.status === 401);

  const refreshed = await call('refresh session', '/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh1 }),
  });
  check(
    'refresh rotates token pair',
    refreshed.status === 200 &&
      Boolean(refreshed.body?.token) &&
      Boolean(refreshed.body?.refreshToken) &&
      refreshed.body?.refreshToken !== refresh1,
  );
  const refresh2 = refreshed.body?.refreshToken;

  const replayRefresh = await call('replay rotated refresh token', '/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh1 }),
  });
  check(
    'replaying rotated refresh token returns 401 and revokes family',
    replayRefresh.status === 401,
  );

  const familyRevoked = await call('use token from revoked family', '/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh2 }),
  });
  check('token family invalidated after reuse detection', familyRevoked.status === 401);

  // 2. Patient CRUD + search + observations + date range filter
  const list = await call('list patients', '/api/v1/patients', {
    headers: { authorization: `Bearer ${token}` },
  });
  check('seeded patients are listed', list.status === 200 && list.body?.data?.length === 5);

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

  const searchPatient = await call('search patients ?q=MRN-2001', '/api/v1/patients?q=MRN-2001', {
    headers: { authorization: `Bearer ${token}` },
  });
  check(
    'patient search returns matching MRN',
    searchPatient.status === 200 && searchPatient.body?.data?.length === 1,
  );

  const patchedPatient = await call(
    'update patient status',
    `/api/v1/patients/${patientId}`,
    patch(token, { phone: '+1 555 0177' }),
  );
  check(
    'patch patient updates phone',
    patchedPatient.status === 200 && patchedPatient.body?.data?.phone === '+1 555 0177',
  );

  // Clinician RBAC alignment check (TOTP login, update patient, post reading, post time entry)
  const clinicianLogin = await loginAs('demo-clinic', 'clinician@demo-clinic.test');
  check('clinician login returns 200', clinicianLogin.status === 200);
  const clinicianToken = clinicianLogin.body?.token;
  if (!clinicianToken) throw new Error('clinician login did not return a token');

  const clinicianPatch = await call(
    'clinician updates patient',
    `/api/v1/patients/${patientId}`,
    patch(clinicianToken, { status: 'enrolled' }),
  );
  check('clinician can update patient', clinicianPatch.status === 200);

  const reading = await call(
    'post reading 142/91',
    `/api/v1/patients/${patientId}/observations`,
    post(clinicianToken, {
      type: 'blood_pressure',
      measuredAt: new Date().toISOString(),
      systolic: 142,
      diastolic: 91,
    }),
  );
  check('clinician post reading returns 201', reading.status === 201);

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

  const fromIso = new Date(Date.now() - 60_000).toISOString();
  const toIso = new Date(Date.now() + 60_000).toISOString();
  const readings = await call(
    'list readings with date range',
    `/api/v1/patients/${patientId}/observations?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    {
      headers: { authorization: `Bearer ${token}` },
    },
  );
  check(
    'only the valid reading is stored (trusted date filter works)',
    readings.status === 200 && readings.body?.data?.length === 1,
  );

  // 3. OAuth 2.0 / SMART on FHIR Authorization Code + PKCE flow
  const verifier = 'smart-pkce-verifier-0123456789abcdef0123456789abcdef';
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirectUri = 'http://127.0.0.1:5173/oauth/callback';
  const scope = 'openid fhirUser launch/patient patient/Patient.rs patient/Observation.rs';

  const authCheck = await call(
    'oauth authorize GET',
    `/api/v1/oauth/authorize?response_type=code&client_id=smart-ehr-demo&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=xyz12345&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`,
  );
  check('OAuth authorize GET validates client and PKCE', authCheck.status === 200);

  // Request email OTP for admin to avoid TOTP replay check during OAuth authorize calls
  const adminOtpReq1 = await call('request email otp admin #1', '/api/v1/auth/email-otp/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tenantSlug: 'demo-clinic', email: 'admin@demo-clinic.test' }),
  });
  check('admin email OTP #1 returns 202', adminOtpReq1.status === 202);
  const adminOtp1 = (smtp.messages.at(-1) ?? '').match(/Your sign-in code is (\d{6})\./)?.[1];

  const authSubmit = await call('oauth authorize POST', '/api/v1/oauth/authorize', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      response_type: 'code',
      client_id: 'smart-ehr-demo',
      redirect_uri: redirectUri,
      scope,
      state: 'xyz12345',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      nonce: 'nonce-abc-123',
      patient: patientId,
      tenantSlug: 'demo-clinic',
      email: 'admin@demo-clinic.test',
      password: DEMO_PASSWORD,
      mfaCode: adminOtp1,
    }),
  });
  check(
    'OAuth authorize POST issues authorization code',
    authSubmit.status === 200 && Boolean(authSubmit.body?.data?.code),
  );
  const authCode = authSubmit.body?.data?.code;

  const badPkce = await call('oauth token wrong verifier', '/api/v1/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: authCode,
      redirect_uri: redirectUri,
      client_id: 'smart-ehr-demo',
      code_verifier: 'wrong-verifier-0123456789abcdef0123456789abcdef0123',
    }),
  });
  check('OAuth token rejects mismatched PKCE verifier with 401', badPkce.status === 401);

  await call('request email otp admin #2', '/api/v1/auth/email-otp/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tenantSlug: 'demo-clinic', email: 'admin@demo-clinic.test' }),
  });
  const adminOtp2 = (smtp.messages.at(-1) ?? '').match(/Your sign-in code is (\d{6})\./)?.[1];

  const authSubmit2 = await call('oauth authorize POST #2', '/api/v1/oauth/authorize', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      response_type: 'code',
      client_id: 'smart-ehr-demo',
      redirect_uri: redirectUri,
      scope,
      state: 'xyz12345',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      nonce: 'nonce-abc-123',
      patient: patientId,
      tenantSlug: 'demo-clinic',
      email: 'admin@demo-clinic.test',
      password: DEMO_PASSWORD,
      mfaCode: adminOtp2,
    }),
  });
  const authCode2 = authSubmit2.body?.data?.code;

  const tokenExchange = await call('oauth token exchange', '/api/v1/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: authCode2,
      redirect_uri: redirectUri,
      client_id: 'smart-ehr-demo',
      code_verifier: verifier,
    }),
  });
  check(
    'OAuth token returns access_token, id_token, patient, and refresh_token',
    tokenExchange.status === 200 &&
      Boolean(tokenExchange.body?.access_token) &&
      Boolean(tokenExchange.body?.id_token) &&
      tokenExchange.body?.patient === patientId &&
      Boolean(tokenExchange.body?.refresh_token),
  );

  const userinfo = await call('oauth userinfo', '/api/v1/oauth/userinfo', {
    headers: { authorization: `Bearer ${tokenExchange.body?.access_token}` },
  });
  check(
    'OAuth userinfo returns Practitioner claim',
    userinfo.status === 200 && Boolean(userinfo.body?.fhirUser),
  );

  // 4. Email OTP end-to-end flow (request -> capture SMTP -> login -> reuse rejected)
  const msgCountBeforeCoord = smtp.messages.length;
  const otpReq = await call('request email otp', '/api/v1/auth/email-otp/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tenantSlug: 'demo-clinic',
      email: 'coordinator@demo-clinic.test',
    }),
  });
  check('email OTP request returns 202', otpReq.status === 202 && otpReq.body?.data?.sent === true);
  const lastMail = smtp.messages[smtp.messages.length - 1] ?? '';
  const codeMatch = lastMail.match(/Your sign-in code is (\d{6})\./);
  check('email OTP mail delivered with 6-digit code', Boolean(codeMatch));
  const emailCode = codeMatch?.[1] ?? '000000';

  const coordinatorLogin = await loginAs('demo-clinic', 'coordinator@demo-clinic.test', emailCode);
  check('login with email OTP returns 200', coordinatorLogin.status === 200);
  const coordToken = coordinatorLogin.body?.token;
  if (!coordToken) throw new Error('coordinator login did not return a token');

  const reuseOtp = await loginAs('demo-clinic', 'coordinator@demo-clinic.test', emailCode);
  check('reusing email OTP returns 401', reuseOtp.status === 401);

  const unknownOtp = await call('request otp unknown user', '/api/v1/auth/email-otp/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tenantSlug: 'demo-clinic',
      email: 'nobody@demo-clinic.test',
    }),
  });
  check(
    'unknown user OTP request still returns 202 and sends no mail',
    unknownOtp.status === 202 && smtp.messages.length === msgCountBeforeCoord + 1,
  );

  // 5. Task creation, valid transition + note, invalid transition 409
  const createdTask = await call(
    'create task',
    '/api/v1/tasks',
    post(coordToken, {
      patientId,
      type: 'outreach',
      title: 'Follow up on initial CCM enrollment',
      priority: 'high',
    }),
  );
  check('create task returns 201', createdTask.status === 201);
  const taskId = createdTask.body?.data?.id;
  if (!taskId) throw new Error('task create did not return an id');

  const movedTask = await call(
    'start task with handoff note',
    `/api/v1/tasks/${taskId}`,
    patch(coordToken, {
      status: 'in_progress',
      note: 'Left voicemail for patient.',
    }),
  );
  check(
    'valid task transition + note returns 200',
    movedTask.status === 200 &&
      movedTask.body?.data?.status === 'in_progress' &&
      movedTask.body?.data?.notes?.length === 1,
  );

  const badTaskMove = await call(
    'invalid task transition in_progress -> open',
    `/api/v1/tasks/${taskId}`,
    patch(coordToken, { status: 'open' }),
  );
  check('invalid task transition returns 409', badTaskMove.status === 409);

  // 6. Time entries create + billing review (reject validation, reject, approve, conflict)
  const billingLogin = await loginAs('demo-clinic', 'billing@demo-clinic.test');
  check('billing login returns 200', billingLogin.status === 200);
  const billingToken = billingLogin.body?.token;
  if (!billingToken) throw new Error('billing login did not return a token');

  const entryOne = await call(
    'create time entry 1',
    '/api/v1/time-entries',
    post(coordToken, {
      patientId,
      program: 'CCM',
      serviceDate: '2026-12-05',
      minutes: 25,
      activity: 'care_coordination',
      note: 'Medication reconciliation outreach.',
    }),
  );
  check('create time entry returns 201', entryOne.status === 201);
  const entryOneId = entryOne.body?.data?.id;
  if (!entryOneId) throw new Error('time entry create did not return an id');

  const rejectNoReason = await call(
    'reject time entry without reason',
    `/api/v1/time-entries/${entryOneId}/review`,
    post(billingToken, { decision: 'reject' }),
  );
  check('reject without reason returns 400', rejectNoReason.status === 400);

  const rejectOk = await call(
    'reject time entry with reason',
    `/api/v1/time-entries/${entryOneId}/review`,
    post(billingToken, { decision: 'reject', reason: 'Missing start/stop details.' }),
  );
  check(
    'reject with reason returns 200',
    rejectOk.status === 200 && rejectOk.body?.data?.status === 'rejected',
  );

  const entryTwo = await call(
    'create time entry 2 (clinician)',
    '/api/v1/time-entries',
    post(clinicianToken, {
      patientId,
      program: 'CCM',
      serviceDate: '2026-12-06',
      minutes: 20,
      activity: 'outreach',
    }),
  );
  check('clinician can create time entry', entryTwo.status === 201);
  const entryTwoId = entryTwo.body?.data?.id;
  const approveOk = await call(
    'approve time entry',
    `/api/v1/time-entries/${entryTwoId}/review`,
    post(billingToken, { decision: 'approve' }),
  );
  check(
    'approve time entry returns 200',
    approveOk.status === 200 && approveOk.body?.data?.status === 'approved',
  );

  const reReview = await call(
    're-review approved time entry',
    `/api/v1/time-entries/${entryTwoId}/review`,
    post(billingToken, { decision: 'approve' }),
  );
  check('re-reviewing decided time entry returns 409', reReview.status === 409);

  // 7. Governed webhook ingest (invalid sig, failed-retry recovery, FHIR, HL7, device, duplicate idempotency)
  const nowIso = new Date().toISOString();
  const badSig = await postWebhook(
    'device',
    { eventId: 'bad-sig-1', tenantSlug: 'demo-clinic', sentAt: nowIso, payload: {} },
    '0'.repeat(64),
  );
  check('webhook with invalid signature returns 401', badSig.status === 401);

  const failedWebhook = await postWebhook('device', {
    eventId: 'retry-evt-1',
    tenantSlug: 'demo-clinic',
    sentAt: nowIso,
    payload: { invalid: true },
  });
  check('invalid webhook payload returns 400', failedWebhook.status === 400);

  const retriedWebhook = await postWebhook('device', {
    eventId: 'retry-evt-1',
    tenantSlug: 'demo-clinic',
    sentAt: nowIso,
    payload: {
      deviceId: 'ox-01',
      readings: [
        {
          id: 'ox-r1',
          patientId: 'MRN-2001',
          type: 'spo2',
          value: 99,
          measuredAt: nowIso,
        },
      ],
    },
  });
  check(
    'retried webhook with corrected payload succeeds with 202',
    retriedWebhook.status === 202 && retriedWebhook.body?.inserted === 1,
  );

  const deviceBody = {
    eventId: 'dev-evt-1',
    tenantSlug: 'demo-clinic',
    sentAt: nowIso,
    payload: {
      deviceId: 'scale-01',
      readings: [
        {
          id: 'scale-r1',
          patientId: 'MRN-2001',
          type: 'weight',
          value: 165,
          unit: 'lb',
          measuredAt: nowIso,
        },
      ],
    },
  };
  const deviceIngest = await postWebhook('device', deviceBody);
  check(
    'device webhook returns 202 and inserts 1 reading',
    deviceIngest.status === 202 && deviceIngest.body?.inserted === 1,
  );

  const deviceDup = await postWebhook('device', deviceBody);
  check(
    'duplicate webhook eventId returns 200 duplicate',
    deviceDup.status === 200 && deviceDup.body?.status === 'duplicate',
  );

  const fhirIngest = await postWebhook('fhir', {
    eventId: 'fhir-evt-1',
    tenantSlug: 'demo-clinic',
    sentAt: nowIso,
    payload: {
      resourceType: 'Bundle',
      entry: [
        {
          resource: {
            resourceType: 'Observation',
            id: 'fhir-obs-1',
            code: { coding: [{ code: '59408-5' }] },
            subject: { identifier: { value: 'MRN-2001' } },
            effectiveDateTime: nowIso,
            valueQuantity: { value: 98 },
          },
        },
      ],
    },
  });
  check(
    'FHIR webhook returns 202 and inserts 1 reading',
    fhirIngest.status === 202 && fhirIngest.body?.inserted === 1,
  );

  const hl7Now = nowIso.replace(/[-:T]/g, '').slice(0, 14);
  const hl7Ingest = await postWebhook('hl7v2', {
    eventId: 'hl7-evt-1',
    tenantSlug: 'demo-clinic',
    sentAt: nowIso,
    payload: [
      `MSH|^~\\&|EHR|FAC|CRM|FAC|${hl7Now}||ORU^R01|MSG100|P|2.5.1`,
      'PID|1||MRN-2001||Patient^Test',
      `OBX|1|NM|8480-6^Systolic|bp1|128|mmHg|||||F|||${hl7Now}`,
      `OBX|2|NM|8462-4^Diastolic|bp1|82|mmHg|||||F|||${hl7Now}`,
    ].join('\r'),
  });
  check(
    'HL7 v2 webhook returns 202 and inserts 1 reading',
    hl7Ingest.status === 202 && hl7Ingest.body?.inserted === 1,
  );

  // 8. Concurrent audit writes + hash chain verification + NDJSON export + WORM sink
  const concurrentPatients = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      call(
        `concurrent create patient #${idx}`,
        '/api/v1/patients',
        post(token, {
          mrn: `MRN-CONC-${idx}`,
          firstName: 'Concurrent',
          lastName: `Patient${idx}`,
          dateOfBirth: '1975-05-05',
          program: 'PCM',
        }),
      ),
    ),
  );
  check(
    'all 10 concurrent patient creates returned 201',
    concurrentPatients.every((r) => r.status === 201),
  );

  const audit = await call('list audit logs', '/api/v1/audit-logs?limit=50', {
    headers: { authorization: `Bearer ${token}` },
  });
  check('audit log read returns 200', audit.status === 200);

  const auditVerify = await call('verify audit chain', '/api/v1/audit-logs/verify', {
    headers: { authorization: `Bearer ${token}` },
  });
  check(
    'audit hash chain verifies intact after concurrent writes',
    auditVerify.status === 200 && auditVerify.body?.data?.valid === true,
  );

  const auditExport = await call('export audit NDJSON', '/api/v1/audit-logs/export', {
    headers: { authorization: `Bearer ${token}` },
  });
  check(
    'audit NDJSON export returns lines',
    auditExport.status === 200 && auditExport.text.trim().split('\n').length >= 10,
  );

  const wormContent = await readFile(auditWormFile, 'utf8');
  check(
    'external WORM audit file received shipped records',
    wormContent.trim().split('\n').length >= 10,
  );

  const rateBuckets = await RateLimitBucket.countDocuments({});
  check('shared Mongo rate limit buckets persisted', rateBuckets > 0);

  const auditRows = await AuditLog.find({}).sort({ seq: 1, createdAt: 1 }).lean();
  const patientAudit = auditRows.filter(
    (row) => row.resourceType === 'patient' && row.resourceId === patientId,
  );
  const observationAudit = auditRows.filter(
    (row) => row.resourceType === 'observation' && row.resourceId === reading.body?.data?.id,
  );
  const otpAudit = auditRows.filter((row) => row.action === 'otp_request');
  const webhookAudit = auditRows.filter((row) => row.resourceType === 'webhook');
  check('audit rows written for patient create + updates', patientAudit.length === 3);
  check('audit row written for the reading create', observationAudit.length === 1);
  check('audit rows written for email OTP requests', otpAudit.length === 3);
  check('audit rows written for webhook ingests', webhookAudit.length === 4);
  check(
    'audit rows store field names, not values',
    [...patientAudit, ...observationAudit].every(
      (row) => row.changedFields.length > 0 && !JSON.stringify(row.changedFields).includes('Test'),
    ),
  );

  const storedObservation = await Observation.find({
    patientId: new Types.ObjectId(patientId),
  }).lean();
  check(
    'database holds 5 readings (1 manual + 4 webhooks)',
    storedObservation.length === 5,
    `got ${storedObservation.length}`,
  );
  const manualObs = storedObservation.find((obs) => obs.source === 'manual');
  check('stored manual reading keeps values sent', manualObs?.systolic === 142);
  const weightObs = storedObservation.find((obs) => obs.type === 'weight');
  check('device weight converted 165 lb -> 74.84 kg', weightObs?.weightKg === 74.84);

  const storedPatient = await Patient.findById(patientId).lean();
  check('patient is stored in the demo tenant', storedPatient?.mrn === 'MRN-2001');

  // 9. Cross-tenant isolation & BAA enforcement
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

  // Tenant without baaSignedAt is blocked
  const noBaaTenant = await Tenant.create({
    name: 'No BAA Clinic',
    slug: 'no-baa-clinic',
    status: 'active',
  });
  await User.create({
    tenantId: noBaaTenant._id,
    email: 'admin@no-baa.test',
    displayName: 'No BAA Admin',
    roles: ['org_admin'],
    scopes: ['patient/Patient.rs'],
    passwordHash: await hashPassword(DEMO_PASSWORD),
    mfaEnabled: true,
    mfaSecret: DEMO_MFA_SECRET,
    status: 'active',
  });

  const noBaaLogin = await loginAs('no-baa-clinic', 'admin@no-baa.test');
  check(
    'login blocked with 403 BAA_REQUIRED when BAA is unsigned',
    noBaaLogin.status === 403 && noBaaLogin.body?.error?.code === 'BAA_REQUIRED',
  );

  const noBaaWebhook = await postWebhook('device', {
    eventId: 'no-baa-evt-1',
    tenantSlug: 'no-baa-clinic',
    sentAt: nowIso,
    payload: { deviceId: 'scale-01', readings: [] },
  });
  check(
    'webhook blocked with 403 BAA_REQUIRED when BAA is unsigned',
    noBaaWebhook.status === 403 && noBaaWebhook.body?.error?.code === 'BAA_REQUIRED',
  );

  console.log('\n=== audit rows in database ===');
  for (const row of auditRows) {
    console.log(
      `  #${String(row.seq ?? '-').padStart(2, '0')} ${row.action.padEnd(14)} ${row.resourceType.padEnd(12)} fields=[${row.changedFields.join(',')}]`,
    );
  }
} finally {
  httpServer.close();
  await disconnectDatabase();
  await mongod.stop();
  await smtp.close();
  await rm(tempDir, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nall checks passed');
