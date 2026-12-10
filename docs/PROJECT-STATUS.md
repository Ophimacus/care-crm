# Care CRM — Project Index, Status & Progress Report

**Workspace:** `d:\DDC CORE\SampleCRM`  
**Repository:** `https://github.com/Ophimacus/care-crm.git` (`main`)  
**Package:** `care-crm` `v0.1.0` (npm workspaces monorepo)  
**Last Updated:** December 10, 2026

---

## 1. Executive Summary

Care CRM is a multi-tenant, HIPAA-oriented **non-clinical care coordination CRM** covering **CCM, RPM, BHI, PCM, and APCM** workflows. Licensed clinicians and client practices retain all medical judgment, care-plan approvals, and final CPT billing sign-offs; the CRM owns outreach queues, task handoffs, vitals intake, monthly time capture/review, SMART on FHIR launch auth, and a hash-chained ePHI audit trail.

### Current Status

- **Email OTP milestone committed & pushed (`b640036`)**: Reviewed the uncommitted email OTP MFA flow, removed the legacy `docs/screenshots/dashboard.png`, fixed a Mongoose `sanitizeFilter` `$in` bug in `observationService.ts`, expanded `e2e-check.mjs`, and pushed to `origin/main`.
- **Presentation readiness implemented**: Added role/scope-gated UI workflows in `packages/web` for patient detail/edit/consent/archive, task creation/handoff notes/status transitions, time entry logging, success feedback banners, and automatic rotating refresh token renewal on `401`.
- **Production & HIPAA hardening implemented**: Added RS256 + JWKS (`/.well-known/jwks.json`), SMART on FHIR OAuth 2.0 + OIDC Authorization Code + PKCE (`S256`), rotating refresh tokens with reuse-family revocation, MongoDB-backed shared rate limiting, `Tenant.baaSignedAt` enforcement (`403 BAA_REQUIRED`), per-tenant SHA-256 hash-chained `AuditLog` + `/verify` + `/export` + external WORM sink (`AUDIT_SINK_URL` / `AUDIT_SINK_FILE`), `NODE_ENV=production` seed guard, `migrate:indexes` script, and `Dockerfile` / `docker-compose.yml` / `deploy/nginx.conf` deployment packaging.
- **Automated test coverage**: Added 13 unit tests (`packages/server/src/__tests__/*.test.ts`) and an expanded end-to-end API + DB verification suite (`packages/server/scripts/e2e-check.mjs`).

---

## 2. Tech Stack & Workspace Index

### 2.1 Root & Deployment

| Path | Purpose |
| --- | --- |
| [`package.json`](file:///d:/DDC%20CORE/SampleCRM/package.json) | Workspace scripts (`build`, `typecheck`, `lint`, `format`, `test`, `e2e`, `ui:detect`, `migrate:indexes`, `dev:*`, `seed`) |
| [`README.md`](file:///d:/DDC%20CORE/SampleCRM/README.md) | Architecture, separation of duties, API routes, web panels, run/check/deploy guide |
| [`docs/UI-GUIDE.md`](file:///d:/DDC%20CORE/SampleCRM/docs/UI-GUIDE.md) | Impeccable design tokens, component rules, and pre-ship checklist |
| [`docs/PROJECT-STATUS.md`](file:///d:/DDC%20CORE/SampleCRM/docs/PROJECT-STATUS.md) | This project index and status report |
| [`.env.example`](file:///d:/DDC%20CORE/SampleCRM/.env.example) | Env template (MongoDB, RS256/HS256 JWT, CORS/SERVE_WEB, webhook HMAC, rate limit store, audit sink, SMTP, OTP) |
| [`.github/workflows/ci.yml`](file:///d:/DDC%20CORE/SampleCRM/.github/workflows/ci.yml) | CI pipeline: `npm ci`, `lint`, `format:check`, `typecheck`, `build`, `npm test`, `npm run e2e` |
| [`Dockerfile`](file:///d:/DDC%20CORE/SampleCRM/Dockerfile), [`.dockerignore`](file:///d:/DDC%20CORE/SampleCRM/.dockerignore) | Multi-stage Node 22 Alpine container building server + serving built web bundle (`0.0.0.0:4000`) |
| [`docker-compose.yml`](file:///d:/DDC%20CORE/SampleCRM/docker-compose.yml), [`deploy/nginx.conf`](file:///d:/DDC%20CORE/SampleCRM/deploy/nginx.conf) | MongoDB replica set (`rs0`), Care CRM app with persistent WORM audit volume, and Nginx reverse proxy |

### 2.2 Backend (`packages/server/src`)

- **Config & Boot**: [`config/env.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/config/env.ts), [`db/connect.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/db/connect.ts), [`app.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/app.ts), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/index.ts), [`types/express.d.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/types/express.d.ts)
- **Zod Contracts (`src/contracts`)**: [`common.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/common.ts), [`auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/auth.ts), [`oauth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/oauth.ts), [`patient.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/patient.ts), [`observation.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/observation.ts), [`task.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/task.ts), [`timeEntry.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/timeEntry.ts), [`webhook.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/webhook.ts), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/contracts/index.ts)
- **Mongoose Models (`src/models`)**: [`tenant.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/tenant.ts), [`user.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/user.ts), [`patient.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/patient.ts), [`observation.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/observation.ts), [`task.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/task.ts), [`timeEntry.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/timeEntry.ts), [`auditLog.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/auditLog.ts), [`webhookEvent.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/webhookEvent.ts), [`otpChallenge.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/otpChallenge.ts), [`refreshToken.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/refreshToken.ts), [`oauthClient.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/oauthClient.ts), [`authCode.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/authCode.ts), [`rateLimitBucket.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/models/rateLimitBucket.ts)
- **Middleware (`src/middleware`)**: [`validate.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/validate.ts), [`auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/auth.ts), [`rbac.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/rbac.ts), [`requestContext.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/requestContext.ts), [`errorHandler.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/middleware/errorHandler.ts)
- **Security & Utility Libs (`src/lib`)**: [`jwtKeys.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/jwtKeys.ts), [`baa.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/baa.ts), [`rateLimit.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/rateLimit.ts), [`otp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/otp.ts), [`mailer.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/mailer.ts), [`totp.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/totp.ts), [`hmac.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/hmac.ts), [`password.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/password.ts), [`logger.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/logger.ts), [`errors.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/errors.ts), [`doc.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/doc.ts), [`ids.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/lib/ids.ts)
- **Integrations (`src/integrations`)**: [`adapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/adapter.ts), [`fhirAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/fhirAdapter.ts), [`hl7Adapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/hl7Adapter.ts), [`deviceAdapter.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/deviceAdapter.ts), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/integrations/index.ts)
- **Services (`src/services`)**: [`authService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/authService.ts), [`oauthService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/oauthService.ts), [`otpService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/otpService.ts), [`auditService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/auditService.ts), [`patientService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/patientService.ts), [`observationService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/observationService.ts), [`taskService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/taskService.ts), [`timeEntryService.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/services/timeEntryService.ts)
- **Routes (`src/routes`)**: [`health.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/health.ts), [`wellKnown.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/wellKnown.ts), [`index.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/index.ts), [`auth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auth.ts), [`oauth.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/oauth.ts), [`patients.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/patients.ts), [`tasks.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/tasks.ts), [`timeEntries.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/timeEntries.ts), [`auditLogs.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/auditLogs.ts), [`integrations.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/routes/integrations.ts)
- **Tests & Scripts**: [`src/__tests__/contracts.test.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/__tests__/contracts.test.ts), [`src/__tests__/integrations.test.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/__tests__/integrations.test.ts), [`src/__tests__/security.test.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/__tests__/security.test.ts), [`src/scripts/seed.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/seed.ts), [`src/scripts/migrate-indexes.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/src/scripts/migrate-indexes.ts), [`scripts/dev-db.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/server/scripts/dev-db.ts), [`scripts/e2e-check.mjs`](file:///d:/DDC%20CORE/SampleCRM/packages/server/scripts/e2e-check.mjs)

### 2.3 Frontend (`packages/web/src`)

- [`App.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/App.tsx) — Scope-gated workspace, success/error banners, session refresh & 401 redirect handlers
- [`api.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/api.ts) — Typed client with deduplicated rotating refresh retry on 401
- [`types.ts`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/types.ts), [`styles.css`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/styles.css), [`main.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/main.tsx)
- Components: [`LoginPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/LoginPanel.tsx), [`PatientPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/PatientPanel.tsx), [`VitalsPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/VitalsPanel.tsx), [`TaskPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TaskPanel.tsx), [`TimeEntryPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/TimeEntryPanel.tsx), [`AuditLogPanel.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/AuditLogPanel.tsx), [`StatusPill.tsx`](file:///d:/DDC%20CORE/SampleCRM/packages/web/src/components/StatusPill.tsx)

---

## 3. Verification Status

| Check | Command | Status | Scope Covered |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | **PASS** | Both `packages/server` and `packages/web` |
| Prettier | `npm run format:check` | **PASS** | All workspace files |
| TypeScript | `npm run typecheck` | **PASS** | Server + Web strict TS |
| Build | `npm run build` | **PASS** | Server `tsc` + Web Vite bundle |
| Unit Tests | `npm test` | **PASS** (13/13) | Zod contracts, FHIR/HL7/device adapters, scrypt/HMAC/TOTP/BAA/audit hash helpers |
| UI Detector | `npm run ui:detect` | **PASS** (0 findings) | 12 files in `packages/web/src` (static source rules) |
| Full E2E Suite | `npm run e2e` | **PASS** | RS256 JWKS, SMART PKCE, refresh rotation/reuse, email OTP, patient CRUD/search, vitals, tasks, time entries, FHIR/HL7/device webhooks, audit hash verify/export/WORM sink, Mongo rate limits, tenant isolation, BAA guard, prod seed guard |

---

## 4. Remaining Operational Considerations (Beyond Code)

- Generate and inject production `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` (RS256), `WEBHOOK_SECRET`, and `OTP_PEPPER` via a secrets manager before deploying.
- Provision a MongoDB replica set with encryption at rest and run `npm run migrate:indexes` during release rollout.
- Configure a BAA-covered SMTP relay (`SMTP_*`) and an immutable external WORM/SIEM target (`AUDIT_SINK_URL` with `AUDIT_SINK_REQUIRED=true` or object-locked storage).
- Browser-level Playwright/DOM E2E tests and React ErrorBoundary/pagination UI controls can be layered next as the product expands beyond 50 records per view.
