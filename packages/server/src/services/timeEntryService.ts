import { Types } from 'mongoose';
import { paginationMeta, toSkip } from '../contracts/common.js';
import type {
  CreateTimeEntryInput,
  ListTimeEntriesQuery,
  ReviewTimeEntryInput,
} from '../contracts/timeEntry.js';
import { conflict, notFound } from '../lib/errors.js';
import { TimeEntry, type TimeEntryDoc } from '../models/timeEntry.js';
import { assertPatientInTenant } from './patientService.js';

export interface TimeEntryDto {
  id: string;
  patientId: string;
  userId: string;
  program: string;
  serviceDate: string;
  billingMonth: string;
  minutes: number;
  activity: string;
  note?: string;
  status: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewReason?: string;
  createdAt: string;
}

const toDto = (doc: TimeEntryDoc): TimeEntryDto => ({
  id: String(doc._id),
  patientId: String(doc.patientId),
  userId: String(doc.userId),
  program: doc.program,
  serviceDate: new Date(doc.serviceDate).toISOString().slice(0, 10),
  billingMonth: doc.billingMonth,
  minutes: doc.minutes,
  activity: doc.activity,
  note: doc.note ?? undefined,
  status: doc.status,
  reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : undefined,
  reviewedAt: doc.reviewedAt ? new Date(doc.reviewedAt).toISOString() : undefined,
  reviewReason: doc.reviewReason ?? undefined,
  createdAt: new Date(doc.createdAt).toISOString(),
});

const tenantFilter = (tenantId: string) => ({ tenantId: new Types.ObjectId(tenantId) });

export async function createTimeEntry(
  tenantId: string,
  input: CreateTimeEntryInput,
  actorId: string,
): Promise<TimeEntryDto> {
  await assertPatientInTenant(tenantId, input.patientId);

  const doc = await TimeEntry.create({
    ...tenantFilter(tenantId),
    patientId: new Types.ObjectId(input.patientId),
    userId: new Types.ObjectId(actorId),
    program: input.program,
    serviceDate: new Date(`${input.serviceDate}T00:00:00.000Z`),
    billingMonth: input.serviceDate.slice(0, 7),
    minutes: input.minutes,
    activity: input.activity,
    note: input.note,
    status: 'submitted',
  });

  return toDto(doc.toObject() as unknown as TimeEntryDoc);
}

export async function listTimeEntries(tenantId: string, query: ListTimeEntriesQuery) {
  const filter: Record<string, unknown> = { ...tenantFilter(tenantId) };
  if (query.status) filter.status = query.status;
  if (query.patientId) filter.patientId = new Types.ObjectId(query.patientId);
  if (query.userId) filter.userId = new Types.ObjectId(query.userId);
  if (query.month) filter.billingMonth = query.month;

  const [docs, total] = await Promise.all([
    TimeEntry.find(filter)
      .sort({ serviceDate: -1 })
      .skip(toSkip(query.page, query.limit))
      .limit(query.limit)
      .lean<TimeEntryDoc[]>(),
    TimeEntry.countDocuments(filter),
  ]);

  return { data: docs.map(toDto), meta: paginationMeta(query.page, query.limit, total) };
}

/**
 * Billing review. Only a submitted entry can be decided, and a rejection must
 * carry a reason so the coordinator can correct it.
 */
export async function reviewTimeEntry(
  tenantId: string,
  entryId: string,
  input: ReviewTimeEntryInput,
  actorId: string,
): Promise<TimeEntryDto> {
  const nextStatus = input.decision === 'approve' ? 'approved' : 'rejected';

  const doc = await TimeEntry.findOneAndUpdate(
    { _id: entryId, ...tenantFilter(tenantId), status: 'submitted' },
    {
      $set: {
        status: nextStatus,
        reviewedBy: new Types.ObjectId(actorId),
        reviewedAt: new Date(),
        reviewReason: input.reason,
      },
    },
    { new: true, runValidators: true },
  ).lean<TimeEntryDoc>();

  if (!doc) {
    const exists = await TimeEntry.exists({ _id: entryId, ...tenantFilter(tenantId) });
    if (!exists) throw notFound('Time entry');
    throw conflict('Only a submitted time entry can be reviewed.');
  }

  return toDto(doc);
}
