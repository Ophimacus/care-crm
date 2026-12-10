# Care CRM — Presenter Script

Word-for-word talk track for the 12 screenshots in [`images/`](images/).
Per-image detail lives in [`CONTEXT.md`](CONTEXT.md). Bracketed text is direction, not speech.

## Opening (30 seconds)

> "This is Care CRM — a multi-tenant care-coordination workspace for CCM, RPM, BHI, PCM and APCM programs. One boundary to know up front: **the CRM coordinates operations; clinicians keep every clinical judgment and the final billing sign-off.** Everything you'll see respects that line."

## Slide 1 — Today answers "who needs me first" (`02-today-admin.jpeg`)

> "No vanity KPI wall. The first screen is a prioritized work queue — what's open, what's due, what's blocked — with patient identity reduced to an MRN reference until you deliberately open the record. Below it, a quiet workload summary and monthly minutes progress per patient."

## Slide 2 — Every role sees a different, smaller app (`11-today-coordinator.jpeg` → `10-accounts.jpeg`)

> "Same product, five roles. The coordinator's rail has no Governance group at all. Billing never sees vitals. Auditors never see time entries. And only org_admin can create accounts — server-enforced, 403 for everyone else, with scopes derived from roles so nobody can smuggle extra permissions in."

**Live beat (optional, 1 min):** sign out, sign in as `billing@demo-clinic.test` (password in local `logins.txt`) — point at the missing Vitals tab. Sign back in as admin.

## Slide 3 — Patients: find → open → act (`03` → `04`)

> "Search runs on the server, so it finds patients beyond the first page. Open a record and the hierarchy is operational: program and status, then **consent** — because outreach billing depends on it — then contact details, then the patient's open tasks in context. Archive is org-admin only and asks for confirmation."

## Slide 4 — Readings without clinical overreach (`05-vitals.jpeg`)

> "Device and manual readings land here with units, timestamps, source, and the previous value for comparison. Flags say *Review today* or *Check* — operational prompts for staff. The line under the header says it plainly: clinicians make all clinical judgments. The system will never label a reading normal, safe, or diagnosed."

## Slide 5 — The work queue (`06-tasks.jpeg`)

> "Tasks carry priority, due dates with overdue highlighting, and handoff notes with timestamps. Status moves follow the server's state machine — Start, Block, Resume, Complete, Cancel. Coordinators can create work with a due date; the queue can be filtered by status."

## Slide 6 — Time capture and human billing review (`07` → `08`)

> "Staff log minutes against a program and activity; every entry shows the *service* date separate from the server-stamped *logged* time. Billing approves in two steps — approve itself never claims billability; final CPT sign-off stays with the practice. Rejection is impossible without a reason, and that reason is right there for the coordinator to correct."

## Slide 7 — The audit trail (`09-audit-log.jpeg`)

> "Every mutation — and every individual patient-record read — writes an append-only, hash-chained audit row. We store field *names*, never values, so the audit store itself holds no PHI. Each row shows a short record and hash reference, and the chain verifies end-to-end via the API. These top rows are from today's own test run — create and review, timestamped to the second."

## Slide 8 — Any device (`12-patients-narrow400.jpeg`)

> "At phone width the navigation stacks, nothing scrolls sideways, and every action stays reachable. [Left part of this capture is the 400px app; crop before projecting.]"

## Closing (30 seconds)

> "To recap: one quiet workspace, role-scoped to five jobs, clinical judgment and billing authority deliberately left with humans, and an audit trail that proves it. Happy to take questions — and if you'd like, I can run any of these flows live."

## Live demo path (if asked — ~3 minutes)

1. Start the stack per [`../HOW-TO-START.md`](../HOW-TO-START.md) (db → mail → seed → server → web).
2. Sign in as admin via "Email me a code" (code appears in the Maildev inbox at `:1080`).
3. Today → open any task's patient → Vitals: add a reading (e.g. 129/79) → see the row with previous-value comparison.
4. Tasks → create a task with tomorrow's due date → Start it → add a handoff note.
5. Time entries → log 15 minutes → as billing (second browser profile), two-step Approve.
6. Audit log → filter `time_entry` → point at the create/review rows you just made (newest first).

Fallback if the live stack fails: walk the screenshots in order — nothing in this script depends on unrecorded state.

## Anticipated questions

- **"Is it HIPAA compliant?"** — "The code enforces the technical safeguards: MFA, least-privilege RBAC, tenant isolation, hash-chained audit, BAA gating. Compliance itself is an organizational program — risk analysis, policies, training, encrypted infrastructure, TLS termination — which sits outside any codebase. Our shipped example still needs TLS termination and read-access audit coverage on list views; those are documented gaps with owners, not surprises."
- **"Who can create accounts?"** — "Only org_admin, enforced server-side. No self-registration exists."
- **"Does it decide billability?"** — "Never. Minutes are captured and reviewed; approval records a human's review decision, and the UI says final sign-off stays with the practice."
- **"What about real patient data in these screenshots?"** — "All demo seed data in a local tenant. No PHI, no tokens, no real credentials appear in any capture."

## Do / Don't

- **Do** hard-refresh (Ctrl+Shift+R) if a live demo ever shows a stale screen — dev-server HMR can cache modules during editing.
- **Do** mention the labeled "RBAC probe" / "Stage5 QA" rows if asked — they're test records, openly labeled for now.
- **Don't** present the dev HMR artifact, local Maildev inbox, or `logins.txt` on screen.
- **Don't** claim the Gmail relay is production-ready — mail currently captures locally; a production SMTP relay must be BAA-covered.
