# Care CRM — Project Index, Status & Progress Report

**Workspace:** `d:\DDC CORE\SampleCRM`  
**Repository:** `https://github.com/Ophimacus/care-crm.git` (`main` @ `de2aede`)  
**Package:** `care-crm` `v0.1.0` (npm workspaces monorepo)  
**Last Indexed:** December 10, 2026

---

## 1. Executive Summary

Care CRM is a multi-tenant, HIPAA-oriented **non-clinical care coordination CRM** covering **CCM, RPM, BHI, PCM, and APCM** workflows. Licensed clinicians and client practices retain all clinical judgment, care-plan approvals, and CPT billability decisions; the CRM owns outreach queues, task handoffs, vitals intake, monthly time capture/review, and an append-only ePHI audit log.

### Where the project stands right now

- **Core backend (`packages/server`)**: Express 5 + Mongoose 8 + Zod + TypeScript API is implemented with all four architectural guardrails (Zod boundary guard, token-derived tenant isolation, RBAC + SMART-style scopes + MFA + field-name-only `AuditLog`, and governed FHIR R4 / HL7 v2 / cellular device adapters).
- **Core frontend (`packages/web`)**: React 18 + Vite + TypeScript workspace is implemented with an Impeccable-audited light design system, scope-gated panels (Patients, Readings, Work Queue, Time Entries review, Audit Log), and 401 session-expiry redirect handling.
- **Tooling & CI**: ESLint 9, Prettier, TypeScript checks, Vite/TSC builds, in-memory MongoDB (`npm run dev:db`), API e2e check (`npm run e2e`), Impeccable detector (`npm run ui:detect`), and GitHub Actions CI (`.github/workflows/ci.yml`) are in place.
- **Uncommitted local work**: An **Email OTP second-factor login flow** (Nodemailer + Maildev + `OtpChallenge` TTL collection + "Email me a code" UI button) is implemented in the working tree across 13 modified tracked files and 4 new server files, alongside an untracked `docs/screenshots/dashboard.png` from before the UI redesign.
- **Verified in this session**: `npm run lint`, `npm run format:check`, `npm run typecheck`, and `npm run build` all pass cleanly on the current working tree. (`npm run e2e` could not open local loopback sockets inside the restricted sandbox; see Section 4.)

---

## 2. Tech Stack & Workspace Layout

| Layer | Technologies | Entry / Config |
| --- | --- | --- |
| Monorepo | npm workspaces, Node `>=20.11.0` | [`package.json`](file:///d:/DDC%20CORE/SampleCRM/package.json), [`tsconfig.base.json`](file:///d:/DDC%20CORE/SampleCRM/tsconfig.base.json) |
| Server (`@care-crm/server`) | Express `^5.1.0`, Mongoose `^8.9.5`, Zod `^3.24.1`, `jsonwebtoken` `^9.0.2`, `helmet` `^8.0.0`, `cors` `^2.8.5`, `pino` `^9.5.0`, `nodemailer` `^10.6.6`, TypeScript `^5.6.3` | [`packages/server/package.json`](file:///d:/DDC%20CORE/SampleCRM/packages/server/package.json), [`packages/server/tsconfig.json`](file:///d:/DDC%20CORE/SampleCRM/packages/server/tsconfig.json) |
| Web (`@care-crm/web`) | React `^18.3.1`, Vite `^6.0.7`, TypeScript `^5.6.3` | [`packages/web/package.json`](file:///d:/DDC%20CORE/SampleCRM/packages/web/package.json), [`packages/web/vite.config.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/vite.config.ts) |
| Local Dev Emulators | `mongodb-memory-server` `^12.0.0`, `maildev` `^2.2.1`, `tsx` `^4.19.2` | [`packages/server/scripts/dev-db.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/scripts/dev-db.ts) |
| Quality & CI | ESLint `^9.17.0`, Prettier `^3.4.2`, Impeccable CLI, GitHub Actions | [`eslint.config.js`](file:///d:/DDC%20CORE/SampleCRM/eslint.config.js), [`.github/workflows/ci.yml`](file:///d:/DDC%20CORE/SampleCRM/.github/workflows/ci.yml) |

---

## 3. Complete Project Index

### 3.1 Root Configuration, Docs & CI

| Path | Purpose | Git State |
| --- | --- | --- |
| [`README.md`](file:///d:/DDC%20CORE/SampleCRM/README.md) | Architecture, separation of duties, API table, UI workspace table, run/check commands, production notes | Modified (uncommitted OTP docs) |
| [`docs/UI-GUIDE.md`](file:///d:/DDC%20CORE/SampleCRM/docs/UI-GUIDE.md) | Impeccable workflow, detector usage, CSS design tokens, component rules, pre-ship checklist | Tracked (`eaafd30`) |
| [`docs/screenshots/dashboard.png`](file:///d:/DDC%20CORE/SampleCRM/docs/screenshots/dashboard.png) | Pre-Impeccable UI screenshot (legacy styling) | **Untracked** |
| [`.env.example`](file:///d:/DDC%20CORE/SampleCRM/.env.example) | Environment variable template (DB, JWT, CORS, webhook HMAC, SMTP, OTP) | Modified (uncommitted SMTP/OTP vars) |
| [`packages/server/.env`](file:///d:/DDC%20CORE/SampleCRM/packages/server/.env) | Local runtime environment file | Gitignored (present locally) |
| [`.github/workflows/ci.yml`](file:///d:/DDC%20CORE/SampleCRM/.github/workflows/ci.yml) | Runs `npm ci`, `lint`, `format:check`, `typecheck`, `build`, `e2e` on push to `main` and PRs | Tracked |
| [`eslint.config.js`](file:///d:/DDC%20CORE/SampleCRM/eslint.config.js), [`.prettierrc.json`](file:///d:/DDC%20CORE/SampleCRM/.prettierrc.json), [`.editorconfig`](file:///d:/DDC%20CORE/SampleCRM/.editorconfig) | Lint, formatting, and editor defaults | Tracked |

### 3.2 Backend (`packages/server/src`)

#### Boot, Config & Database

| File | Responsibility |
| --- | --- |
| [`src/index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/index.ts) | Connects to MongoDB and starts HTTP server bound to `127.0.0.1:PORT` with graceful `SIGINT`/`SIGTERM` shutdown |
| [`src/app.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/app.ts) | Express 5 app setup: `helmet`, single-origin `cors`, `requestContext`, `pino-http`, JSON body parser with `rawBody` capture (1 MB limit), routes, `notFoundHandler`, `errorHandler` |
| [`src/config/env.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/config/env.ts) | Fail-fast Zod validation of `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_*`, `ACCESS_TOKEN_TTL`, `WEB_ORIGIN`, `WEBHOOK_SECRET`, `REQUIRE_MFA`, and (uncommitted) `SMTP_*` / `MAIL_FROM` / `OTP_*` |
| [`src/db/connect.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/db/connect.ts) | Mongoose 8 connection (`strictQuery: true`, `sanitizeFilter: true`, `maxPoolSize: 20`, `autoIndex` off in production) and `isDatabaseReady()` |
| [`src/types/express.d.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/types/express.d.ts) | Express `Request` augmentation (`requestId`, `rawBody`, `auth`, `validated`) |

#### Zod Contracts (`src/contracts`) — Pattern 1 Boundary Guard

| File | Schemas & Rules |
| --- | --- |
| [`common.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/common.ts) | `ObjectIdSchema`, `IsoDateTimeSchema` (requires timezone offset, transforms to UTC `Date`), `PaginationSchema`, `SearchSchema`, `IdParamSchema`, pagination helpers |
| [`auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/auth.ts) | `RoleSchema` (`org_admin`, `care_coordinator`, `clinician`, `billing`, `auditor`), `ScopeSchema` (12 SMART-style scopes), `LoginSchema`, `TokenPayloadSchema`, `EmailOtpRequestSchema` (uncommitted) |
| [`patient.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/patient.ts) | `ProgramSchema` (`CCM`, `RPM`, `BHI`, `PCM`, `APCM`), `PatientStatusSchema`, `CreatePatientSchema`, `UpdatePatientSchema`, `ListPatientsQuerySchema` |
| [`observation.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/observation.ts) | `VitalTypeSchema`, `CreateObservationSchema`, `ListObservationsQuerySchema`, `CanonicalObservationSchema` (systolic 40–300, diastolic 20–200, diastolic < systolic, HR 20–300, weight 1–500 kg, SpO2 50–100, glucose 10–1000 mg/dL, `measuredAt` ≤ +5m future and ≤ 365 days old) |
| [`task.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/task.ts) | `TaskTypeSchema`, `TaskStatusSchema`, `TASK_TRANSITIONS` state machine (`open`, `in_progress`, `blocked`, `done`, `cancelled`), `CreateTaskSchema`, `UpdateTaskSchema` (append-only `note`), `ListTasksQuerySchema` |
| [`timeEntry.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/timeEntry.ts) | `CreateTimeEntrySchema` (1–240 min, `YYYY-MM-DD`), `ReviewTimeEntrySchema` (rejection requires `reason` ≥ 3 chars), `ListTimeEntriesQuerySchema` |
| [`webhook.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/webhook.ts) | `IntegrationSourceSchema` (`fhir`, `hl7v2`, `device`), `WebhookEnvelopeSchema` (`eventId`, `tenantSlug`, `sentAt`, `payload`) |
| [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/index.ts) | Barrel exports for all contracts |

#### Mongoose Models (`src/models`)

| File | Collection & Key Indexes / Semantics |
| --- | --- |
| [`tenant.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/tenant.ts) | `Tenant`: unique `slug`, `status` (`active` \| `suspended`), `timezone`, `baaSignedAt` |
| [`user.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/user.ts) | `User`: unique `(tenantId, email)`, `roles`, `scopes`, `select: false` on `passwordHash` and `mfaSecret`, `mfaEnabled` |
| [`patient.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/patient.ts) | `Patient`: unique `(tenantId, mrn)`, `(tenantId, status, program)`, `(tenantId, lastName, firstName)`, timestamped `consent`, soft delete via `archivedAt` |
| [`observation.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/observation.ts) | `Observation`: `(tenantId, patientId, measuredAt)`, partial unique `(tenantId, source, externalId)` for idempotent ingest |
| [`task.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/task.ts) | `Task`: `(tenantId, status, dueAt)`, `(tenantId, assigneeId, status)`, embedded append-only `notes` |
| [`timeEntry.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/timeEntry.ts) | `TimeEntry`: `(tenantId, billingMonth, status)`, `(tenantId, userId, serviceDate)`, reviewer fields |
| [`auditLog.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/auditLog.ts) | `AuditLog`: append-only (`createdAt` only), stores `changedFields` (names only, never values); uncommitted edit adds `otp_request` action |
| [`webhookEvent.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/webhookEvent.ts) | `WebhookEvent`: unique `(tenantId, source, eventId)` idempotency ledger + `payloadHash` |
| [`otpChallenge.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/otpChallenge.ts) | **Untracked:** `OtpChallenge` storing HMAC `codeHash`, `attempts`, `consumedAt`, and TTL index on `expiresAt` |

#### Middleware & Shared Libraries (`src/middleware`, `src/lib`)

| File | Responsibility |
| --- | --- |
| [`middleware/validate.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/validate.ts) | Runs `safeParse` on `params`, `query`, `body`; returns `400 VALIDATION_FAILED` with field-level issues |
| [`middleware/auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/auth.ts) | Verifies HS256 JWT (`iss`, `aud`), checks `amr` contains `otp`/`mfa` when `REQUIRE_MFA=true`, populates `req.auth` |
| [`middleware/rbac.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/rbac.ts) | `requireRole(...)` and `requireScope(...)` guards returning `403 FORBIDDEN` |
| [`middleware/requestContext.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/requestContext.ts) | Assigns/propagates `x-request-id` correlation ID |
| [`middleware/errorHandler.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/errorHandler.ts) | Maps `AppError`, Zod, Mongoose validation/cast/duplicate-key errors, and bad JSON to safe responses without leaking PHI |
| [`lib/logger.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/logger.ts) | `pino` logger redacting auth headers, `req.body`, passwords, MFA codes, names, DOB, phone, email, notes, MRN |
| [`lib/password.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/password.ts) | `scrypt` password hashing + constant-time verification |
| [`lib/totp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/totp.ts) | RFC 6238 SHA-1 TOTP generator/verifier (±1 30s window) |
| [`lib/hmac.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/hmac.ts) | SHA-256 HMAC signing + constant-time signature verification |
| [`lib/rateLimit.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/rateLimit.ts) | In-memory `FixedWindowLimiter` (`loginLimiter`: 10 per 5 min) |
| [`lib/errors.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/errors.ts), [`lib/doc.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/doc.ts), [`lib/ids.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/ids.ts) | `AppError` constructors, Mongoose `.lean()` doc types, request ID generator |
| [`lib/otp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/otp.ts) | **Untracked:** CSPRNG 6-digit OTP generation, HMAC-SHA256 hashing bound to `tenantId:userId:code`, `timingSafeEqual` check |
| [`lib/mailer.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/mailer.ts) | **Untracked:** Singleton Nodemailer SMTP transporter; logs metadata only (redacts recipient email) |

#### Services, Integrations, Routes & Scripts

| Area | Files |
| --- | --- |
| Integrations (`src/integrations`) | [`adapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/adapter.ts), [`fhirAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/fhirAdapter.ts) (FHIR R4 Bundle/Observation LOINC mapper), [`hl7Adapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/hl7Adapter.ts) (HL7 v2.5.1 `ORU^R01` PID-3 + OBX/OBX-4 mapper), [`deviceAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/deviceAdapter.ts) (cellular gateway JSON + lb-to-kg conversion), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/index.ts) |
| Services (`src/services`) | [`auditService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/auditService.ts), [`authService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/authService.ts), [`otpService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/otpService.ts) (**untracked**), [`patientService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/patientService.ts), [`observationService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/observationService.ts), [`taskService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/taskService.ts), [`timeEntryService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/timeEntryService.ts) |
| Routes (`src/routes`) | [`health.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/health.ts) (`/healthz`, `/readyz`), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/index.ts), [`auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auth.ts) (`/login`, `/me`, uncommitted `/email-otp/request`), [`patients.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/patients.ts) (CRUD + nested observations), [`tasks.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/tasks.ts), [`timeEntries.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/timeEntries.ts), [`auditLogs.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auditLogs.ts), [`integrations.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/integrations.ts) |
| Scripts | [`src/scripts/seed.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/seed.ts) (seeds `demo-clinic`, 5 role users, 3 patients, 3 tasks, 3 time entries, 3 observations), [`scripts/dev-db.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/scripts/dev-db.ts) (in-memory MongoDB on `127.0.0.1:27017`), [`scripts/e2e-check.mjs`](file:///d:/DDC%20CORE/SampleCRM/packages/server/scripts/e2e-check.mjs) (API + DB read-back checks) |

### 3.3 Frontend (`packages/web`)

| File | Responsibility |
| --- | --- |
| [`index.html`](file:///d:/DDC%20CORE/SampleCRM/packages/web/index.html), [`src/main.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/main.tsx) | HTML shell and React 18 root mount |
| [`src/App.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/App.tsx) | `sessionStorage` session management, 401 unauthorized handler returning user to login with notice, scope-gated workspace grid, error banner |
| [`src/api.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/api.ts) | Typed `fetch` client under `/api/v1` with `ApiError` and 401 callback hook (uncommitted `requestEmailOtp`) |
| [`src/types.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/types.ts) | Frontend DTO types mirroring server contracts |
| [`src/styles.css`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/styles.css) | Design tokens, 18px/14px/13px scale, spacing rhythm, flat list rows, pills, banners, responsive single-column breakpoint |
| [`src/components/LoginPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/LoginPanel.tsx) | Practice slug, email, password, 6-digit MFA code, session-ended notice, uncommitted "Email me a code" trigger |
| [`src/components/PatientPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/PatientPanel.tsx) | Patient list, client-side search (name/MRN), selection, and "Add patient" form (MRN, first/last name, DOB, program) |
| [`src/components/VitalsPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/VitalsPanel.tsx) | Selected patient's readings list + create reading form (BP, HR, weight, SpO2, glucose) |
| [`src/components/TaskPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TaskPanel.tsx) | Work queue list + status transition buttons (`Start` -> `in_progress`, `Complete` -> `done`) |
| [`src/components/TimeEntryPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TimeEntryPanel.tsx) | Status-filtered time entries + `org_admin`/`billing` Approve & Reject (reason ≥ 3 chars) actions |
| [`src/components/AuditLogPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/AuditLogPanel.tsx) | Read-only audit trail with `resourceType` filter and Refresh button |
| [`src/components/StatusPill.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/StatusPill.tsx) | Shared tone-mapped status pill |

---

## 4. Progress Timeline & Current Check Results

### 4.1 Git Commit History (`main` -> `origin/main`)

1. **`7a5d563` — Initial commit: multi-tenant care management CRM** (76 files)  
   Scaffolded the monorepo, Mongoose models, Zod contracts, 4 backend patterns, FHIR/HL7/device adapters, seed script, and initial 4-panel web UI.
2. **`aa6f608` — Add local dev database, e2e check, lint gates and CI** (35 files)  
   Added `dev-db.ts`, `e2e-check.mjs`, ESLint 9 flat config, Prettier, `.editorconfig`, `.github/workflows/ci.yml`, and `PORT=0` support.
3. **`cc60808` — Make the e2e check run without a .env file** (1 file)  
   Supplied throwaway secrets in `e2e-check.mjs` so GitHub Actions CI passes on clean checkouts (prior run `48358199441` reported green).
4. **`eaafd30` — Apply an Impeccable design system to the web UI** (15 files)  
   Added `TimeEntryPanel.tsx`, `AuditLogPanel.tsx`, `StatusPill.tsx`, reworked `styles.css` with tokens and accessibility attributes, wrote `docs/UI-GUIDE.md`, and added `npm run ui:detect`.
5. **`461694d` — Seed demo time entries for the review queue** (1 file)  
   Updated `seed.ts` to seed 3 submitted time entries for billing review demos.
6. **`de2aede` — Return to sign in when the session expires** (4 files)  
   Added `setUnauthorizedHandler` in `api.ts`/`App.tsx` so 401 responses with a token clear `sessionStorage` and show a neutral notice on `LoginPanel.tsx`.

### 4.2 Uncommitted Local Work (Pending Review & Commit)

- **Email OTP MFA flow** (13 modified files + 4 untracked files: `src/models/otpChallenge.ts`, `src/lib/otp.ts`, `src/lib/mailer.ts`, `src/services/otpService.ts`):
  - Adds `POST /api/v1/auth/email-otp/request` (`202` uniform reply, 5 requests / 10 min rate limit, `otp_request` audit log, 10-minute TTL, max 5 attempts, newest-only invalidation).
  - Updates `login()` in `authService.ts` to accept either TOTP or a live email OTP as `mfaCode`.
  - Adds `maildev@2.2.1` (`npm run dev:mail`) and `nodemailer` (`SMTP_*` env vars), plus "Email me a code" button on `LoginPanel.tsx`.
- **Legacy screenshot**: `docs/screenshots/dashboard.png` (untracked, shows the pre-Impeccable UI).

### 4.3 Verification Results (Observed in This Session)

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | **PASS** (exit 0) | Checked both `packages/server` and `packages/web` |
| Prettier | `npm run format:check` | **PASS** (exit 0) | All matched files formatted |
| TypeScript | `npm run typecheck` | **PASS** (exit 0) | `tsc --noEmit` on server and web |
| Production Build | `npm run build` | **PASS** (exit 0) | Server `tsc` + Vite bundle (`163.82 kB` JS, `7.92 kB` CSS) |
| API E2E Script | `npm run e2e` | **Blocked in sandbox** (exit 1) | Failed with `connect EACCES 127.0.0.1:55312` when `seed.js` connected to `MongoMemoryServer` inside the sandboxed terminal; previously verified by prior agent & CI |
| Unit / Component Tests | — | **Not present** | `0` `*.test.*` or `*.spec.*` files exist under `packages/` |
| UI Visual / Impeccable Scan | `npm run ui:detect` | **Not run this session** | Prior agent reported 0 findings on `eaafd30` |

---

## 5. Remaining Gaps & Recommended Next Steps

### 5.1 Immediate Housekeeping

1. **Commit & push the email OTP feature** after deciding whether users can use TOTP and email OTP interchangeably or should be gated by an explicit per-user MFA method.
2. **Extend `scripts/e2e-check.mjs`** to cover:
   - `POST /api/v1/integrations/:source/observations` (HMAC validation, FHIR/HL7/device payloads, duplicate webhook idempotency).
   - Task status transitions (`409` on invalid moves, `200` on valid moves).
   - Time entry create + approve/reject (and `400` without rejection reason).
   - Email OTP request -> verify -> reuse rejection (e.g., testing `otpService` or local SMTP).
3. **Refresh or remove `docs/screenshots/dashboard.png`** so documentation matches the Impeccable UI.

### 5.2 Presentation / Demo Readiness Gaps

- **Missing UI creation forms**:
  - No form in [`TimeEntryPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TimeEntryPanel.tsx) to call `POST /api/v1/time-entries` (coordinators cannot log time in the UI).
  - No form in [`TaskPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TaskPanel.tsx) to create tasks or append handoff notes, and no `blocked` / `cancelled` controls.
  - No patient detail/edit/archive view in [`PatientPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/PatientPanel.tsx) (phone, email, consent dates, clinician assignment, status updates are backend-only).
- **UX polish for demos**:
  - No success feedback/toast banner after mutations (only errors are surfaced in [`App.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/App.tsx)).
  - 15-minute JWT lifetime (`ACCESS_TOKEN_TTL=15m`) has no silent refresh, so live demos log out at minute 15.
  - No pagination controls in any panel (hardcoded `?limit=50`).

### 5.3 Production & HIPAA Readiness Gaps

- **Deployment & Networking**: [`src/index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/index.ts) hard-codes `HOST = '127.0.0.1'`; there is no `Dockerfile`, container compose config, reverse proxy, or static hosting for `packages/web/dist`.
- **Auth & SMART on FHIR**:
  - Currently resource-owner password + HS256 JWT only; **OAuth 2.0 + OIDC / SMART on FHIR (Authorization Code + PKCE)** endpoints and **RS256 + JWKS** key rotation are not yet built.
  - No refresh token or token revocation store.
  - [`FixedWindowLimiter`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/rateLimit.ts) is in-process memory (resets on restart, not shared across instances); non-auth routes have no rate limits.
- **Database & Indexes**: `autoIndex` is disabled when `NODE_ENV === 'production'` ([`src/db/connect.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/db/connect.ts)), and no index/migration script exists to build unique/compound indexes in production.
- **Seed Safety**: [`src/scripts/seed.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/seed.ts) has no `NODE_ENV === 'production'` guard against seeding hardcoded demo credentials.
- **Compliance & Operations**:
  - `Tenant.baaSignedAt` is stored in [`tenant.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/tenant.ts) but never enforced during login/ingest.
  - `AuditLog` has no external WORM/write-once sink, export endpoint/runbook, or retention policy.
  - No unit/integration test suite (Vitest/Jest/Node test runner), no React ErrorBoundary, no metrics/tracing, and no dependency/secret scanning in CI.
