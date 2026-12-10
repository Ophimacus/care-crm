import { createHash } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { AuditLog, type AuditLogDoc } from '../models/auditLog.js';

export type AuditAction =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'login'
  | 'login_failed'
  | 'token_refresh'
  | 'logout'
  | 'otp_request'
  | 'ingest'
  | 'review';

export type AuditResource =
  'patient' | 'observation' | 'task' | 'time_entry' | 'user' | 'tenant' | 'session' | 'webhook';

export interface AuditInput {
  tenantId: string;
  actorId?: string;
  actorRoles?: string[];
  action: AuditAction;
  resourceType: AuditResource;
  resourceId?: string;
  /** Field names only. Values are never written to the audit store. */
  changedFields?: string[];
  outcome?: 'success' | 'failure';
  ip?: string;
  requestId?: string;
}

export function computeAuditHash(payload: {
  prevHash: string;
  tenantId: string;
  actorId?: string;
  actorRoles: string[];
  action: string;
  resourceType: string;
  resourceId?: string;
  changedFields: string[];
  outcome: string;
  requestId?: string;
}): string {
  const canonical = JSON.stringify({
    prevHash: payload.prevHash,
    tenantId: payload.tenantId,
    actorId: payload.actorId ?? null,
    actorRoles: [...payload.actorRoles].sort(),
    action: payload.action,
    resourceType: payload.resourceType,
    resourceId: payload.resourceId ?? null,
    changedFields: [...payload.changedFields].sort(),
    outcome: payload.outcome,
    requestId: payload.requestId ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

async function shipToExternalSink(record: Record<string, unknown>): Promise<void> {
  if (!env.AUDIT_SINK_URL && !env.AUDIT_SINK_FILE) return;

  const line = `${JSON.stringify(record)}\n`;
  try {
    if (env.AUDIT_SINK_FILE) {
      await mkdir(path.dirname(env.AUDIT_SINK_FILE), { recursive: true });
      await appendFile(env.AUDIT_SINK_FILE, line, 'utf8');
    }

    if (env.AUDIT_SINK_URL) {
      const response = await fetch(env.AUDIT_SINK_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(env.AUDIT_SINK_TOKEN ? { authorization: `Bearer ${env.AUDIT_SINK_TOKEN}` } : {}),
        },
        body: JSON.stringify(record),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        throw new Error(`Audit sink responded with status ${response.status}`);
      }
    }
  } catch (error) {
    logger.error({ err: error, tenantId: record.tenantId }, 'external audit sink delivery failed');
    if (env.AUDIT_SINK_REQUIRED) throw error;
  }
}

/**
 * HIPAA §164.312(b): access to ePHI must be recorded. This call is awaited and
 * allowed to fail the request: an unlogged write is worse than a failed write.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  const tenantObjectId = new Types.ObjectId(input.tenantId);
  const previous = await AuditLog.findOne({ tenantId: tenantObjectId })
    .sort({ _id: -1 })
    .select('entryHash')
    .lean<{ entryHash?: string }>();

  const prevHash = previous?.entryHash ?? 'GENESIS';
  const actorRoles = input.actorRoles ?? [];
  const changedFields = input.changedFields ?? [];
  const outcome = input.outcome ?? 'success';

  const entryHash = computeAuditHash({
    prevHash,
    tenantId: input.tenantId,
    actorId: input.actorId,
    actorRoles,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    changedFields,
    outcome,
    requestId: input.requestId,
  });

  const doc = await AuditLog.create({
    tenantId: tenantObjectId,
    actorId: input.actorId,
    actorRoles,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    changedFields,
    outcome,
    ip: input.ip,
    requestId: input.requestId,
    prevHash,
    entryHash,
  });

  await shipToExternalSink({
    id: String(doc._id),
    tenantId: input.tenantId,
    actorId: input.actorId ?? null,
    actorRoles,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    changedFields,
    outcome,
    requestId: input.requestId ?? null,
    prevHash,
    entryHash,
    at: new Date(doc.createdAt).toISOString(),
  });
}

export async function verifyTenantAuditChain(
  tenantId: string,
): Promise<{ valid: boolean; checked: number; brokenAtId?: string }> {
  const rows = await AuditLog.find({ tenantId: new Types.ObjectId(tenantId) })
    .sort({ _id: 1 })
    .lean<AuditLogDoc[]>();

  let expectedPrev = 'GENESIS';
  for (const row of rows) {
    if (!row.entryHash || !row.prevHash) {
      expectedPrev = row.entryHash ?? expectedPrev;
      continue;
    }
    if (row.prevHash !== expectedPrev) {
      return { valid: false, checked: rows.length, brokenAtId: String(row._id) };
    }
    const computed = computeAuditHash({
      prevHash: row.prevHash,
      tenantId: String(row.tenantId),
      actorId: row.actorId ? String(row.actorId) : undefined,
      actorRoles: row.actorRoles ?? [],
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId ?? undefined,
      changedFields: row.changedFields ?? [],
      outcome: row.outcome,
      requestId: row.requestId ?? undefined,
    });
    if (computed !== row.entryHash) {
      return { valid: false, checked: rows.length, brokenAtId: String(row._id) };
    }
    expectedPrev = row.entryHash;
  }

  return { valid: true, checked: rows.length };
}
