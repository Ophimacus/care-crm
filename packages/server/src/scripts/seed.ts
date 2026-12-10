import { isProduction } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/connect.js';
import { hashPassword } from '../lib/password.js';
import { logger } from '../lib/logger.js';
import { currentTotp } from '../lib/totp.js';
import { AuditLog } from '../models/auditLog.js';
import { OAuthClient } from '../models/oauthClient.js';
import { Observation } from '../models/observation.js';
import { Patient } from '../models/patient.js';
import { Task } from '../models/task.js';
import { TimeEntry } from '../models/timeEntry.js';
import { Tenant } from '../models/tenant.js';
import { User } from '../models/user.js';
import { recordAudit } from '../services/auditService.js';

const DEMO_PASSWORD = 'Care#Demo2026!';
/** Well-known test secret. Never use this value outside local development. */
const DEMO_MFA_SECRET = 'JBSWY3DPEHPK3PXP';

const ALL_SCOPES = [
  'patient/Patient.rs',
  'patient/Patient.c',
  'patient/Patient.u',
  'patient/Observation.rs',
  'patient/Observation.c',
  'user/CarePlan.rs',
  'user/CarePlan.write',
  'user/Task.rs',
  'user/Task.write',
  'user/TimeEntry.rs',
  'user/TimeEntry.write',
  'user/AuditLog.rs',
];

const USERS = [
  {
    email: 'admin@demo-clinic.test',
    displayName: 'Avery Admin',
    roles: ['org_admin'],
    scopes: ALL_SCOPES,
  },
  {
    email: 'coordinator@demo-clinic.test',
    displayName: 'Casey Coordinator',
    roles: ['care_coordinator'],
    scopes: [
      'patient/Patient.rs',
      'patient/Patient.c',
      'patient/Patient.u',
      'patient/Observation.rs',
      'patient/Observation.c',
      'user/Task.rs',
      'user/Task.write',
      'user/TimeEntry.rs',
      'user/TimeEntry.write',
    ],
  },
  {
    email: 'clinician@demo-clinic.test',
    displayName: 'Dana Clinician',
    roles: ['clinician'],
    scopes: [
      'patient/Patient.rs',
      'patient/Patient.u',
      'patient/Observation.rs',
      'patient/Observation.c',
      'user/CarePlan.rs',
      'user/CarePlan.write',
      'user/Task.rs',
      'user/Task.write',
      'user/TimeEntry.rs',
      'user/TimeEntry.write',
    ],
  },
  {
    email: 'billing@demo-clinic.test',
    displayName: 'Blake Billing',
    roles: ['billing'],
    scopes: [
      'patient/Patient.rs',
      'user/Task.rs',
      'user/Task.write',
      'user/TimeEntry.rs',
      'user/TimeEntry.write',
    ],
  },
  {
    email: 'auditor@demo-clinic.test',
    displayName: 'Robin Auditor',
    roles: ['auditor'],
    scopes: ['patient/Patient.rs', 'patient/Observation.rs', 'user/Task.rs', 'user/AuditLog.rs'],
  },
];

const PATIENTS = [
  {
    mrn: 'MRN-1001',
    firstName: 'Maria',
    lastName: 'Alvarez',
    dateOfBirth: '1958-04-12',
    phone: '+1 555 0100',
    email: 'maria.alvarez@example.test',
    program: 'CCM',
    status: 'enrolled',
    consent: { ccmConsentAt: new Date('2026-01-05T14:00:00Z') },
  },
  {
    mrn: 'MRN-1002',
    firstName: 'James',
    lastName: 'Okafor',
    dateOfBirth: '1949-11-30',
    phone: '+1 555 0111',
    email: 'james.okafor@example.test',
    program: 'RPM',
    status: 'enrolled',
    consent: { rpmConsentAt: new Date('2026-02-11T09:30:00Z') },
  },
  {
    mrn: 'MRN-1003',
    firstName: 'Priya',
    lastName: 'Raman',
    dateOfBirth: '1972-07-08',
    phone: '+1 555 0122',
    email: 'priya.raman@example.test',
    program: 'BHI',
    status: 'paused',
    consent: { bhiConsentAt: new Date('2026-03-02T16:15:00Z') },
  },
  {
    mrn: 'MRN-1004',
    firstName: 'Arthur',
    lastName: 'Chen',
    dateOfBirth: '1953-09-19',
    phone: '+1 555 0133',
    email: 'arthur.chen@example.test',
    program: 'PCM',
    status: 'enrolled',
    consent: { ccmConsentAt: new Date('2026-04-10T11:00:00Z') },
  },
  {
    mrn: 'MRN-1005',
    firstName: 'Evelyn',
    lastName: 'Brooks',
    dateOfBirth: '1965-02-24',
    phone: '+1 555 0144',
    email: 'evelyn.brooks@example.test',
    program: 'APCM',
    status: 'discharged',
    consent: { ccmConsentAt: new Date('2026-01-20T15:45:00Z') },
  },
];

async function main(): Promise<void> {
  if (isProduction) {
    throw new Error('Refusing to run demo seed script in production (NODE_ENV=production).');
  }

  await connectDatabase();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const tenant = await Tenant.findOneAndUpdate(
    { slug: 'demo-clinic' },
    {
      $setOnInsert: {
        name: 'Demo Care Clinic',
        slug: 'demo-clinic',
        status: 'active',
        timezone: 'America/New_York',
        baaSignedAt: new Date('2026-01-02T00:00:00Z'),
      },
    },
    { upsert: true, new: true },
  );
  if (!tenant) throw new Error('Could not create the demo tenant');

  for (const spec of USERS) {
    await User.findOneAndUpdate(
      { tenantId: tenant._id, email: spec.email },
      {
        $set: {
          displayName: spec.displayName,
          roles: spec.roles,
          scopes: spec.scopes,
          mfaEnabled: true,
          mfaSecret: DEMO_MFA_SECRET,
          status: 'active',
        },
        $setOnInsert: { passwordHash },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  const patientIds: string[] = [];
  for (const spec of PATIENTS) {
    const patient = await Patient.findOneAndUpdate(
      { tenantId: tenant._id, mrn: spec.mrn },
      {
        $setOnInsert: {
          tenantId: tenant._id,
          mrn: spec.mrn,
          firstName: spec.firstName,
          lastName: spec.lastName,
          dateOfBirth: new Date(`${spec.dateOfBirth}T00:00:00.000Z`),
          phone: spec.phone,
          email: spec.email,
          program: spec.program,
          status: spec.status,
          timezone: 'America/New_York',
          consent: spec.consent,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    if (patient) patientIds.push(String(patient._id));
  }

  const [admin, coordinator, clinician, billing] = await Promise.all([
    User.findOne({ tenantId: tenant._id, email: 'admin@demo-clinic.test' }).lean(),
    User.findOne({ tenantId: tenant._id, email: 'coordinator@demo-clinic.test' }).lean(),
    User.findOne({ tenantId: tenant._id, email: 'clinician@demo-clinic.test' }).lean(),
    User.findOne({ tenantId: tenant._id, email: 'billing@demo-clinic.test' }).lean(),
  ]);

  const taskCount = await Task.countDocuments({ tenantId: tenant._id });
  if (taskCount === 0 && patientIds.length >= 5 && admin && coordinator && clinician) {
    await Task.create([
      {
        tenantId: tenant._id,
        patientId: patientIds[0],
        type: 'outreach',
        title: 'Monthly CCM outreach call',
        description: 'Confirm medication list and schedule the next check-in.',
        priority: 'normal',
        status: 'open',
        assigneeId: coordinator._id,
        createdBy: admin._id,
        dueAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[1],
        type: 'billing_exception',
        title: 'RPM data transmission gap',
        description: 'Device sent no readings for 4 days. Confirm the device is powered on.',
        priority: 'high',
        status: 'in_progress',
        assigneeId: coordinator._id,
        createdBy: admin._id,
        dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        notes: [
          {
            body: 'Left reminder voicemail with caregiver.',
            authorId: coordinator._id,
            at: new Date(Date.now() - 3 * 60 * 60 * 1000),
          },
        ],
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[2],
        type: 'care_plan_review',
        title: 'Care plan review requested',
        description: 'Coordinator flagged the plan for clinician review. No clinical change made.',
        priority: 'normal',
        status: 'blocked',
        assigneeId: clinician._id,
        createdBy: coordinator._id,
        notes: [
          {
            body: 'Waiting for updated external behavioral health summary.',
            authorId: clinician._id,
            at: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        ],
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[3],
        type: 'time_reconciliation',
        title: 'Verify PCM monthly minutes',
        description: 'Confirm 30+ coordination minutes before month-end close.',
        priority: 'urgent',
        status: 'open',
        assigneeId: coordinator._id,
        createdBy: admin._id,
        dueAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[4],
        type: 'outreach',
        title: 'APCM discharge transition follow-up',
        description: 'Confirmed final APCM summary sent to primary care practice.',
        priority: 'low',
        status: 'done',
        assigneeId: coordinator._id,
        createdBy: admin._id,
        closedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      },
    ]);
  }

  const timeEntryCount = await TimeEntry.countDocuments({ tenantId: tenant._id });
  if (timeEntryCount === 0 && patientIds.length >= 4 && coordinator && clinician && billing) {
    await TimeEntry.create([
      {
        tenantId: tenant._id,
        patientId: patientIds[0],
        userId: coordinator._id,
        program: 'CCM',
        serviceDate: new Date('2026-12-01T00:00:00.000Z'),
        billingMonth: '2026-12',
        minutes: 22,
        activity: 'care_coordination',
        note: 'Reviewed the medication list with the patient.',
        status: 'submitted',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[1],
        userId: coordinator._id,
        program: 'RPM',
        serviceDate: new Date('2026-12-02T00:00:00.000Z'),
        billingMonth: '2026-12',
        minutes: 15,
        activity: 'device_review',
        note: 'Called the patient about the cuffed device reading gap.',
        status: 'submitted',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[2],
        userId: coordinator._id,
        program: 'BHI',
        serviceDate: new Date('2026-12-03T00:00:00.000Z'),
        billingMonth: '2026-12',
        minutes: 30,
        activity: 'outreach',
        status: 'submitted',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[3],
        userId: clinician._id,
        program: 'PCM',
        serviceDate: new Date('2026-11-26T00:00:00.000Z'),
        billingMonth: '2026-11',
        minutes: 32,
        activity: 'education',
        note: 'Reviewed single-condition escalation instructions.',
        status: 'approved',
        reviewedBy: billing._id,
        reviewedAt: new Date('2026-12-01T15:00:00.000Z'),
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[0],
        userId: coordinator._id,
        program: 'CCM',
        serviceDate: new Date('2026-11-28T00:00:00.000Z'),
        billingMonth: '2026-11',
        minutes: 10,
        activity: 'documentation',
        note: 'Logged administrative chart summary.',
        status: 'rejected',
        reviewedBy: billing._id,
        reviewedAt: new Date('2026-12-01T15:10:00.000Z'),
        reviewReason: 'Please clarify patient-facing coordination activity.',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[4],
        userId: coordinator._id,
        program: 'APCM',
        serviceDate: new Date('2026-11-15T00:00:00.000Z'),
        billingMonth: '2026-11',
        minutes: 18,
        activity: 'care_coordination',
        note: 'Monthly APCM availability check documented.',
        status: 'approved',
        reviewedBy: billing._id,
        reviewedAt: new Date('2026-11-30T18:00:00.000Z'),
      },
    ]);
  }

  const observationCount = await Observation.countDocuments({ tenantId: tenant._id });
  if (observationCount === 0 && patientIds.length >= 4) {
    const now = Date.now();
    await Observation.create([
      {
        tenantId: tenant._id,
        patientId: patientIds[0],
        type: 'blood_pressure',
        measuredAt: new Date(now - 60 * 60 * 1000),
        systolic: 138,
        diastolic: 86,
        source: 'manual',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[0],
        type: 'weight',
        measuredAt: new Date(now - 26 * 60 * 60 * 1000),
        weightKg: 74.2,
        source: 'manual',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[1],
        type: 'heart_rate',
        measuredAt: new Date(now - 30 * 60 * 1000),
        heartRate: 72,
        source: 'device',
        deviceId: 'rpm-gateway-01',
        externalId: 'seed-hr-1',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[1],
        type: 'spo2',
        measuredAt: new Date(now - 90 * 60 * 1000),
        spo2: 97,
        source: 'ehr_fhir',
        externalId: 'seed-spo2-1',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[3],
        type: 'glucose',
        measuredAt: new Date(now - 2 * 60 * 60 * 1000),
        glucoseMgDl: 124,
        source: 'ehr_hl7v2',
        externalId: 'seed-glu-1',
      },
      {
        tenantId: tenant._id,
        patientId: patientIds[2],
        type: 'blood_pressure',
        measuredAt: new Date(now - 4 * 60 * 60 * 1000),
        systolic: 126,
        diastolic: 78,
        source: 'manual',
      },
    ]);
  }

  await OAuthClient.findOneAndUpdate(
    { clientId: 'smart-ehr-demo' },
    {
      $set: {
        name: 'Care CRM SMART Demo App',
        redirectUris: [
          'http://127.0.0.1:5173/oauth/callback',
          'http://localhost:5173/oauth/callback',
        ],
        allowedScopes: ['openid', 'profile', 'fhirUser', 'launch/patient', ...ALL_SCOPES],
        confidential: false,
        status: 'active',
      },
    },
    { upsert: true, new: true },
  );

  const auditCount = await AuditLog.countDocuments({ tenantId: tenant._id });
  if (auditCount === 0 && admin && patientIds[0]) {
    await recordAudit({
      tenantId: String(tenant._id),
      actorId: String(admin._id),
      actorRoles: ['org_admin'],
      action: 'create',
      resourceType: 'tenant',
      resourceId: String(tenant._id),
      changedFields: ['name', 'slug', 'baaSignedAt'],
    });
    await recordAudit({
      tenantId: String(tenant._id),
      actorId: String(admin._id),
      actorRoles: ['org_admin'],
      action: 'create',
      resourceType: 'patient',
      resourceId: patientIds[0],
      changedFields: ['mrn', 'firstName', 'lastName', 'program', 'consent'],
    });
  }

  logger.info(
    {
      tenant: tenant.slug,
      users: USERS.map((user) => user.email),
      patients: PATIENTS.length,
      tasks: await Task.countDocuments({ tenantId: tenant._id }),
      timeEntries: await TimeEntry.countDocuments({ tenantId: tenant._id }),
      observations: await Observation.countDocuments({ tenantId: tenant._id }),
    },
    'seed complete',
  );

  console.log(`
Demo tenant ready
-----------------
tenant slug : demo-clinic
password    : ${DEMO_PASSWORD}
MFA secret  : ${DEMO_MFA_SECRET}  (add to any TOTP app)
current code: ${currentTotp(DEMO_MFA_SECRET)}  (valid ~30s)
users       : ${USERS.map((user) => user.email).join(', ')}
`);

  await disconnectDatabase();
}

main().catch(async (error) => {
  logger.error({ err: error }, 'seed failed');
  await disconnectDatabase();
  process.exit(1);
});
