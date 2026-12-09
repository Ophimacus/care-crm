import { Router } from 'express';
import { IdParamSchema, type IdParam } from '../contracts/common.js';
import {
  CreateTaskSchema,
  ListTasksQuerySchema,
  UpdateTaskSchema,
  type CreateTaskInput,
  type ListTasksQuery,
  type UpdateTaskInput,
} from '../contracts/task.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole, requireScope } from '../middleware/rbac.js';
import {
  validate,
  validatedBody,
  validatedParams,
  validatedQuery,
} from '../middleware/validate.js';
import { recordAudit } from '../services/auditService.js';
import { createTask, getTask, listTasks, updateTask } from '../services/taskService.js';

export const tasksRouter = Router();

tasksRouter.use(authenticate());

tasksRouter.get(
  '/',
  requireScope('user/Task.rs'),
  validate({ query: ListTasksQuerySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const query = validatedQuery<ListTasksQuery>(req);
    const result = await listTasks(auth.tenantId, query);
    res.json(result);
  },
);

tasksRouter.post(
  '/',
  requireRole('org_admin', 'care_coordinator', 'clinician', 'billing'),
  requireScope('user/Task.write'),
  validate({ body: CreateTaskSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const input = validatedBody<CreateTaskInput>(req);
    const task = await createTask(auth.tenantId, input, auth.userId);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'create',
      resourceType: 'task',
      resourceId: task.id,
      changedFields: Object.keys(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(201).json({ data: task });
  },
);

tasksRouter.get(
  '/:id',
  requireScope('user/Task.rs'),
  validate({ params: IdParamSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    const task = await getTask(auth.tenantId, id);
    res.json({ data: task });
  },
);

tasksRouter.patch(
  '/:id',
  requireRole('org_admin', 'care_coordinator', 'clinician', 'billing'),
  requireScope('user/Task.write'),
  validate({ params: IdParamSchema, body: UpdateTaskSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    const input = validatedBody<UpdateTaskInput>(req);
    const task = await updateTask(auth.tenantId, id, input, auth.userId);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'update',
      resourceType: 'task',
      resourceId: task.id,
      changedFields: Object.keys(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.json({ data: task });
  },
);
