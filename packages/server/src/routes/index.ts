import { Router } from 'express';
import { apiLimiter, rateLimitMiddleware } from '../lib/rateLimit.js';
import { auditLogsRouter } from './auditLogs.js';
import { authRouter } from './auth.js';
import { integrationsRouter } from './integrations.js';
import { oauthRouter } from './oauth.js';
import { patientsRouter } from './patients.js';
import { tasksRouter } from './tasks.js';
import { timeEntriesRouter } from './timeEntries.js';
import { usersRouter } from './users.js';

export const apiRouter = Router();

apiRouter.use(rateLimitMiddleware(apiLimiter, (req) => req.ip ?? 'unknown'));

apiRouter.use('/auth', authRouter);
apiRouter.use('/oauth', oauthRouter);
apiRouter.use('/patients', patientsRouter);
apiRouter.use('/tasks', tasksRouter);
apiRouter.use('/time-entries', timeEntriesRouter);
apiRouter.use('/audit-logs', auditLogsRouter);
apiRouter.use('/integrations', integrationsRouter);
apiRouter.use('/users', usersRouter);
