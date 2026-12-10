import { createHash } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { isDuplicateKeyError } from '../lib/errors.js';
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

const MAX_CHAIN_RETRIES = 6;
const tenantQueues = new Map<string, Promise<unknown>>();

function runSerializedForTenant<T>(tenantId: string, work: () => Promise<T>): Promise<T> {
  const previous = tenantQueues.get(tenantId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(work);
  const cleanup = next.finally(() => {
    if (tenantQueues.get(tenantId) === cleanup) {
      tenantQueues.delete(tenantId);
    }
  });
  tenantQueues.set(tenantId, cleanup);
  return next;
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
 * HIPAA §164.312(b): access to ePHI must be recorded. Writes are serialized per
 * tenant and guarded by a unique (tenantId, seq) index with optimistic retry
 * so concurrent requests never fork the hash chain.
 */
export function recordAudit(input: AuditInput): Promise<void> {
  return runSerializedForTenant(input.tenantId, async () => {
    const tenantObjectId = new Types.ObjectId(input.tenantId);
    const actorRoles = input.actorRoles ?? [];
    const changedFields = input.changedFields ?? [];
    const outcome = input.outcome ?? 'success';

    for (let attempt = 1; attempt <= MAX_CHAIN_RETRIES; attempt += 1) {
      const previous = await AuditLog.findOne({ tenantId: tenantObjectId })
        .sort({ seq: -1, _id: -1 })
        .select('entryHash seq')
        .lean<{ entryHash?: string; seq?: number }>();

      const prevHash = previous?.entryHash ?? 'GENESIS';
      const seq = (previous?.seq ?? 0) + 1;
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

      try {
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
          seq,
          prevHash,
          entryHash,
        });

        await shipToExternalSink({
          id: String(doc._id),
          seq,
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
        return;
      } catch (error) {
        if (isDuplicateKeyError(error) && attempt < MAX_CHAIN_RETRIES) {
          continue;
        }
        throw error;
      }
    }
  });
}

export async function verifyTenantAuditChain(
  tenantId: string,
): Promise<{ valid: boolean; checked: number; brokenAtId?: string }> {
  const rows = await AuditLog.find({ tenantId: new Types.ObjectId(tenantId) })
    .sort({ seq: 1, _id: 1 })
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
