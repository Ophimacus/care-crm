# How to start Care CRM properly

Local development setup. For architecture, API details, and production
deployment, see `README.md`. For demo credentials, see the local
gitignored `logins.txt` (created on this machine; not in git).

## Prerequisites

- Node.js >= 20.11 (Node 22 recommended; CI uses 22)
- npm (comes with Node)
- No MongoDB install needed — `dev:db` runs an in-memory MongoDB

## One-time setup

```bash
npm install
cp .env.example packages/server/.env   # Windows: copy .env.example packages/server/.env
```

Fill in `packages/server/.env`:

- `JWT_SECRET` — at least 32 random characters
- `WEBHOOK_SECRET` — at least 16 random characters
- Leave `MONGODB_URI=mongodb://127.0.0.1:27017/care_crm` for local dev
- RS256 keys (`JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY`) are optional locally —
  an ephemeral keypair is generated when absent. Required in production.

## Start the stack (4 terminals, in this order)

```bash
# Terminal 1 — in-memory MongoDB on 127.0.0.1:27017
npm run dev:db

# Terminal 2 — local mail capture (SMTP 1025, inbox http://127.0.0.1:1080)
npm run dev:mail

# Terminal 3 — seed demo data, then start the API on http://127.0.0.1:4000
npm run seed
npm run dev:server

# Terminal 4 — web app on http://127.0.0.1:5173 (proxies /api to :4000)
npm run dev:web
```

> This machine's shell once exported `PORT=0`, which breaks the seed.
> If seeding fails with a PORT error, set it explicitly first:
> PowerShell: `$env:PORT=4000` · bash: `PORT=4000 npm run dev:server`

## Sign in

Open **http://127.0.0.1:5173/**. Demo users and the shared password are
in `logins.txt`. Second factor, either:

- **Authenticator app** — add TOTP secret from `logins.txt`, enter the
  current 6-digit code (single-use, rotates every 30s), or
- **Email code** — click **Email me a code**, read it at
  http://127.0.0.1:1080/ (Maildev). Codes last 10 minutes, 5 tries max.

Email currently goes to local Maildev only. A Gmail app password exists
in `packages/server/.env` but Gmail SMTP is **not** wired up yet
(`SMTP_HOST` still points at `127.0.0.1:1025`) — see README before using
any real relay (must be BAA-covered for anything beyond demo users).

## Verify it is up

```bash
curl http://127.0.0.1:4000/healthz    # {"status":"ok",...}
curl http://127.0.0.1:4000/readyz     # {"status":"ready","database":true}
```

## Quality checks

```bash
npm run lint           # ESLint, both packages
npm run format:check   # Prettier
npm run typecheck      # tsc, server + web
npm run build          # server tsc + web Vite build
npm test               # 13 unit tests (contracts, adapters, security)
npm run ui:detect      # Impeccable source scan (0 findings expected)
npm run e2e            # full API suite on in-memory Mongo (exit 0 = pass)
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Patients/tasks disappeared | In-memory DB was stopped or restarted — re-run `npm run seed` |
| Login fails / seed says PORT error | Shell has `PORT=0` exported — set `PORT=4000` (see above) |
| "Email me a code" but no mail in Gmail | Expected: mail goes to Maildev inbox (:1080), not Gmail |
| Session ends mid-demo | Access token is 15 min; app auto-refreshes. If signed out, sign in again |
| Port already in use (4000/5173/27017) | Stop the older process (`Get-NetTCPConnection -LocalPort 4000`) or pick a free port via `PORT` |
| Seed refuses to run | Seed refuses `NODE_ENV=production` by design |

## Stop everything

Ctrl+C in each terminal (db, mail, server, web). The in-memory database
is discarded on exit — that is normal for local dev.

## Production (summary — details in README)

Docker-based: `Dockerfile` + `docker-compose.yml` (Mongo replica set +
app + nginx). Required env: RS256 `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY`,
`JWT_SECRET`, `WEBHOOK_SECRET`. Run `npm run migrate:indexes` before
rollout. Seed never runs in production.
