# Care CRM — Architecture & Code Map

**Read this first.** One document that names every file that matters, the core
functions inside it, and why they exist. For run instructions see
[`HOW-TO-START.md`](HOW-TO-START.md); for the API table see [`README.md`](README.md);
for presentation material see [`presentation/`](presentation/); for the ERD and
flowcharts (with rendered PNGs) see [`DIAGRAMS.md`](DIAGRAMS.md).

---

## 1. What this system is (and is not)

Care CRM is a **multi-tenant, non-clinical care-coordination CRM** for CCM, RPM,
BHI, PCM and APCM programs. It moves operational work — outreach queues, task
handoffs, reading intake, monthly time capture, consent tracking, billing
exceptions — and records who did what, when.

| The CRM does | The CRM does **not** |
|---|---|
| Outreach queues, task handoff, time capture & review | Diagnose, treat, or approve a care plan |
| Bounded intake of device/EHR readings | Interpret a reading clinically |
| Monthly minutes vs. program targets (operational guides) | Decide what is billable or sign off CPT codes |
| Append-only audit trail of ePHI access | Act as the clinical system of record |

Licensed clinicians and practices keep all medical judgment and final billing
sign-off. That boundary is enforced in code: forward-looking words like
"diagnosed" or "billable" never appear as system decisions.

## 2. Stack at a glance

| Layer | Choice |
|---|---|
| Monorepo | npm workspaces: `packages/server`, `packages/web` (Node ≥ 20.11, CI uses 22) |
| Server | **Express 5 + Mongoose 8 (MongoDB) + TypeScript**, ESM, strict mode |
| Web | **React 18 + Vite 6 + TypeScript**, custom CSS (no component framework) |
| Contracts | **Zod** — runtime validation; TypeScript types derived with `z.infer` |
| Auth | JWT (RS256 + JWKS in production), rotating refresh tokens, TOTP or email-OTP MFA, SMART-on-FHIR OAuth 2.0 + PKCE |
| Security | Helmet, CORS allow-list, scrypt passwords, HMAC webhooks, rate limits (memory → Mongo), SHA-256 hash-chained audit log |

## 3. Monorepo map

```
packages/server/src/
  contracts/     Zod schemas + z.infer types (the API's source of truth)
  models/        Mongoose schemas (13 collections)
  services/      Business logic — tenant-scoped, audit-aware
  routes/        Thin HTTP layer: auth → role/scope gates → validate → service
  middleware/    validate (Zod guard), auth (JWT+MFA), rbac, requestContext, errorHandler
  lib/           Security primitives: jwtKeys, password, totp, otp, hmac, baa, rateLimit…
  integrations/  Vendor adapters: FHIR R4, HL7 v2, device gateway → canonical shape
  config/ db/ types/ scripts/ __tests__/
packages/web/src/
  App.tsx        Shell: session, RBAC/scope gates, grouped navigation
  api.ts         Typed API client with silent-refresh retry
  lib/care.ts    Shared care-domain helpers (consent, overdue, minute targets)
  components/    Today, Patients, Vitals, Tasks, Time, Audit, Accounts panels
  styles.css     The whole design system (tokens first, components after)
```

## 4. One request, end to end

Every API call flows through the same chain — this is the pattern to copy:

```
HTTP → routes/index.ts (global rate limit)
     → authenticate()          JWT verified, MFA required, claims → req.auth
     → requireRole(...)        who are you allowed to be?
     → requireScope(...)       what are you allowed to touch?
     → validate({body|query|params})   Zod safeParse BEFORE any DB call
     → service(tenantId, ...)  tenantId ALWAYS from the token, never the body
     → recordAudit(...)        awaited; an unlogged write fails the request
     → { data } / { error: { code, message, details } }
```

Example — create a patient (`routes/patients.ts`):
`requireRole('org_admin','care_coordinator')` →
`requireScope('patient/Patient.c')` → `validate({ body: CreatePatientSchema })` →
`createPatient(tenantId, input)` → unique `(tenantId, mrn)` index → audit row with
**field names only** → `201 { data }`.

## 5. The four backend patterns (non-negotiable)

### Pattern 1 — Zod boundary guard
`middleware/validate.ts` · `validate()` runs `safeParse` before Mongoose or logic.
Schemas are `.strict()` — unknown keys (smuggled `tenantId`, `_id`, `scopes`) are
rejected with `400 VALIDATION_FAILED`. Physiological bounds live in the contract
(`contracts/observation.ts`): systolic 40–300, diastolic 20–200 and < systolic,
SpO₂ 50–100, weight 1–500 kg, glucose 10–1000 mg/dL, `measuredAt` ISO-8601 with
offset, never future, never older than 365 days. Types are derived, never hand-written:
`z.infer<typeof CreatePatientSchema>`.

### Pattern 2 — Tenant isolation from the token only
`middleware/auth.ts` puts `tenantId` on `req.auth` from the verified JWT. Every
service method takes that `tenantId` and puts it in the query filter
(`tenantFilter()` in `observationService.ts` is the template). A cross-tenant ID
returns **404, never 403** — the API never confirms another practice's record exists.

### Pattern 3 — RBAC + MFA + append-only audit
Roles: `org_admin`, `care_coordinator`, `clinician`, `billing`, `auditor`
(`contracts/auth.ts`). Scopes are SMART-on-FHIR least-privilege strings
(`patient/Patient.rs`, `user/Task.write`, …) enforced by `requireScope`.
A token minted without a second factor is rejected everywhere (`REQUIRE_MFA`).
Every mutation — and every single-patient read — writes an `AuditLog` row storing
field **names**, never values, so the audit store holds no PHI.

### Pattern 4 — Governed integration layer
`vendor payload → adapter.parse() → canonical shape → Zod guard → Mongoose`.
Each vendor schema lives in exactly one file under `integrations/` behind the
`IngestAdapter` interface (`adapter.ts`); a vendor change breaks one file, never
the models or the UI. Webhooks are HMAC-SHA256 verified **before** the body schema
runs, then deduplicated by `(tenantId, source, eventId)`.

## 6. Server — crucial files & core functions

### Boot & wiring
| File | Core functions | Why it matters |
|---|---|---|
| `src/index.ts` | `main()`, graceful SIGINT/SIGTERM shutdown | DB connect → listen (30s timeouts) → drain |
| `src/app.ts` | `createApp()` | Helmet, CORS allow-list, request IDs, JSON body **with raw bytes retained for HMAC**, static web hosting when `SERVE_WEB=true` |
| `src/config/env.ts` | `EnvSchema`, `env`, `resolvedHost`, `resolvedRateLimitStore` | Refuses to boot on bad config; production RS256 requires both PEM keys |
| `src/db/connect.ts` | `connectDatabase()`, `disconnectDatabase()`, `isDatabaseReady()` | `strictQuery` + `sanitizeFilter`, `autoIndex` off in production |
| `src/routes/index.ts` | `apiRouter` | Global rate limit; mounts every sub-router under `/api/v1` |

### Contracts — `src/contracts/` (Zod schemas + derived types)
| File | Crucial exports |
|---|---|
| `common.ts` | `ObjectIdSchema`, `IsoDateTimeSchema`, `PaginationSchema`, `paginationMeta()`, `toSkip()` |
| `auth.ts` | `RoleSchema`, `ScopeSchema`, `LoginSchema`, `TokenPayloadSchema`, `AuthContext` |
| `patient.ts` | `ProgramSchema` (CCM…APCM), `CreatePatientSchema`, `UpdatePatientSchema`, `ListPatientsQuerySchema` |
| `observation.ts` | `VitalTypeSchema`, `CreateObservationSchema` (bounds!), `CanonicalObservationSchema` (adapter output) |
| `task.ts` | `TASK_TRANSITIONS` (state machine), `CreateTaskSchema`, `UpdateTaskSchema` |
| `timeEntry.ts` | `CreateTimeEntrySchema` (minutes 1–240), `ReviewTimeEntrySchema` (reject ⇒ reason) |
| `oauth.ts` | `OAuthTokenSchema` (discriminated union by `grant_type`), PKCE verifier rules |
| `webhook.ts` | `IntegrationSourceSchema`, `WebhookEnvelopeSchema` |
| `user.ts` | `CreateUserSchema`, `ROLE_DEFAULT_SCOPES`, `deriveScopesForRoles()` |

### Models — `src/models/` (13 collections, all tenant-scoped)
`tenant` · `user` (unique tenant+email) · `patient` (unique tenant+MRN, soft-archive via `archivedAt`) ·
`observation` (unique tenant+source+externalId → idempotent ingest) · `task` (notes subdocs) ·
`timeEntry` (billingMonth + status indexes) · `auditLog` (unique partial `(tenantId, seq)`) ·
`webhookEvent` (unique tenant+source+eventId) · `refreshToken` (TTL + family index) ·
`otpChallenge` (TTL) · `oauthClient` · `authCode` (TTL) · `rateLimitBucket` (TTL, shared limiting in prod).

### Middleware — `src/middleware/`
| File | Core function | Job |
|---|---|---|
| `validate.ts` | `validate()`, `validatedBody/Query/Params()` | Zod boundary guard (Pattern 1) |
| `auth.ts` | `authenticate()` | JWT verify + MFA gate → `req.auth` |
| `rbac.ts` | `requireRole()`, `requireScope()` | The two locks (Pattern 3) |
| `requestContext.ts` | `requestContext` | `x-request-id` propagation into logs/audit |
| `errorHandler.ts` | `errorHandler`, `notFoundHandler` | Uniform `{ error: { code, message } }` envelope |

### Services — `src/services/` (business logic; routes stay thin)
| File | Core functions |
|---|---|
| `authService.ts` | `login()`, `verifyUserCredentials()` (password + TOTP-step claim or email OTP), `refreshSession()` (rotation + reuse-family revocation), `revokeRefreshToken()`, `signAccessToken()`, `getSessionUser()` |
| `otpService.ts` | `requestEmailOtp()` (always-202, newest-wins), `consumeEmailOtp()` (single-use, 5-try lockout) |
| `oauthService.ts` | `validateOAuthClient()`, `issueAuthorizationCode()`, `exchangeAuthorizationCode()` (PKCE S256), `exchangeRefreshGrant()` |
| `auditService.ts` | `recordAudit()` (per-tenant serialized, seq + hash chain, WORM shipping), `computeAuditHash()`, `verifyTenantAuditChain()` |
| `patientService.ts` | `listPatients()` (`?q=` server search), `getPatient()`, `createPatient()`, `updatePatient()`, `archivePatient()`, `assertPatientInTenant()` |
| `observationService.ts` | `createObservation()`, `listObservations()` (trusted `$gte/$lte` filters), `ingestObservations()` (idempotent bulk upsert), `getObservation()` |
| `taskService.ts` | `createTask()`, `listTasks()`, `getTask()`, `updateTask()` (state machine enforced → 409 with allowed next states) |
| `timeEntryService.ts` | `createTimeEntry()`, `listTimeEntries()`, `reviewTimeEntry()` (approve/reject; decided entries can't re-review) |
| `userService.ts` | `createUser()` (org-admin provisioned; scopes derived, never client-supplied) |

### Security & utility libs — `src/lib/`
| File | Core functions |
|---|---|
| `jwtKeys.ts` | `signJwt()`, `verifyJwt()`, `getJwks()` (RS256/JWKS, HS256 dev fallback) |
| `password.ts` | `hashPassword()` / `verifyPassword()` (scrypt, constant-time) |
| `totp.ts` | `currentTotp()`, `verifyTotpStep()` (returns matched step → replay-proof), `verifyTotp()` |
| `otp.ts` + `mailer.ts` | `generateOtp()`, `hashOtp()`/`otpMatches()` (HMAC of tenant+user+code); `sendMail()` (SMTP, recipient never logged) |
| `hmac.ts` | `signPayload()`, `verifySignature()` (constant-time webhook check) |
| `baa.ts` | `isBaaSigned()`, `assertBaaSigned()` → 403 `BAA_REQUIRED` at login/refresh/OTP/OAuth/webhook |
| `rateLimit.ts` | `FixedWindowLimiter.consume()`, `rateLimitMiddleware()`, `loginLimiter` / `apiLimiter` / `webhookLimiter` (memory dev → Mongo TTL buckets prod) |
| `errors.ts` | `AppError` + `badRequest/unauthenticated/forbidden/notFound/conflict`, `isDuplicateKeyError()` |
| `logger.ts`, `ids.ts`, `doc.ts` | pino logger; `newRequestId()`; Mongoose doc type helpers |

### Integrations — `src/integrations/`
| File | Core export | Handles |
|---|---|---|
| `adapter.ts` | `IngestAdapter` interface | The one-method contract (`parse(payload) → canonical[]`) |
| `fhirAdapter.ts` | `fhirAdapter` | FHIR R4 Bundles, LOINC Observation codes |
| `hl7Adapter.ts` | `hl7Adapter` | HL7 v2 `ORU^R01` (PID-3 patient, OBX segments grouped by OBX-4) |
| `deviceAdapter.ts` | `deviceAdapter` | Cellular gateway JSON + unit conversion (lb → kg) |
| `index.ts` | `adapters` registry | Source name → adapter map used by the webhook route |

### Routes — `src/routes/` (all under `/api/v1`, JWT+MFA unless noted)
`auth.ts` (login, email-otp, refresh, logout, me — public auth endpoints) ·
`oauth.ts` (authorize/token/userinfo) · `wellKnown.ts` (JWKS + SMART discovery, public) ·
`patients.ts` (patients CRUD + nested observations) · `tasks.ts` · `timeEntries.ts` ·
`auditLogs.ts` (list / export NDJSON / verify) · `integrations.ts` (HMAC webhooks) ·
`users.ts` (org-admin account creation) · `health.ts` (`/healthz`, `/readyz`).
Full endpoint × role table: `README.md` → API.

### Scripts & tests — `src/scripts/`, `scripts/`, `src/__tests__/`
`seed.ts` (demo tenant — refuses `NODE_ENV=production`) · `migrate-indexes.ts`
(production index sync) · `scripts/dev-db.ts` (in-memory Mongo) · `scripts/e2e-check.mjs`
(full API + DB read-back suite) · `scripts/run-tests.mjs` (Node test runner with
throwaway env defaults for CI) · `__tests__/contracts.test.ts`,
`integrations.test.ts`, `security.test.ts` (15 unit tests).

## 7. Web — crucial files & core functions (`packages/web/src/`)

| File | Core exports / role |
|---|---|
| `App.tsx` | `App` — session state, role+scope gates (`canReadPatients`, `canWriteTasks`, …), grouped rail navigation with overdue badge, silent-refresh wiring; each view renders only when authorized |
| `api.ts` | `request()` (401 → single-flight refresh → retry once), `ApiError`, `setSessionHandlers()`, `setUnauthorizedHandler()`, and typed methods: `login`, `logout`, `requestEmailOtp`, `listPatients(q)`, `getPatient`, `createPatient`, `updatePatient`, `archivePatient`, `listObservations`, `createObservation`, `listTasks`, `createTask`, `updateTask`, `listTimeEntries`, `createTimeEntry`, `reviewTimeEntry`, `listAuditLogs`, `createUser` |
| `types.ts` | DTO mirrors of the server (`Patient`, `Task`, `Observation`, `TimeEntry`, `AuditLogEntry`, `Session`, `Page<T>`) — server is source of truth |
| `lib/care.ts` | `consentKeyFor()`, `hasConsent()`, `PROGRAM_MONTHLY_MINUTES`, `currentBillingMonth()`, `isOverdue()`, `dueLabel()` — pure helpers, no I/O |
| `components/TodayPanel.tsx` | Attention queue (priority/due-sorted, MRN-masked), workload summary, monthly-minute meters (APCM shows no bar), consent-missing exceptions |
| `components/PatientPanel.tsx` | Directory (server search) + patient file: consent, contact, edit/archive, open-tasks context |
| `components/VitalsPanel.tsx` | Readings list with type labels, timestamps, previous-value comparison, operational flags + disclaimer; add-reading form |
| `components/TaskPanel.tsx` | Work queue: create (incl. due date), transitions, handoff notes, status filter |
| `components/TimeEntryPanel.tsx` | Log time; two-step approve; reject with required reason; status filter |
| `components/AuditLogPanel.tsx` | Read-only audit trail: resource filter, record/hash refs, field names only |
| `components/AccountPanel.tsx` | Org-admin-only account creation form (role picker; scopes derived server-side) |
| `components/LoginPanel.tsx` | Password + TOTP/email-code sign-in ("Email me a code") |
| `components/PageHeader.tsx` | Shared panel heading pattern (title + quiet meta + actions) |
| `components/StatusPill.tsx` | State → tone mapping in one place (`TONES`); text always accompanies color |
| `styles.css` | Design tokens (`:root`) then components — light theme, one blue accent, flat lists, visible focus, `prefers-reduced-motion` |

**UI rule that mirrors the API:** panels the token can't access are *hidden*, not
disabled. Hiding is presentation only — the server re-checks every call.

## 8. Auth & session flow (the security spine)

```
Login (tenantSlug + email + password [+ 6-digit code: TOTP or email OTP])
  → verifyUserCredentials(): BAA check → scrypt verify → MFA (TOTP step-claim
    compare-and-set, or one-time email OTP) → audit login/login_failed
  → access JWT (15 min: sub/roles/scopes/amr) + rotating refresh token (family)
Refresh: rotation on every use; replaying an old token revokes the whole family
Logout: revokes the refresh family (access token expires naturally ≤15 min)
SMART launch: GET /oauth/authorize (PKCE S256) → POST authorize → code →
  POST /oauth/token → access token + id_token; JWKS at /.well-known/jwks.json
```

## 9. Integration flow (device/EHR → readings)

```
POST /integrations/:source/observations
  → rate limit → HMAC verify (raw body) → Zod envelope (tenantSlug, eventId)
  → tenant lookup + BAA assert → adapter.parse(payload) → canonical candidates
  → CanonicalObservationSchema per item (bad items collected, not fatal)
  → WebhookEvent claim (failed deliveries may retry with corrected payload)
  → ingestObservations(): patients by MRN (trusted $in) → bulk upsert on
    (tenantId, source, externalId) → duplicates counted, never duplicated
  → audit 'ingest' row → 202 { inserted, duplicates, unmatchedPatients, rejected }
```

## 10. How to make common changes

| Change | Touch these files (in order) |
|---|---|
| New endpoint | `contracts/<domain>.ts` schema → `services/<domain>Service.ts` → `routes/<domain>.ts` (role+scope+validate+audit) → mount in `routes/index.ts` → web `api.ts` method + panel |
| New vital type | `contracts/observation.ts` enums + bounds → adapters → web `VitalsPanel` labels/flags |
| New vendor/EHR source | one new adapter in `integrations/` + register in `integrations/index.ts` + `IntegrationSourceSchema` — nothing else |
| New scope/role permission | `contracts/auth.ts` enums → seed + `ROLE_DEFAULT_SCOPES` (`contracts/user.ts`) → route gates → web gates in `App.tsx` |
| New panel/view | component in `components/` → `api.ts` method → nav item + scope gate in `App.tsx` → `PageHeader` + tokens in `styles.css` |
| Design-token change | `styles.css` `:root` only — never hex values in components |

## 11. Invariants — never break these

1. Validation before DB access; strict schemas everywhere (`tenantId` from token only).
2. Cross-tenant reads return 404; every query filters by `tenantId`.
3. Audit writes are awaited and store field names, never values; chain serialization
   (`recordAudit` per-tenant queue + unique `(tenantId, seq)`) stays intact.
4. Webhook HMAC checked on raw bytes before parsing; idempotency keys unchanged.
5. MFA required on every authenticated route; refresh rotation + reuse revocation intact.
6. No clinical language in UI copy (no diagnose/treat/billable decisions); flags stay operational.
7. Seed never runs in production; demo credentials never leave gitignored/local files.

## 12. Known deferred items (documented, deliberate)

List pagination UI beyond 50 rows · server-side monthly-minutes aggregation
(browser pages through entries instead) · read-audit coverage on list endpoints ·
idle-timeout auto-logoff · TLS termination in shipped nginx config · per-role MFA
policy · data-retention policy. Detail: `docs/FORTIFICATION-AND-STANDARDS.md`.
