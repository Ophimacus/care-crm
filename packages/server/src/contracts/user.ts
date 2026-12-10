import { z } from 'zod';
import { RoleSchema, type Role, type Scope } from './auth.js';

/** Admin-provisioned account creation. Scopes are never accepted from the client. */
export const CreateUserSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    displayName: z.string().trim().min(1).max(120),
    password: z.string().min(12, 'Password must be at least 12 characters').max(200),
    roles: z.array(RoleSchema).min(1),
  })
  .strict();
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

/** Default least-privilege scopes per role (mirrors the seeded demo users). */
export const ROLE_DEFAULT_SCOPES: Record<Role, Scope[]> = {
  org_admin: [
    'patient/Patient.rs',
    'patient/Patient.c',
    'patient/Patient.u',
    'patient/Observation.rs',
    'patient/Observation.c',
    'user/CarePlan.rs',
    'user/CarePlan.write',
    'user/Task.rs',
    'user/Task.write',
    'user/TimeEntry.rs',
    'user/TimeEntry.write',
    'user/AuditLog.rs',
  ],
  care_coordinator: [
    'patient/Patient.rs',
    'patient/Patient.c',
    'patient/Patient.u',
    'patient/Observation.rs',
    'patient/Observation.c',
    'user/Task.rs',
    'user/Task.write',
    'user/TimeEntry.rs',
    'user/TimeEntry.write',
  ],
  clinician: [
    'patient/Patient.rs',
    'patient/Patient.u',
    'patient/Observation.rs',
    'patient/Observation.c',
    'user/CarePlan.rs',
    'user/CarePlan.write',
    'user/Task.rs',
    'user/Task.write',
    'user/TimeEntry.rs',
    'user/TimeEntry.write',
  ],
  billing: [
    'patient/Patient.rs',
    'user/Task.rs',
    'user/Task.write',
    'user/TimeEntry.rs',
    'user/TimeEntry.write',
  ],
  auditor: ['patient/Patient.rs', 'patient/Observation.rs', 'user/Task.rs', 'user/AuditLog.rs'],
};

/** Scopes come from roles, assigned by the server — never from the request body. */
export const deriveScopesForRoles = (roles: Role[]): Scope[] => [
  ...new Set(roles.flatMap((role) => ROLE_DEFAULT_SCOPES[role])),
];
