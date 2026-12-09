import { Router } from 'express';
import { isDatabaseReady } from '../db/connect.js';

export const healthRouter = Router();

/** Liveness: the process is up. */
healthRouter.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
});

/** Readiness: the process can serve traffic (database reachable). */
healthRouter.get('/readyz', (_req, res) => {
  const ready = isDatabaseReady();
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready', database: ready });
});
