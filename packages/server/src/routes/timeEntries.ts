import { Router } from 'express';
import { IdParamSchema, type IdParam } from '../contracts/common.js';
import {
  CreateTimeEntrySchema,
  ListTimeEntriesQuerySchema,
  ReviewTimeEntrySchema,
  type CreateTimeEntryInput,
  type ListTimeEntriesQuery,
  type ReviewTimeEntryInput,
} from '../contracts/timeEntry.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole, requireScope } from '../middleware/rbac.js';
import {
  validate,
  validatedBody,
  validatedParams,
  validatedQuery,
} from '../middleware/validate.js';
import { recordAudit } from '../services/auditService.js';
import { createTimeEntry, listTimeEntries, reviewTimeEntry } from '../services/timeEntryService.js';

export const timeEntriesRouter = Router();

timeEntriesRouter.use(authenticate());

timeEntriesRouter.get(
  '/',
  requireScope('user/TimeEntry.rs'),
  validate({ query: ListTimeEntriesQuerySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const query = validatedQuery<ListTimeEntriesQuery>(req);
    const result = await listTimeEntries(auth.tenantId, query);
    res.json(result);
  },
);

timeEntriesRouter.post(
  '/',
  requireRole('org_admin', 'care_coordinator', 'clinician'),
  requireScope('user/TimeEntry.write'),
  validate({ body: CreateTimeEntrySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const input = validatedBody<CreateTimeEntryInput>(req);
    const entry = await createTimeEntry(auth.tenantId, input, auth.userId);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'create',
      resourceType: 'time_entry',
      resourceId: entry.id,
      changedFields: Object.keys(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(201).json({ data: entry });
  },
);

/**
 * Billing sign-off stays with the billing role. The CRM records the decision;
 * it does not decide what is billable.
 */
timeEntriesRouter.post(
  '/:id/review',
  requireRole('org_admin', 'billing'),
  requireScope('user/TimeEntry.write'),
  validate({ params: IdParamSchema, body: ReviewTimeEntrySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    const input = validatedBody<ReviewTimeEntryInput>(req);
    const entry = await reviewTimeEntry(auth.tenantId, id, input, auth.userId);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'review',
      resourceType: 'time_entry',
      resourceId: entry.id,
      changedFields: ['status', 'reviewReason'],
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.json({ data: entry });
  },
);
