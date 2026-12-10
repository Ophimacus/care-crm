# Care CRM — Presentation Pack

Everything needed to present the Care CRM UI/UX redesign: the screenshots,
what each one shows, and a ready-to-follow presenter script.

## Contents

| Path | What it is |
|---|---|
| [`images/`](images/) | 12 screenshots (`01-login.jpeg` … `12-patients-narrow400.jpeg`), 1000×700 (12 is 1248×889 — crop to the left ~400px or present as-is) |
| [`CONTEXT.md`](CONTEXT.md) | Per-screenshot context: what it shows, talking points, data notes, plus the full browser test-case results (T01–T12) and file-integrity audit |
| [`SCRIPT.md`](SCRIPT.md) | Presenter script: slide order, word-for-word talk track, optional live-demo path, Q&A answers, and do/don't notes |

All screenshots are demo-environment captures (seeded demo tenant plus
clearly-labeled QA records). No real patient data, credentials, or tokens
appear in any image. Counts inside the screenshots are as-of capture time.

## Suggested slide order (10 minutes)

1. **The problem → the answer on one screen** — `02-today-admin.jpeg`
2. **Who sees what (RBAC)** — `11-today-coordinator.jpeg`, then `10-accounts.jpeg`
3. **Patients: find, open, act** — `03-patients-search.jpeg`, `04-patient-detail.jpeg`
4. **Readings without clinical overreach** — `05-vitals.jpeg`
5. **Work queue** — `06-tasks.jpeg`
6. **Time & billing review (human sign-off)** — `07-time-submitted.jpeg`, `08-time-rejected.jpeg`
7. **Trust: the audit trail** — `09-audit-log.jpeg`
8. **Any device, any width** — `12-patients-narrow400.jpeg`
9. **Login security** — `01-login.jpeg` (use as opener or appendix)

Full narration for each slide is in [`SCRIPT.md`](SCRIPT.md).
