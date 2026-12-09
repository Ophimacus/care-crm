# UI guide: Impeccable in Care CRM

This guide shows how we use [Impeccable](https://github.com/pbakaus/impeccable) to keep the care
workspace clear and calm. It also lists the design rules the web app follows.
Read this before you change a screen.

Impeccable is a set of commands and checks for coding agents. It does three things:

- It gives you words for a change: `quieter`, `distill`, `typeset`, `polish`.
- It reviews a screen: `critique` scores usability, `audit` lists technical problems by severity.
- It scans code for common AI design marks: 62 fixed rules, no model and no API key.

## 1. Install it once

```bash
npx impeccable install
```

The installer finds your coding tools and asks for a project or a global install. Say yes to the
design hook if your tool offers one. The hook scans each UI file the agent edits.
Reload the tool after the install.

Then, inside the agent:

```
/impeccable init
```

`init` reads the code and asks only what it cannot infer. It writes `PRODUCT.md`.
Next, capture the current look:

```
/impeccable document
```

That writes `DESIGN.md`. Keep both files in the repo. Every later command reads them.

Our `DESIGN.md` should say: clinical back-office tool, dense data, one blue accent, light theme
only, no marketing tone, no patient data in plain text lists.

## 2. Commands we use on this repo

Name one command and one target. A narrow target gives a better result than the whole page.

| Goal | Command | Target in this repo |
| --- | --- | --- |
| Find what to fix first | `/impeccable critique the time entry panel` | `packages/web/src/components/TimeEntryPanel.tsx` |
| Check a11y, states, overflow | `/impeccable audit the audit log panel` | `AuditLogPanel.tsx` |
| Make it calmer | `/impeccable quieter the top bar` | `App.tsx`, `styles.css` |
| Cut what is not needed | `/impeccable distill the readings panel` | `VitalsPanel.tsx` |
| Fix type sizes and weight | `/impeccable typeset the patient list` | `PatientPanel.tsx` |
| Fix spacing rhythm | `/impeccable layout the workspace grid` | `.grid` in `styles.css` |
| Rewrite unclear copy | `/impeccable clarify the empty states` | all panels |
| Cover edge cases | `/impeccable harden the login form` | `LoginPanel.tsx` |
| Final pass before a PR | `/impeccable polish the workspace` | whole `packages/web/src` |
| Small screens | `/impeccable adapt the workspace` | `styles.css` |

Rules for prompts:

1. Name one screen or one component.
2. Say what the user does there, not what you want it to look like.
3. Ask for one move at a time. "Polish everything" gives weak results.

Do not ask Impeccable to change API calls, contracts or auth. It works on presentation only.

## 3. Run the detector

The detector needs no agent and no account:

```bash
npm run ui:detect
```

That runs `impeccable detect packages/web/src`. Add a target to scan something else:

```bash
npx impeccable detect packages/web/src/components/TimeEntryPanel.tsx
npx impeccable detect http://127.0.0.1:5173            # the rendered login page
npx impeccable detect --json packages/web/src          # machine output
npx impeccable detect --list-rules                     # every rule and what it means
```

Two scan modes, two results:

- **Source files** (`.tsx`, `.css`): only the pattern rules run. A clean result here is a low bar.
- **A running page** (`http://127.0.0.1:5173`): the browser rules also run, such as low contrast
  and tiny text. Start `dev:web` first, then scan.

Exit codes: `0` means no findings, `2` means findings, `1` means a target could not be scanned.

To allow one rule once, add a comment in the file:
`{/* data-impeccable-ignore="overused-font" */}`. Do not waive a rule to get a green scan;
fix the design.

To add it to CI, upload the SARIF log:

```yaml
- run: npx impeccable detect --sarif packages/web/src > impeccable.sarif || test $? -eq 2
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: impeccable.sarif
    category: impeccable
```

## 4. The design system

All tokens live at the top of `packages/web/src/styles.css`. Use them. Do not write new hex
colors in a component.

| Group | Tokens | Use |
| --- | --- | --- |
| Surface | `--bg`, `--surface`, `--surface-2` | page, panel, hover |
| Ink | `--ink`, `--ink-2`, `--muted` | body, labels, meta |
| Line | `--line`, `--line-strong` | dividers, field edges |
| Accent | `--accent`, `--accent-dark`, `--accent-soft` | primary button, selected row |
| Status | `--ok*`, `--warn*`, `--danger*`, `--info*` | pills, banners |
| Type | `--text-xs` to `--text-xl` | 13, 14, 15, 18, 22 px |
| Space | `--s-1` to `--s-5` | 4, 8, 12, 18, 28 px |

Type scale: panel title 18px, body 14px, meta 13px. Keep one step of at least 1.25× between a
heading and its body text.

Spacing rhythm: 8px inside a row, 12px between rows in a group, 18px between groups. Do not use
the same gap everywhere.

### Components

- **Panel** (`section.card`): white, 1px line, 10px radius, 18px padding. One panel holds one job.
- **List** (`ul.list`): flat rows with dividers. No cards inside cards.
- **Row** (`button.row`): the patient picker. The selected row gets `aria-pressed` and
  `class="row selected"`.
- **Button**: `button` is primary (filled blue), `button.ghost` is secondary, `button.danger` is a
  destructive choice such as Reject, `button.small` sits inside a banner.
- **Pill** (`StatusPill`): text only, tone from the value. The mapping is in `StatusPill.tsx`.
  Add a new state there, not in a panel.
- **Empty state** (`p.empty` or `li.empty`): a bold line that names the state, then one sentence
  that says what to do next.
- **Banner** (`.banner.error`): `role="alert"`, one message, a Dismiss button.

### Rules that keep the screen calm

1. One accent color. Blue means "do this". Red means "this cannot be undone".
2. No nested cards, no side accent bars, no glow shadows, no gradient text.
3. Every icon-free control has a label. A placeholder is not a label: add `aria-label`.
4. Every async list has three states: loading, empty, filled. `aria-busy` marks the loading one.
5. Numbers that line up (minutes, counts, times) use `font-variant-numeric: tabular-nums`.
6. Motion is a 150ms fade of border and background only. Respect `prefers-reduced-motion`.
7. No decorative animation. No pulsing dots. No fake live indicators.
8. Copy is plain and short. Say what the record is and what the next step is.
9. The UI never shows a scope the token lacks. The panel is hidden, not disabled.
10. A rejection reason is a required input. The Confirm button stays disabled under 3 characters.

## 5. Checklist before a UI change ships

Run these in order:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build --workspace packages/web
npm run ui:detect
```

Then open the page and look at it:

- Sign in as `billing@demo-clinic.test` and as `auditor@demo-clinic.test`. Each must see only its
  own panels.
- Check the empty state: filter to a status with no rows.
- Check the error banner: stop the API, then press Refresh.
- Tab through the screen. Focus must be visible on every control.
- Narrow the window to 400px. No horizontal scroll, no clipped buttons.

## 6. Baseline

On the first pass (December 2026) the detector found **0 findings** on
`packages/web/src` and on the rendered login page. The rules that the source scan cannot see
(contrast, tiny text) are covered by the token values above: `--muted` is 5.5:1 on white and
`--accent` is 5.8:1.

The detector does not judge the flow. Use `critique` when a screen feels slow or confusing, not
just when the scan is green.
