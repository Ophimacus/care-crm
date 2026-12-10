# Care CRM — Fortification, Defect Log, Standards & Function Map

**Repository:** `https://github.com/Ophimacus/care-crm.git`  
**Last Updated:** December 10, 2026

This document logs all defects identified during live RBAC/OTP/concurrency/CI testing, maps every critical module and function for fast navigation, documents the governing healthcare standards, and proposes the remaining fortification roadmap.

---

## 1. Key Function & File Map (Quick Navigation)

### 1.1 Auth, MFA, OAuth/SMART & Session Lifecycle

| Capability | Function / Symbol | File |
| --- | --- | --- |
| Env validation & startup guard | `EnvSchema`, `env`, `resolvedHost`, `resolvedRateLimitStore` | [`packages/server/src/config/env.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/config/env.ts) |
| RS256 / HS256 JWT & JWKS | `signJwt()`, `verifyJwt()`, `getJwks()` | [`packages/server/src/lib/jwtKeys.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/jwtKeys.ts) |
| BAA enforcement | `isBaaSigned()`, `assertBaaSigned()` | [`packages/server/src/lib/baa.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/baa.ts) |
| TOTP generation & replay-safe step check | `currentTotp()`, `verifyTotp()`, `verifyTotpStep()` | [`packages/server/src/lib/totp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/totp.ts) |
| Email OTP crypto & SMTP delivery | `generateOtp()`, `hashOtp()`, `otpMatches()`, `sendMail()` | [`packages/server/src/lib/otp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/otp.ts), [`packages/server/src/lib/mailer.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/mailer.ts) |
| Email OTP challenge lifecycle | `requestEmailOtp()`, `consumeEmailOtp()` | [`packages/server/src/services/otpService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/otpService.ts) |
| Password login, MFA, refresh rotation | `verifyUserCredentials()`, `login()`, `refreshSession()`, `revokeRefreshToken()`, `getSessionUser()` | [`packages/server/src/services/authService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/authService.ts) |
| SMART on FHIR PKCE OAuth 2.0 | `validateOAuthClient()`, `issueAuthorizationCode()`, `exchangeAuthorizationCode()`, `exchangeRefreshGrant()` | [`packages/server/src/services/oauthService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/oauthService.ts) |
| Auth & SMART routes | `authRouter`, `oauthRouter`, `wellKnownRouter` | [`packages/server/src/routes/auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auth.ts), [`packages/server/src/routes/oauth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/oauth.ts), [`packages/server/src/routes/wellKnown.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/wellKnown.ts) |

### 1.2 Middleware, Rate Limiting & Audit Integrity

| Capability | Function / Symbol | File |
| --- | --- | --- |
| Zod boundary validation | `validate()`, `validatedBody()`, `validatedQuery()`, `validatedParams()` | [`packages/server/src/middleware/validate.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/validate.ts) |
| JWT + MFA middleware | `authenticate()` | [`packages/server/src/middleware/auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/auth.ts) |
| RBAC role & scope gates | `requireRole()`, `requireScope()` | [`packages/server/src/middleware/rbac.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/rbac.ts) |
| Shared rate limiting (Memory / Mongo TTL) | `FixedWindowLimiter`, `rateLimitMiddleware()`, `loginLimiter`, `apiLimiter`, `webhookLimiter` | [`packages/server/src/lib/rateLimit.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/rateLimit.ts) |
| Hash-chained audit log & WORM shipping | `recordAudit()`, `computeAuditHash()`, `verifyTenantAuditChain()` | [`packages/server/src/services/auditService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/auditService.ts) |
| Audit query, NDJSON export & chain verify | `auditLogsRouter` (`/`, `/export`, `/verify`) | [`packages/server/src/routes/auditLogs.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auditLogs.ts) |

### 1.3 Operational CRUD Services & Governed Integrations

| Domain | Functions / Symbols | File |
| --- | --- | --- |
| Patients CRUD + tenant guard | `listPatients()`, `getPatient()`, `assertPatientInTenant()`, `createPatient()`, `updatePatient()`, `archivePatient()` | [`packages/server/src/services/patientService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/patientService.ts) |
| Observations CRUD + idempotent ingest | `createObservation()`, `listObservations()`, `ingestObservations()`, `getObservation()` | [`packages/server/src/services/observationService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/observationService.ts) |
| Tasks CRUD + state machine | `createTask()`, `listTasks()`, `getTask()`, `updateTask()` | [`packages/server/src/services/taskService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/taskService.ts) |
| Time entries + billing review | `createTimeEntry()`, `listTimeEntries()`, `reviewTimeEntry()` | [`packages/server/src/services/timeEntryService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/timeEntryService.ts) |
| Webhook HMAC + adapter ingest | `verifyWebhookSignature`, `integrationsRouter` | [`packages/server/src/routes/integrations.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/integrations.ts) |
| Vendor adapters | `fhirAdapter`, `hl7Adapter`, `deviceAdapter` | [`packages/server/src/integrations/fhirAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/fhirAdapter.ts), [`hl7Adapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/hl7Adapter.ts), [`deviceAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/deviceAdapter.ts) |
| Seed & index migration | `seed.ts`, `migrate-indexes.ts` | [`packages/server/src/scripts/seed.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/seed.ts), [`packages/server/src/scripts/migrate-indexes.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/migrate-indexes.ts) |
| Frontend client & panels | `api`, `App`, `LoginPanel`, `PatientPanel`, `VitalsPanel`, `TaskPanel`, `TimeEntryPanel`, `AuditLogPanel` | [`packages/web/src/api.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/api.ts), [`packages/web/src/App.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/App.tsx) |

---

## 2. Verified Defects & Fixes Applied

| # | Defect Found | Root Cause | Fix Applied |
| --- | --- | --- | --- |
| 1 | **CI Run `48493298748` failed at `Unit tests`** | `security.test.ts` imported `auditService.ts` -> `env.ts`, which exited `1` when CI had no `.env` file (`MONGODB_URI`, `JWT_SECRET`, `WEBHOOK_SECRET` missing). | `packages/server/scripts/run-tests.mjs` injects throwaway test defaults via `??=` before executing `node --test`. |
| 2 | **Audit hash chain broke under 10 concurrent writes** (`valid: false, checked: 45`) | `recordAudit()` read latest `entryHash` and wrote `AuditLog.create()` without serialization, forking `prevHash` across parallel requests. | Added per-tenant `seq` unique partial index on `AuditLog`, in-process per-tenant async queue + optimistic duplicate-`seq` retry in `recordAudit()`, and `seq`-ordered verification in `verifyTenantAuditChain()`. |
| 3 | **Failed webhook retries dropped as `200 duplicate`** | `integrations.ts` created `WebhookEvent` before `adapter.parse()`, so a `400` validation failure permanently locked `(tenantId, source, eventId)` and made retries return `200 { status: 'duplicate' }`. | Check `WebhookEvent` only blocks retries when `status === 'processed'`; parse & schema-validate payload first, record `status: 'failed'` on parse error, and atomically transition missing/`failed` -> `processed` on valid ingest. |
| 4 | **TOTP replay within 90-second window** (`200`, `200` on same code) | `verifyTotp()` checked `window = 1` (±1 30s step) without storing the last consumed step per user. | Added `verifyTotpStep()` returning the matched counter step and `User.lastTotpStep`; `verifyUserCredentials()` atomically enforces `lastTotpStep < step` via `mongoose.trusted`. |
| 5 | **`clinician` seeded scopes mismatched route RBAC** (`403` on patient update, vitals post, time entry) | Routes permitted `clinician` role, but `seed.ts` omitted `patient/Patient.u`, `patient/Observation.c`, `user/TimeEntry.rs`, `user/TimeEntry.write`. | Aligned `clinician@demo-clinic.test` scopes in `seed.ts` with all routes permitting `clinician`, and expanded demo seed data across all 5 programs, vitals, task states, time entries, and audit rows. |

---

## 3. Governing Standards Baseline (Researched Reference)

1. **HIPAA Security Rule (45 CFR §164.312 & §164.502(e))**:
   - **§164.312(a)(1) Access Control**: Unique user IDs (`User._id`), least-privilege RBAC + SMART scopes, automatic logoff / short-lived JWTs (`15m`) + rotating refresh tokens.
   - **§164.312(b) Audit Controls**: Record and examine activity across ePHI access, modification, login, and privilege use without writing PHI values into logs.
   - **§164.312(c)(1) Integrity**: Tamper-evident SHA-256 hash chaining on `AuditLog` + external WORM sink shipping (`AUDIT_SINK_URL` / `AUDIT_SINK_FILE`).
   - **§164.312(d) Person/Entity Authentication**: `REQUIRE_MFA=true` enforcing `amr` includes `otp` or `mfa` (TOTP or email OTP).
   - **§164.312(e)(1) Transmission Security & §164.502(e) BAA**: TLS via reverse proxy; `Tenant.baaSignedAt` enforced before auth, OTP, OAuth, or webhook ingest (`403 BAA_REQUIRED`).
2. **HL7 SMART App Launch 2.0 / 2.2**:
   - Discovery via `/.well-known/smart-configuration` and `/.well-known/jwks.json` (`RS256`).
   - Mandatory PKCE (`code_challenge_method=S256`) for authorization code flow (`POST /api/v1/oauth/token`).
   - Granular CRUDS scopes (`patient/<Resource>.rs`, `user/<Resource>.write`, `launch/patient`, `openid`, `fhirUser`, `offline_access`), server down-scoping to intersection of client and user scopes.
3. **CMS Care Management Programs (CCM, RPM, BHI, PCM, APCM)**:
   - **Patient consent** (written or verbal, timestamped in record) is required prior to outreach/billing; rolling annual re-consent is not required unless changing billing practitioner.
   - **Time-tracked programs**: CCM (≥20 min/month), PCM (≥30 min/month), RPM (device transmission + interactive management time), BHI (monthly time increments).
   - **Bundle-based program (APCM)**: Tiered by complexity/chronic conditions and **does not require minute tracking**; cannot be double-billed alongside overlapping CCM/PCM/BHI codes for the same patient/month.

---

## 4. Proposed Fortifications for Next Build Phase

These architectural enhancements were identified during audit and should be prioritized in the next milestone:

1. **HIPAA ePHI Read Audit Coverage**: Log `read` events (summary / resource list access) on `GET /patients`, `GET /patients/:patientId/observations`, `GET /tasks`, and `GET /time-entries` (currently only `GET /patients/:id` logs `read`).
2. **Access Token Revocation & Session Kill Switch**: Add `tokenVersion` on `User` (and/or `RevokedToken` `jti` TTL store) checked inside `authenticate()`, so `POST /auth/logout`, user disablement, or tenant suspension invalidates active 15m access tokens immediately instead of waiting for `exp`.
3. **Per-User MFA Method Gating & Account-Level Lockout**: Add `mfaPolicy` (`'totp' | 'email_otp' | 'any'`) on `User`/`Tenant` so privileged roles (`org_admin`, `clinician`) can enforce authenticator-only MFA without email fallback, and key `loginLimiter`/`otpLimiter` by `(tenantSlug, email)` in addition to IP to resist distributed spraying.
4. **CMS Program & Consent Enforcement**:
   - Block creating `outreach` tasks or `TimeEntry` rows for `discharged` patients or patients missing program consent (`ccmConsentAt` / `rpmConsentAt` / `bhiConsentAt`), returning a clear `409` or `422` operational warning.
   - Handle **APCM** explicitly (track monthly service-element availability rather than requiring billable minutes, and flag overlapping CCM/PCM entries in the same `billingMonth`).
5. **Interactive SMART on FHIR Browser Consent Screen & `offline_access`**: Add `offline_access` scope handling (`refresh_token` issued only when granted for OAuth clients) and a `/oauth/authorize` React consent page in `packages/web` so EHR launches complete end-to-end in a browser.
6. **Gmail SMTP Warning**: Gmail App Passwords work with `smtp.gmail.com:587` (`SMTP_SECURE=false`) for non-PHI test accounts only; Gmail provides no HIPAA BAA, so production deployments must use a BAA-covered SMTP relay.
