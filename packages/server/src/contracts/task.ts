import { z } from 'zod';
import { ObjectIdSchema } from './common.js';

export const TaskTypeSchema = z.enum([
  'outreach',
  'care_plan_review',
  'billing_exception',
  'time_reconciliation',
]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const TaskStatusSchema = z.enum(['open', 'in_progress', 'blocked', 'done', 'cancelled']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);

/** Allowed status transitions. Anything else is a 409, not a silent overwrite. */
export const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  open: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['blocked', 'done', 'cancelled'],
  blocked: ['in_progress', 'cancelled'],
  done: [],
  cancelled: [],
};

export const CreateTaskSchema = z
  .object({
    patientId: ObjectIdSchema,
    type: TaskTypeSchema,
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(4000).optional(),
    priority: TaskPrioritySchema.default('normal'),
    assigneeId: ObjectIdSchema.optional(),
    dueAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const UpdateTaskSchema = z
  .object({
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    assigneeId: ObjectIdSchema.nullable().optional(),
    dueAt: z.string().datetime({ offset: true }).nullable().optional(),
    /** Append-only handoff note. Never overwrites an earlier note. */
    note: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export const ListTasksQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: TaskStatusSchema.optional(),
    type: TaskTypeSchema.optional(),
    assigneeId: ObjectIdSchema.optional(),
    patientId: ObjectIdSchema.optional(),
  })
  .strict();
export type ListTasksQuery = z.infer<typeof ListTasksQuerySchema>;
