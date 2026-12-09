import { Router } from 'express';
import { auditLogsRouter } from './auditLogs.js';
import { authRouter } from './auth.js';
import { integrationsRouter } from './integrations.js';
import { patientsRouter } from './patients.js';
import { tasksRouter } from './tasks.js';
import { timeEntriesRouter } from './timeEntries.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/patients', patientsRouter);
apiRouter.use('/tasks', tasksRouter);
apiRouter.use('/time-entries', timeEntriesRouter);
apiRouter.use('/audit-logs', auditLogsRouter);
apiRouter.use('/integrations', integrationsRouter);
