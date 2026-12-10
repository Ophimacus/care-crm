# Care CRM — ERD & Flowcharts

Data model and core flows for the multi-tenant care-coordination CRM
(Express 5 + Mongoose 8 server, React 18 + Vite web). Field detail is from
`packages/server/src/models/`; flows mirror `routes/` + `services/`.
Companion documents: [`ARCHITECTURE.md`](ARCHITECTURE.md) (files & functions),
[`README.md`](README.md) (API table), [`docs/FORTIFICATION-AND-STANDARDS.md`](docs/FORTIFICATION-AND-STANDARDS.md).

**Rendered PNGs** (same diagrams, for slides/print — sources in [`diagrams/`](diagrams/)):
[ERD](diagrams/erd.png) ·
[Request lifecycle](diagrams/flow-request-lifecycle.png) ·
[Auth & session](diagrams/flow-auth-session.png) ·
[Webhook ingest](diagrams/flow-webhook-ingest.png) ·
[Care workflow](diagrams/flow-care-workflow.png)

**How to read the ERD:** crow's-foot notation — `||--o{` means "one to zero-or-many"
(e.g. one Tenant has many Users). PK = primary key, FK = foreign key (an ObjectId
`ref`), UK = unique index. Only key fields are shown; every collection also has
`_id` and timestamps unless noted.

---

## 1. Entity–Relationship Diagram

13 MongoDB collections. Every care-data collection carries `tenantId` — tenant
isolation is structural, not a filter added later. Only `OAuthClient` (global
app registry) and `RateLimitBucket` (composite string key) have no tenant FK.
Key fields only; all collections also carry `_id` and timestamps (`createdAt`/
`updatedAt`) unless noted.

```mermaid
erDiagram
    TENANT ||--o{ USER : "has (tenantId)"
    TENANT ||--o{ PATIENT : "has (tenantId)"
    TENANT ||--o{ OBSERVATION : "has (tenantId)"
    TENANT ||--o{ TASK : "has (tenantId)"
    TENANT ||--o{ TIME_ENTRY : "has (tenantId)"
    TENANT ||--o{ AUDIT_LOG : "has (tenantId)"
    TENANT ||--o{ WEBHOOK_EVENT : "has (tenantId)"
    TENANT ||--o{ OTP_CHALLENGE : "has (tenantId)"
    TENANT ||--o{ REFRESH_TOKEN : "has (tenantId)"
    TENANT ||--o{ AUTH_CODE : "has (tenantId)"
    USER ||--o{ PATIENT : "primaryClinicianId (optional)"
    PATIENT ||--o{ OBSERVATION : "patientId"
    PATIENT ||--o{ TASK : "patientId"
    PATIENT ||--o{ TIME_ENTRY : "patientId"
    USER ||--o{ TASK : "createdBy, assigneeId, note author"
    USER ||--o{ TIME_ENTRY : "userId (logger), reviewedBy (reviewer)"
    USER ||--o{ OBSERVATION : "recordedBy (optional)"
    USER ||--o{ AUDIT_LOG : "actorId (optional)"
    USER ||--o{ OTP_CHALLENGE : "userId"
    USER ||--o{ REFRESH_TOKEN : "userId (familyId groups rotation)"
    USER ||--o{ AUTH_CODE : "userId"
    OAUTH_CLIENT ||--o{ AUTH_CODE : "clientId (logical)"
    PATIENT ||--o{ AUTH_CODE : "launchPatientId (optional)"
    TASK ||--|{ TASK_NOTE : "notes[] embedded subdocs"

    TENANT {
        ObjectId _id PK
        string slug UK "unique, login key"
        string name
        string status "active | suspended"
        string timezone
        datetime baaSignedAt "BAA gate: null = blocked"
    }
    USER {
        ObjectId _id PK
        ObjectId tenantId FK
        string email "UK per tenant"
        string displayName
        string roles "array enum, min 1"
        string scopes "array, derived from roles"
        string passwordHash "scrypt, select:false"
        string mfaSecret "TOTP base32, select:false"
        int lastTotpStep "replay guard, select:false"
        bool mfaEnabled
        string status "active | disabled"
        datetime lastLoginAt
    }
    PATIENT {
        ObjectId _id PK
        ObjectId tenantId FK
        string mrn "UK per tenant"
        string firstName
        string lastName
        date dateOfBirth
        string phone
        string email
        string program "CCM RPM BHI PCM APCM"
        string status "enrolled | paused | discharged"
        ObjectId primaryClinicianId FK "optional"
        datetime ccmConsentAt "consent subdoc"
        datetime rpmConsentAt "consent subdoc"
        datetime bhiConsentAt "consent subdoc"
        datetime archivedAt "soft delete"
    }
    OBSERVATION {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId patientId FK
        string type "blood_pressure heart_rate weight spo2 glucose"
        datetime measuredAt
        int systolic "40-300, optional"
        int diastolic "20-200, optional, < systolic"
        int heartRate "optional"
        float weightKg "optional"
        int spo2 "optional"
        int glucoseMgDl "optional"
        string source "manual device ehr_fhir ehr_hl7v2"
        string deviceId "optional"
        string externalId "UK per tenant+source (partial)"
        ObjectId recordedBy FK "optional"
    }
    TASK {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId patientId FK
        string type "outreach care_plan_review billing_exception time_reconciliation"
        string title
        string description "optional"
        string status "open in_progress blocked done cancelled"
        string priority "low normal high urgent"
        ObjectId assigneeId FK "optional"
        datetime dueAt "optional"
        ObjectId createdBy FK
        datetime closedAt "set on done/cancelled"
    }
    TASK_NOTE {
        string body "embedded in TASK.notes[], no _id"
        ObjectId authorId FK
        datetime at
    }
    TIME_ENTRY {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId patientId FK
        ObjectId userId FK "logger"
        string program
        date serviceDate "date only, not log time"
        string billingMonth "YYYY-MM index key"
        int minutes "1-240"
        string activity "outreach care_coordination education device_review documentation"
        string note "optional"
        string status "draft submitted approved rejected"
        ObjectId reviewedBy FK "optional"
        datetime reviewedAt "optional"
        string reviewReason "required when rejected"
    }
    AUDIT_LOG {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId actorId FK "optional, null = system"
        string actorRoles "array snapshot"
        string action "create read update delete login login_failed token_refresh logout otp_request ingest review"
        string resourceType "patient observation task time_entry user tenant session webhook"
        string resourceId "optional"
        string changedFields "array of NAMES, never values"
        string outcome "success | failure"
        string ip "optional"
        string requestId "optional"
        int seq "UK per tenant (partial), monotonic"
        string prevHash "SHA-256 chain"
        string entryHash "SHA-256 chain"
        datetime createdAt "no updatedAt: append-only"
    }
    WEBHOOK_EVENT {
        ObjectId _id PK
        ObjectId tenantId FK
        string source "fhir hl7v2 device"
        string eventId "UK per tenant+source"
        string payloadHash "dedupe evidence"
        string status "processed | failed | duplicate"
        int observationCount
        string error "optional, truncated"
    }
    OTP_CHALLENGE {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId userId FK
        string codeHash "HMAC only, never the code"
        datetime expiresAt "TTL index"
        int attempts "lockout at 5"
        datetime consumedAt "single use"
    }
    REFRESH_TOKEN {
        ObjectId _id PK
        ObjectId tenantId FK
        ObjectId userId FK
        string familyId "rotation family"
        string tokenHash "UK, HMAC only"
        string amr "auth methods array"
        datetime expiresAt "TTL index"
        datetime revokedAt "optional"
        string replacedByHash "rotation link"
    }
    OAUTH_CLIENT {
        ObjectId _id PK
        string clientId UK "SMART app id"
        string name
        string redirectUris "exact-match array"
        string allowedScopes "array"
        bool confidential
        string status "active | disabled"
    }
    AUTH_CODE {
        ObjectId _id PK
        string codeHash UK "HMAC only"
        string clientId "logical FK to OAUTH_CLIENT"
        ObjectId tenantId FK
        ObjectId userId FK
        ObjectId launchPatientId FK "optional SMART launch context"
        string redirectUri
        string scopes "granted array"
        string codeChallenge "PKCE S256"
        datetime expiresAt "TTL index, single use"
        datetime consumedAt "optional"
    }
    RATE_LIMIT_BUCKET {
        string key PK "UK, limiter:identity composite"
        int count
        datetime resetAt "TTL index"
    }
```

### Model rules worth knowing

- **Tenant-first:** every care/auth collection starts queries with `tenantId`;
  cross-tenant IDs resolve to 404, never 403.
- **Idempotency is structural:** `Observation` unique `(tenantId, source, externalId)`,
  `WebhookEvent` unique `(tenantId, source, eventId)`, `RefreshToken.tokenHash` unique,
  `AuditLog` unique partial `(tenantId, seq)`.
- **Ephemeral by TTL:** `OtpChallenge`, `RefreshToken`, `AuthCode`, `RateLimitBucket`
  self-delete at `expiresAt`/`resetAt`; reads still expiry-check (Mongo sweeps ~1/min).
- **Secrets never stored in plaintext:** `passwordHash` (scrypt), `codeHash`,
  `tokenHash` (HMAC) — and the first three are `select: false`, so queries can't leak them.
- **Append-only audit:** no update/delete path exists; `changedFields` holds names only.
  Rows chain to themselves per tenant: each row's `prevHash` is the previous row's
  `entryHash`, ordered by the monotonic `seq`.
- **Soft archive:** patients archive via `archivedAt`; history stays readable.

---

## 2. Flowchart — API request lifecycle

**Context:** every `/api/v1/*` call takes this path. Notice the ordering guarantees:
authentication and both authorization locks run *before* validation, validation runs
*before* any database access, and the audit write is awaited *before* the response —
an unlogged write fails the request instead of silently succeeding.

```mermaid
flowchart TD
    A["Client (React web / EHR app / device gateway)"] --> B["Rate limit<br/>apiLimiter · loginLimiter · webhookLimiter"]
    B --> C{"Route needs auth?"}
    C -- "public (login, health, well-known)" --> H
    C -- "protected /api/v1/*" --> D["authenticate()<br/>JWT verify + MFA (amr) check"]
    D -- fail --> X1["401 / 403 MFA_REQUIRED"]
    D --> E{"requireRole + requireScope pass?"}
    E -- no --> X2["403 FORBIDDEN"]
    E -- yes --> F["validate() — Zod safeParse<br/>body / query / params (.strict)"]
    F -- invalid --> X3["400 VALIDATION_FAILED with field details"]
    F -- valid --> G["Service layer<br/>tenantId from token in every filter"]
    G --> I[("MongoDB<br/>Mongoose models")]
    I --> J["recordAudit() — awaited<br/>field names only, hash-chained"]
    J --> K["200 / 201 { data }"]
    H --> G
```

## 3. Flowchart — Authentication & session

**Context:** login checks run BAA → password → MFA, in that order, and every failure
writes a `login_failed` audit row. The TOTP branch claims the matched 30-second step
atomically (`lastTotpStep`), so a code can't be replayed inside its window. On the
refresh side, rotation plus reuse-detection means a stolen-and-replayed refresh token
revokes the whole family and forces re-login.

```mermaid
flowchart TD
    A["POST /auth/login<br/>tenantSlug + email + password + mfaCode"] --> B{"Tenant active<br/>and BAA signed?"}
    B -- no --> X1["401 / 403 BAA_REQUIRED + audit login_failed"]
    B -- yes --> C{"User exists, active,<br/>scrypt password OK?"}
    C -- no --> X2["401 Invalid credentials<br/>+ audit login_failed + rate limit"]
    C -- yes --> D{"mfaEnabled?"}
    D -- no --> I["Issue tokens, amr = [pwd]<br/>(routes then reject: MFA_REQUIRED)"]
    D -- yes --> E{"TOTP step claim (CAS on lastTotpStep)<br/>OR live email OTP consume?"}
    E -- no --> X3["401 + audit login_failed"]
    E -- yes --> I
    I --> J["Access JWT 15 min (roles+scopes frozen)<br/>+ rotating refresh token (new family)"]
    J --> K["App calls APIs → 401 on expiry"]
    K --> L["Single-flight silent refresh<br/>POST /auth/refresh"]
    L --> M{"Refresh token valid<br/>and unused?"}
    M -- yes --> N["Rotate: revoke old, issue new pair<br/>retry original request once"]
    M -- no, replay detected --> O["Revoke ENTIRE token family<br/>force re-login"]
    M -- no, expired/revoked --> P["Session ended → login screen"]
    J --> Q["Logout: revoke refresh family<br/>access JWT expires naturally (≤15 min)"]
```

## 4. Flowchart — Webhook ingest (FHIR / HL7 / device)

**Context:** the signature is verified on the raw body *before* any parsing, so
unauthenticated callers can't probe the payload contract. Idempotency has two layers:
the `WebhookEvent` ledger (a `failed` delivery can be corrected and retried with the
same `eventId`) and the `(tenantId, source, externalId)` upsert in the ingest itself,
so retries can never duplicate a reading.

```mermaid
flowchart TD
    A["Vendor sends POST /integrations/:source/observations"] --> B["Webhook rate limit"]
    B --> C{"HMAC-SHA256 signature<br/>valid on raw body?"}
    C -- no --> X1["401 SIGNATURE_INVALID"]
    C -- yes --> D["Zod envelope<br/>(tenantSlug, eventId, payload)"]
    D --> E{"Tenant active + BAA signed?"}
    E -- no --> X2["401 / 403 BAA_REQUIRED"]
    E -- yes --> F{"WebhookEvent already<br/>processed for eventId?"}
    F -- yes --> G["200 { status: duplicate } — no re-ingest"]
    F -- no --> H["adapter.parse(payload)<br/>FHIR R4 · HL7 ORU · device JSON"]
    H --> I["CanonicalObservation per item<br/>Zod guard (bounds, ISO measuredAt)"]
    I --> J["Claim idempotency:<br/>promote failed→processed or insert"]
    J --> K["ingestObservations()<br/>patients by MRN → bulk upsert<br/>(tenantId, source, externalId)"]
    K --> L["Audit 'ingest' row (field names only)"]
    L --> M["202 { inserted, duplicates,<br/>unmatchedPatients, rejected[] }"]
    H -- parse throws --> N["Record WebhookEvent status=failed<br/>sender may retry corrected payload"]
    I -.-> N
```

## 5. Flowchart — Care-coordination workflow (operations view)

**Context:** the human workflow the software supports. Note where the system stops:
consent, tasks, readings intake, and time capture are operational; the only
decision diamond is *billing review*, and it is made by practice personnel —
the monthly-minutes node is a guide for that human decision, never an automated
billability determination. Every step lands in the hash-chained audit trail.

```mermaid
flowchart TD
    A["Patient enrolled in program<br/>CCM / RPM / BHI / PCM / APCM"] --> B{"Consent recorded?"}
    B -- no --> C["Consent-missing exception<br/>on Today until recorded"]
    B -- yes --> D["Today queue: overdue / blocked / due-soon tasks"]
    D --> E["Coordinator works task<br/>Start, Block/resume, Complete"]
    E --> F["Handoff notes appended<br/>author + timestamp"]
    F --> G["Readings arrive (manual / device / FHIR / HL7)<br/>operational flags only — no clinical judgment"]
    G --> H["Staff log time (minutes, activity, service date)"]
    H --> I{"Billing review"}
    I -- "Approve (two-step)" --> J["Entry approved"]
    I -- "Reject (reason required)" --> K["Coordinator corrects<br/>and resubmits"]
    J --> L["Monthly minutes vs program guide<br/>(final CPT sign-off stays with practice)"]
    K --> H
    L --> M["Audit trail: every step<br/>hash-chained, exportable, verifiable"]
```
