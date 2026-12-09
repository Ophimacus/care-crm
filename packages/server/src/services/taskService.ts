import { Types } from 'mongoose';
import { paginationMeta, toSkip } from '../contracts/common.js';
import {
  TASK_TRANSITIONS,
  type CreateTaskInput,
  type ListTasksQuery,
  type TaskStatus,
  type UpdateTaskInput,
} from '../contracts/task.js';
import { conflict, notFound } from '../lib/errors.js';
import { Task, type TaskDoc } from '../models/task.js';
import { assertPatientInTenant } from './patientService.js';

export interface TaskNoteDto {
  body: string;
  authorId: string;
  at: string;
}

export interface TaskDto {
  id: string;
  patientId: string;
  type: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  assigneeId?: string;
  dueAt?: string;
  createdBy: string;
  closedAt?: string;
  notes: TaskNoteDto[];
  createdAt: string;
  updatedAt: string;
}

const toDto = (doc: TaskDoc): TaskDto => ({
  id: String(doc._id),
  patientId: String(doc.patientId),
  type: doc.type,
  title: doc.title,
  description: doc.description ?? undefined,
  status: doc.status,
  priority: doc.priority,
  assigneeId: doc.assigneeId ? String(doc.assigneeId) : undefined,
  dueAt: doc.dueAt ? new Date(doc.dueAt).toISOString() : undefined,
  createdBy: String(doc.createdBy),
  closedAt: doc.closedAt ? new Date(doc.closedAt).toISOString() : undefined,
  notes: (doc.notes ?? []).map((note) => ({
    body: note.body,
    authorId: String(note.authorId),
    at: note.at ? new Date(note.at).toISOString() : new Date(0).toISOString(),
  })),
  createdAt: new Date(doc.createdAt).toISOString(),
  updatedAt: new Date(doc.updatedAt).toISOString(),
});

const tenantFilter = (tenantId: string) => ({ tenantId: new Types.ObjectId(tenantId) });

export async function createTask(
  tenantId: string,
  input: CreateTaskInput,
  actorId: string,
): Promise<TaskDto> {
  await assertPatientInTenant(tenantId, input.patientId);

  const doc = await Task.create({
    ...tenantFilter(tenantId),
    patientId: new Types.ObjectId(input.patientId),
    type: input.type,
    title: input.title,
    description: input.description,
    priority: input.priority,
    assigneeId: input.assigneeId ? new Types.ObjectId(input.assigneeId) : undefined,
    dueAt: input.dueAt ? new Date(input.dueAt) : undefined,
    createdBy: new Types.ObjectId(actorId),
  });

  return toDto(doc.toObject() as unknown as TaskDoc);
}

export async function listTasks(tenantId: string, query: ListTasksQuery) {
  const filter: Record<string, unknown> = { ...tenantFilter(tenantId) };
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;
  if (query.assigneeId) filter.assigneeId = new Types.ObjectId(query.assigneeId);
  if (query.patientId) filter.patientId = new Types.ObjectId(query.patientId);

  const [docs, total] = await Promise.all([
    Task.find(filter)
      .sort({ dueAt: 1, createdAt: -1 })
      .skip(toSkip(query.page, query.limit))
      .limit(query.limit)
      .lean<TaskDoc[]>(),
    Task.countDocuments(filter),
  ]);

  return { data: docs.map(toDto), meta: paginationMeta(query.page, query.limit, total) };
}

export async function getTask(tenantId: string, taskId: string): Promise<TaskDto> {
  const doc = await Task.findOne({ _id: taskId, ...tenantFilter(tenantId) }).lean<TaskDoc>();
  if (!doc) throw notFound('Task');
  return toDto(doc);
}

export async function updateTask(
  tenantId: string,
  taskId: string,
  input: UpdateTaskInput,
  actorId: string,
): Promise<TaskDto> {
  const current = await Task.findOne({ _id: taskId, ...tenantFilter(tenantId) }).lean<TaskDoc>();
  if (!current) throw notFound('Task');

  const set: Record<string, unknown> = {};
  const push: Record<string, unknown> = {};

  if (input.status && input.status !== current.status) {
    const allowed = TASK_TRANSITIONS[current.status as TaskStatus] ?? [];
    if (!allowed.includes(input.status)) {
      throw conflict(
        `Cannot move a task from "${current.status}" to "${input.status}".`,
        { allowedNext: allowed },
      );
    }
    set.status = input.status;
    if (input.status === 'done' || input.status === 'cancelled') set.closedAt = new Date();
  }

  if (input.priority !== undefined) set.priority = input.priority;
  if (input.assigneeId !== undefined) {
    set.assigneeId = input.assigneeId ? new Types.ObjectId(input.assigneeId) : null;
  }
  if (input.dueAt !== undefined) set.dueAt = input.dueAt ? new Date(input.dueAt) : null;
  if (input.note !== undefined) {
    push.notes = { body: input.note, authorId: new Types.ObjectId(actorId), at: new Date() };
  }

  if (Object.keys(set).length === 0 && Object.keys(push).length === 0) {
    throw conflict('No changes were provided.');
  }

  const update: Record<string, unknown> = {};
  if (Object.keys(set).length > 0) update.$set = set;
  if (Object.keys(push).length > 0) update.$push = push;

  const doc = await Task.findOneAndUpdate(
    { _id: taskId, ...tenantFilter(tenantId) },
    update,
    { new: true, runValidators: true },
  ).lean<TaskDoc>();

  if (!doc) throw notFound('Task');
  return toDto(doc);
}
