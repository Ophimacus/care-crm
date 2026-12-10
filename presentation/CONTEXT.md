# Care CRM — Presentation Screenshots & Browser Test Record

All images live in [`images/`](images/) next to this file. Filenames below
(`01-login.jpeg` … `12-patients-narrow400.jpeg`) refer to that folder.

Captured by browser automation against the running local stack
(`dev:db` + `dev:server` :4000 + `dev:web` :5173 + Maildev :1080) on the
`feat/ui-ux-redesign-v1.1` branch. Demo tenant `demo-clinic`, seeded demo
data plus clearly-labeled QA entries created during testing (see Data notes).
Counts shown in screenshots (tasks, minutes, audit rows) are as-of capture.

## File integrity audit (2026-12-10)

Re-audited before packaging: all 12 files are valid JPEGs, and every image
referenced below exists on disk (no missing or orphan files).

| File | Size | Dimensions |
|---|---|---|
| `images/01-login.jpeg` | 26 KB | 1000×700 |
| `images/02-today-admin.jpeg` | 69 KB | 1000×700 |
| `images/03-patients-search.jpeg` | 41 KB | 1000×700 |
| `images/04-patient-detail.jpeg` | 64 KB | 1000×700 |
| `images/05-vitals.jpeg` | 73 KB | 1000×700 |
| `images/06-tasks.jpeg` | 67 KB | 1000×700 |
| `images/07-time-submitted.jpeg` | 63 KB | 1000×700 |
| `images/08-time-rejected.jpeg` | 65 KB | 1000×700 |
| `images/09-audit-log.jpeg` | 74 KB | 1000×700 |
| `images/10-accounts.jpeg` | 52 KB | 1000×700 |
| `images/11-today-coordinator.jpeg` | 68 KB | 1000×700 |
| `images/12-patients-narrow400.jpeg` | 79 KB | 1248×889 (full capture; app occupies left ~400px — crop before projecting) |

## Browser test results (this run)

| # | Test case | Result | Evidence |
|---|---|---|---|
| T01 | UI login (password + email OTP, admin) | ✅ Pass (1st attempt failed on a script typo — wrong prefilled email; app correctly returned "Invalid credentials." Retry passed) | 01, 02 |
| T02 | Today: queue-first order, MRN masking, all 7 admin nav items | ✅ Pass | 02, 11 |
| T03 | Patients: server search "Chen" → exactly 1 row | ✅ Pass | 03 |
| T04 | Patient detail: consent before phone, Open tasks section | ✅ Pass | 04 |
| T05 | Vitals: add reading 129/79 → row with type label, timestamp, prev comparison; MRN-only success banner | ✅ Pass | 05 |
| T06 | Tasks: create with due date → "Due tomorrow"; Start → in progress; handoff note saved with timestamp; status filter hides/shows correctly ("4 of 10 tasks" when filtered to Cancelled); QA task then cancelled | ✅ Pass | 06 |
| T07 | Time: log 23-min entry → Submitted with Logged hour; two-step Approve → leaves Submitted; log 24-min entry → Reject requires reason (Confirm disabled until reason ≥ 3 chars) → Rejected list shows reason + reviewed timestamp | ✅ Pass | 07, 08 |
| T08 | Audit: filter `time_entry` → 15 records, all time-entry rows, record/hash refs shown; total count accurate | ✅ Pass | 09 |
| T09 | Accounts: create clinician user via UI → success banner; duplicate email → "already exists" error | ✅ Pass | 10 |
| T10 | RBAC nav per role: coordinator (no Governance), billing (no Vitals), auditor (no Time/Accounts) | ✅ Pass | 11 (+ § below) |
| T11 | Logout → back to login screen | ✅ Pass | — |
| T12 | Narrow 400px Patients: no horizontal overflow, search label visible, rail stacks | ✅ Pass (measured `scrollWidth == clientWidth`) | 12 |

Automated suites on the same code (Stage 5 run): `npm test` **15/15**, `npm run e2e` **all checks passed**, lint/typecheck/build/format clean, Impeccable source + rendered scans **0 findings**.

Nav observed per role (T10 detail):

- `org_admin`: Today · Patients · Vitals · Tasks · Time entries · Audit log · Accounts
- `care_coordinator`: Today · Patients · Vitals · Tasks · Time entries
- `billing`: Today · Patients · Tasks · Time entries *(no Vitals)*
- `auditor`: Today · Patients · Vitals · Tasks · Audit log *(no Time entries)*
- `clinician`: same operational set as coordinator (verified in earlier RBAC probe)

---

## 01 — Login (`01-login.jpeg`)
**Screen:** Sign-in, logged-out state. **Role:** public.
**Shows:** Practice slug, email, password, 6-digit code field, "Email me a code" secondary action, Sign in.
**Talking points:** MFA is mandatory — password plus TOTP *or* an emailed 6-digit code; every field has a visible label; the email-code request answers identically for unknown accounts (no account enumeration).
**Data notes:** Prefilled `demo-clinic` / coordinator email are demo defaults.

## 02 — Today dashboard, admin (`02-today-admin.jpeg`)
**Screen:** Today. **Role:** org_admin.
**Shows:** "Needs attention" queue first (open task, due date, status pill), compact Workload summary below, monthly-minutes meters, grouped rail (Workspace / Operations / Governance) with Accounts visible.
**Talking points:** The first screen answers *who needs attention now* — not vanity KPIs. Patient identity is MRN-only in dashboard previews; full identity appears only after clicking through. Minutes are shown against operational CCM/RPM/BHI/PCM targets with the disclaimer that final billing sign-off stays with the practice.
**Data notes:** Four "RBAC probe task (…)" rows are labeled earlier test tasks (left visible deliberately — documented limitation, no test-data marker exists).

## 03 — Patients search (`03-patients-search.jpeg`)
**Screen:** Patients directory, search active. **Role:** org_admin.
**Shows:** Visible "Search patients" label, server-side search for "Chen" returning exactly one row (MRN-1004 · PCM · discharged), "1 shown" count, Add-patient form below.
**Talking points:** Search runs on the server (`?q=`), so patients beyond the first loaded page are findable — the list header count reflects results, not the loaded page size.

## 04 — Patient detail (`04-patient-detail.jpeg`)
**Screen:** Patients, Alvarez selected. **Role:** org_admin.
**Shows:** Directory with selected row highlighted; detail file ordered Program & status → Consent (with date) → Phone → Email → DOB → Timezone; Edit / Archive actions (Archive is org_admin-only).
**Talking points:** The patient file is an *operational* record — coordination status and consent first, contact details after; no clinical chart content. Consent state is a first-class, visible field because outreach billing depends on it.

## 05 — Vitals / readings (`05-vitals.jpeg`)
**Screen:** Vitals for Maria Alvarez. **Role:** org_admin.
**Shows:** Disclaimer line ("operational review prompts… clinicians make all clinical judgments"), add-reading form, labeled rows ("Blood pressure · 129/79 mmHg"), full timestamps with source, previous-value comparison, success banner naming only the MRN.
**Talking points:** Readings are intake data with bounds-checked values and explicit timestamps — the CRM displays and routes them; it never interprets them clinically. Flags say "Review today"/"Check", never a diagnosis.

## 06 — Work queue (`06-tasks.jpeg`)
**Screen:** Tasks. **Role:** org_admin.
**Shows:** Status filter, counts, task rows with priority/status/due labels, a handoff note with timestamp ("Presentation QA handoff note · 12/10/2026, 8:01:14 PM"), per-task Start/Complete/Block/Cancel/Add-note actions.
**Talking points:** Every row answers *what, who (MRN context in Today; full name here for authorized staff), by when, what's next*. Transitions follow the server state machine — illegal moves are impossible from the UI and rejected by the API (409).

## 07 — Time entries, Submitted (`07-time-submitted.jpeg`)
**Screen:** Time entries filtered to Submitted. **Role:** org_admin (reviewer view).
**Shows:** Service date **and** Logged timestamp side by side, program/activity, submitted pill, Approve/Reject actions, running count + total minutes.
**Talking points:** "Service 2026-12-10 · Logged 12/10/2026, 8:01:37 PM" — the *service* date is what was worked; the *logged* time is server-stamped and can't be faked. The banner confirms save only after the API confirms.

## 08 — Time entries, Rejected (`08-time-rejected.jpeg`)
**Screen:** Time entries filtered to Rejected. **Role:** org_admin.
**Shows:** The QA rejection with its required reason ("Needs timestamp detail"), reviewed timestamp, and two earlier demo rejections with their reasons.
**Talking points:** Rejection without a reason is impossible (Confirm stays disabled under 3 characters) — the coordinator always knows what to correct. Approval is two-step and its wording never claims billability; final CPT sign-off remains with the practice.

## 09 — Audit log (`09-audit-log.jpeg`)
**Screen:** Audit log filtered to time_entry records. **Role:** org_admin (auditor sees the same view).
**Shows:** "15 records · newest first · field names only", rows with action, timestamp to the second, outcome pill, actor role, changed **field names**, short record + hash references.
**Talking points:** The trail proves who did what *without storing PHI values* — field names only. The hash reference ties each row to the tenant's SHA-256 chain (verifiable via `/audit-logs/verify`). Note the 8:01–8:02 PM create/review rows from today's QA run.

## 10 — Accounts (`10-accounts.jpeg`)
**Screen:** Accounts (Governance group, org_admin only). **Role:** org_admin.
**Shows:** Create-account form (email, display name, temporary password, role checkboxes with clinician selected in this capture), success banner for `qa.stage5@demo-clinic.test`.
**Talking points:** Only org_admin sees or can use this — server-enforced (`POST /users`, 403 for every other role, verified). Scopes derive from roles server-side; new users sign in with an emailed code until TOTP enrollment exists. No self-registration anywhere.

## 11 — Today, coordinator view (`11-today-coordinator.jpeg`)
**Screen:** Today. **Role:** care_coordinator.
**Shows:** Same masked queue and summary, but the rail has **no Governance group** — no Audit log, no Accounts.
**Talking points:** The UI mirrors API authorization: panels a role can't use simply don't exist for that session (billing additionally loses Vitals; auditor loses Time entries — verified live in T10). Hiding is cosmetic only; the server enforces independently.

## 12 — Patients at 400px (`12-patients-narrow400.jpeg`)
**Screen:** Patients at 400px viewport (app rendered at left; desktop behind is the capture harness). **Role:** org_admin.
**Shows:** Single-column layout, rail collapsed to stacked wrap rows (Workspace/Operations/Governance), visible search label, rows wrapping cleanly, no horizontal scrolling (measured `scrollWidth == clientWidth`).
**Talking points:** Usable on phones/tablets at the bedside-desk scale — actions never clip off-screen. 320px/375px and 200% zoom were not render-tested (no tooling); 400px is the verified floor.

---

## Data notes for presenters
- Demo patients in screenshots are seed records (Alvarez CCM, Okafor RPM, Raman BHI, Chen PCM, Brooks APCM) plus labeled probe/QA records from testing: "RBAC probe task (…)", "Stage5 presentation QA task" (cancelled after capture), 129/79 reading, 23-min approved and 24-min rejected QA time entries, and QA accounts `qa.billing@`, `qa.ui@`, `qa.stage5@demo-clinic.test`.
- `npm run seed` against a fresh in-memory DB restores the clean seeded demo set described in `HOW-TO-START.md`.
- Console "401 Unauthorized" resource errors seen during logout/expiry tests are the expected expired-token → silent-refresh cycle, not faults.
