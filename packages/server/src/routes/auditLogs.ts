import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { paginationMeta, toSkip } from '../contracts/common.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole, requireScope } from '../middleware/rbac.js';
import { validate, validatedQuery } from '../middleware/validate.js';
import { AuditLog, type AuditLogDoc } from '../models/auditLog.js';
import { verifyTenantAuditChain } from '../services/auditService.js';

export const auditLogsRouter = Router();

auditLogsRouter.use(authenticate());

const ListAuditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    resourceType: z.string().trim().max(40).optional(),
    action: z.string().trim().max(40).optional(),
  })
  .strict();

type ListAuditQuery = z.infer<typeof ListAuditQuerySchema>;

const toAuditDto = (doc: AuditLogDoc) => ({
  id: String(doc._id),
  actorId: doc.actorId ? String(doc.actorId) : undefined,
  actorRoles: doc.actorRoles,
  action: doc.action,
  resourceType: doc.resourceType,
  resourceId: doc.resourceId,
  changedFields: doc.changedFields,
  outcome: doc.outcome,
  requestId: doc.requestId,
  prevHash: doc.prevHash,
  entryHash: doc.entryHash,
  at: new Date(doc.createdAt).toISOString(),
});

/** Read-only. There is no endpoint that edits or deletes an audit record. */
auditLogsRouter.get(
  '/',
  requireRole('org_admin', 'auditor'),
  requireScope('user/AuditLog.rs'),
  validate({ query: ListAuditQuerySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const query = validatedQuery<ListAuditQuery>(req);

    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.tenantId) };
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.action) filter.action = query.action;

    const [docs, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(toSkip(query.page, query.limit))
        .limit(query.limit)
        .lean<AuditLogDoc[]>(),
      AuditLog.countDocuments(filter),
    ]);

    res.json({
      data: docs.map(toAuditDto),
      meta: paginationMeta(query.page, query.limit, total),
    });
  },
);

/** Regulator / SIEM NDJSON export of the append-only audit trail. */
auditLogsRouter.get(
  '/export',
  requireRole('org_admin', 'auditor'),
  requireScope('user/AuditLog.rs'),
  async (req, res) => {
    const auth = req.auth!;
    const docs = await AuditLog.find({ tenantId: new Types.ObjectId(auth.tenantId) })
      .sort({ _id: 1 })
      .lean<AuditLogDoc[]>();

    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('content-disposition', 'attachment; filename="audit-logs.ndjson"');
    res.send(docs.map((doc) => JSON.stringify(toAuditDto(doc))).join('\n'));
  },
);

/** Verifies the tenant's hash-chained audit ledger has no gaps or tampering. */
auditLogsRouter.get(
  '/verify',
  requireRole('org_admin', 'auditor'),
  requireScope('user/AuditLog.rs'),
  async (req, res) => {
    const auth = req.auth!;
    const result = await verifyTenantAuditChain(auth.tenantId);
    res.json({ data: result });
  },
);
