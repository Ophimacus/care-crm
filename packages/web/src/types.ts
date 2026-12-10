/** Mirrors the server DTOs. The server is the source of truth for these shapes. */

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export interface SessionUser {
  id: string;
  tenantId: string;
  tenantSlug: string;
  email: string;
  displayName: string;
  roles: string[];
  scopes: string[];
  mfaEnabled: boolean;
}

export interface Session {
  token: string;
  refreshToken?: string;
  tokenType: string;
  expiresIn: string;
  user: SessionUser;
}

export interface Patient {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  phone?: string;
  email?: string;
  program: string;
  status: string;
  timezone: string;
  consent: { ccmConsentAt?: string; rpmConsentAt?: string; bhiConsentAt?: string };
  createdAt: string;
  updatedAt: string;
}

export interface Observation {
  id: string;
  patientId: string;
  type: string;
  measuredAt: string;
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
  weightKg?: number;
  spo2?: number;
  glucoseMgDl?: number;
  source: string;
  deviceId?: string;
  note?: string;
  createdAt: string;
}

export interface TimeEntry {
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

/** Read-only view of the append-only audit trail. */
export interface AuditLogEntry {
  id: string;
  actorId?: string;
  actorRoles: string[];
  action: string;
  resourceType: string;
  resourceId?: string;
  changedFields: string[];
  outcome: string;
  requestId?: string;
  entryHash?: string;
  at: string;
}

export interface TaskNote {
  body: string;
  authorId: string;
  at: string;
}

export interface Task {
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
  notes: TaskNote[];
  createdAt: string;
  updatedAt: string;
}
