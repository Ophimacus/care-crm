import { AuditLog } from '../models/auditLog.js';

export type AuditAction =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'login'
  | 'login_failed'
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

/**
 * HIPAA §164.312(b): access to ePHI must be recorded. This call is awaited and
 * allowed to fail the request: an unlogged write is worse than a failed write.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  await AuditLog.create({
    tenantId: input.tenantId,
    actorId: input.actorId,
    actorRoles: input.actorRoles ?? [],
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    changedFields: input.changedFields ?? [],
    outcome: input.outcome ?? 'success',
    ip: input.ip,
    requestId: input.requestId,
  });
}
