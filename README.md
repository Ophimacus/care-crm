# Care CRM

Multi-tenant care management CRM for **non-clinical** care coordination: CCM, RPM, BHI, PCM and APCM
workflows. Licensed clinicians and client practices keep all medical judgment, care-plan approvals and
final CPT billing sign-off.

Monorepo layout:

```
packages/server   Express 5 + Mongoose 8 + TypeScript (API, contracts, adapters)
packages/web      React 18 + Vite + TypeScript (coordination workspace)
```

## Separation of duties

| The CRM does | The CRM does not |
| --- | --- |
| Outreach queues, task handoff, billing exception queues | Diagnose, treat or approve a care plan |
| Monthly time capture and reconciliation | Decide what is billable |
| Device and EHR data intake with bounds checks | Interpret a reading clinically |
| Audit trail of every ePHI access | Store clinical notes as a system of record |

## The four backend patterns

### 1. Zod boundary guard (`src/middleware/validate.ts`)

Every route declares its schemas. `safeParse` runs before any Mongoose call or service logic.

```ts
router.post(
  '/',
  requireRole('org_admin', 'care_coordinator'),
  requireScope('patient/Patient.c'),
  validate({ body: CreatePatientSchema }),
  handler,
);
```

- Unknown keys are rejected (`.strict()`), so a client cannot smuggle `tenantId` or `_id`.
- Physiological bounds live in the contract: systolic 40–300, diastolic 20–200, SpO2 50–100,
  weight 1–500 kg, glucose 10–1000 mg/dL, and diastolic must be below systolic.
- `measuredAt` must be ISO-8601 with an offset, is normalised to a UTC `Date`, and cannot be in the
  future or older than 365 days.
- Failures return `400` with `{ error: { code: 'VALIDATION_FAILED', details: [{ path, message, code }] } }`.
- Types come from the same schema: `export type CreatePatientInput = z.infer<typeof CreatePatientSchema>`.

### 2. Tenant isolation from the token only

`authenticate()` verifies the JWT and puts `tenantId` on `req.auth`. Every service takes that
`tenantId` and adds it to the query filter. A cross-tenant id returns `404`, never `403`, so the API
does not confirm that another practice's record exists.

### 3. RBAC, MFA and an append-only audit trail

- Roles: `org_admin`, `care_coordinator`, `clinician`, `billing`, `auditor`.
- Scopes follow SMART-on-FHIR least privilege (`patient/Observation.rs`, `user/CarePlan.write`, ...).
- A token minted without a second factor is rejected on every route (`REQUIRE_MFA=true`).
- Account creation (`POST /users`) is org_admin only; there is no self-registration. Scopes are derived from roles on the server, never accepted from the client. New users sign in with an email code (no TOTP secret is issued at creation).
- Every mutation and every patient read writes an `AuditLog` row. Only field **names** are stored,
  never values, so the audit store holds no PHI. The write is awaited: an unlogged write fails.

### 4. Governed integration layer (`src/integrations`)

```
vendor payload -> adapter.parse() -> canonical shape -> Zod guard -> Mongoose
```

- `fhirAdapter` reads FHIR R4 Bundles of `Observation` resources (LOINC codes).
- `hl7Adapter` reads HL7 v2 `ORU^R01` messages (PID-3, OBX segments, OBX-4 grouping).
- `deviceAdapter` reads the cellular gateway JSON and converts units.
- Each adapter owns one vendor schema. A vendor change breaks one file, not the models or the UI.
- Inbound webhooks are HMAC-SHA256 verified **before** the body schema runs, then deduplicated by
  `(tenantId, source, eventId)` in `WebhookEvent`. A retried delivery cannot duplicate a reading.

## API

All routes are under `/api/v1` and need `Authorization: Bearer <token>` unless noted.

| Method | Path | Roles |
| --- | --- | --- |
| POST | `/auth/login` (public) | — |
| POST | `/auth/email-otp/request` (public) | — |
| POST | `/auth/refresh` (public, rotates token) | — |
| POST | `/auth/logout` (public, revokes family) | — |
| GET | `/auth/me` | any |
| GET / POST | `/oauth/authorize` (SMART PKCE S256) | — |
| POST | `/oauth/token` (`authorization_code`, `refresh_token`) | — |
| GET | `/oauth/userinfo` | any |
| GET | `/.well-known/jwks.json`, `/.well-known/smart-configuration` | — |
| GET | `/patients` | any with `patient/Patient.rs` |
| POST | `/patients` | org_admin, care_coordinator |
| GET | `/patients/:id` | any with `patient/Patient.rs` |
| PATCH | `/patients/:id` | org_admin, care_coordinator, clinician |
| DELETE | `/patients/:id` (soft) | org_admin |
| GET | `/patients/:patientId/observations` | any with `patient/Observation.rs` |
| POST | `/patients/:patientId/observations` | org_admin, care_coordinator, clinician |
| GET | `/tasks` | any with `user/Task.rs` |
| POST | `/tasks` | org_admin, care_coordinator, clinician, billing |
| PATCH | `/tasks/:id` | same as create |
| GET | `/time-entries` | any with `user/TimeEntry.rs` |
| POST | `/time-entries` | org_admin, care_coordinator, clinician |
| POST | `/time-entries/:id/review` | org_admin, billing |
| GET | `/audit-logs`, `/audit-logs/export`, `/audit-logs/verify` | org_admin, auditor |
| POST | `/users` (create account; scopes derived from roles server-side) | org_admin |
| POST | `/integrations/:source/observations` (HMAC, not JWT) | — |
| GET | `/healthz`, `/readyz` (public) | — |

Task status changes follow an explicit state machine (`src/contracts/task.ts`). An illegal move
returns `409` with the allowed next states.

## Web workspace

The React app is one screen of panels. Each panel shows only when the signed-in user has the scope
for it, so the API rules also hold in the UI.

| Panel | Endpoint | Visible to |
| --- | --- | --- |
| Patients | `/patients` | any with `patient/Patient.rs` |
| Readings | `/patients/:id/observations` | any with `patient/Observation.rs` |
| Work queue | `/tasks` | any with `user/Task.rs` |
| Time entries | `/time-entries`, `/time-entries/:id/review` | any with `user/TimeEntry.rs`; approve and reject need org_admin or billing |
| Audit log | `/audit-logs` | org_admin, auditor |

The time entry panel filters by status through the API. A rejection needs a reason, because the
coordinator must correct the entry. The audit panel is read-only and filters by record type.

The visual rules, the design tokens and the [Impeccable](https://github.com/pbakaus/impeccable)
workflow live in [`docs/UI-GUIDE.md`](docs/UI-GUIDE.md). Read it before you change a screen.

### Sign-in and email codes

The second factor is a 6-digit code. It can come from an authenticator app (TOTP) or from email.

- `POST /auth/email-otp/request` takes `{ tenantSlug, email }` and sends a code. The reply is always
  `202 { data: { sent: true } }`, so the route never says whether an account exists.
- The code lives 10 minutes (`OTP_TTL_MINUTES`), allows 5 wrong tries, and is stored only as an
  HMAC of tenant, user and code. Asking for a new code cancels the old one.
- `POST /auth/login` still needs the password. The `mfaCode` field accepts a TOTP code or a live
  email code. The token gets `amr: ['pwd', 'otp']` in both cases.
- Requests are limited to 5 per address and email in 10 minutes. Every request writes an
  `otp_request` audit row.

To send mail locally, run a capture server and read the messages in a browser:

```bash
npm run dev:mail      # Maildev: SMTP on 127.0.0.1:1025, web inbox on http://127.0.0.1:1080
```

Then press **Email me a code** on the sign-in screen. The message arrives in the Maildev inbox, not in
a real mailbox. Point `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` at a real relay to send
real mail. Gmail works for a demo with an app password, but it has no BAA and must not carry patient
data. Use it only with test users.

## Run it

```bash
npm install
npm run dev:db        # in-memory MongoDB on 127.0.0.1:27017, no install needed
npm run dev:mail      # local SMTP capture (Maildev), inbox on http://127.0.0.1:1080
npm run seed          # demo tenant, users, patients, tasks, readings, submitted time entries
npm run dev:server    # http://127.0.0.1:4000
npm run dev:web       # http://127.0.0.1:5173
```

`dev:db` keeps all data in memory and drops it when the process stops. For a persistent
database, point `MONGODB_URI` in `packages/server/.env` at any MongoDB instance and skip
`dev:db`.

Run the steps in three terminals, or start `dev:db` first and then the two apps.

`npm run seed` prints the demo password, the TOTP secret and a current 6-digit code. Add the secret to
any authenticator app, or set `REQUIRE_MFA=false` in `packages/server/.env` for local work.

## Checks

```bash
npm run lint          # ESLint, both packages
npm run format:check  # Prettier
npm run typecheck     # tsc, both packages, no emit
npm run build         # tsc (server) + vite build (web)
npm test              # Node unit tests (contracts, adapters, security helpers)
npm run ui:detect     # Impeccable design detector, no agent needed
npm run e2e           # in-memory MongoDB, real seed, real API, database read-back
npm run migrate:indexes # synchronize Mongoose indexes in production
```

`npm run e2e` needs no external database. It starts an in-memory MongoDB, runs `dist/scripts/seed.js`,
starts the app, logs in with a generated TOTP code, creates a patient, posts a reading, checks that an
out-of-bounds reading is rejected, reads the audit rows back, and proves tenant isolation. It exits
non-zero on any failure.

`.github/workflows/ci.yml` runs the full CI/CD pipeline on every push to `main`, `v*` tags, and pull requests:

1. **Checks**: ESLint, Prettier, TypeScript (`tsc`), production build, unit tests (`npm test`), Impeccable detector (`npm run ui:detect`), and the API E2E suite (`npm run e2e`).
2. **Container & Smoke Test**: Builds `Dockerfile`, runs `migrate-indexes.js` and boots the production container (`RS256` + `SERVE_WEB=true`) against `mongo:8`, verifies `/healthz`, `/readyz`, `/.well-known/jwks.json`, `/.well-known/smart-configuration`, and `/`, then publishes tagged images to `ghcr.io/ophimacus/care-crm` on `main` and `v*` tags.
3. **Deploy**: Triggers `DEPLOY_WEBHOOK_URL` (when configured in the `production` environment) or records the published GHCR digest in the workflow summary.

## Production & deployment

- `Dockerfile`, `docker-compose.yml`, and `deploy/nginx.conf` build and serve both packages (`HOST=0.0.0.0`, `SERVE_WEB=true`).
- RS256 + JWKS (`/.well-known/jwks.json`) and SMART on FHIR PKCE (`/.well-known/smart-configuration`) are built in. Set `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY` in production.
- `RATE_LIMIT_STORE` defaults to `mongo` in production (`RateLimitBucket` TTL collection).
- `seed` refuses to run when `NODE_ENV=production`. Run `npm run migrate:indexes` before rollout (`autoIndex` is off in production).
- `Tenant.baaSignedAt` is enforced at login, token refresh, OTP request, OAuth launch, and webhook ingest (`403 BAA_REQUIRED`).
- `AuditLog` entries are SHA-256 hash-chained per tenant, verifiable via `GET /api/v1/audit-logs/verify`, exportable as NDJSON via `/audit-logs/export`, and optionally shipped to `AUDIT_SINK_URL` or `AUDIT_SINK_FILE`.
- Run MongoDB as a replica set, enable encryption at rest, and send sign-in codes through a relay covered by a BAA. Consumer mail (Gmail, Outlook) has no BAA.
