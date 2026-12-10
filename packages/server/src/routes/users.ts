import { Router } from 'express';
import { CreateUserSchema, type CreateUserInput } from '../contracts/user.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { validate, validatedBody } from '../middleware/validate.js';
import { recordAudit } from '../services/auditService.js';
import { createUser } from '../services/userService.js';

export const usersRouter = Router();

usersRouter.use(authenticate());

/** Account creation is org_admin only. No self-registration exists. */
usersRouter.post(
  '/',
  requireRole('org_admin'),
  validate({ body: CreateUserSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const input = validatedBody<CreateUserInput>(req);
    const user = await createUser(auth.tenantId, input);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'create',
      resourceType: 'user',
      resourceId: user.id,
      changedFields: ['email', 'displayName', 'roles', 'scopes'],
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(201).json({ data: user });
  },
);
