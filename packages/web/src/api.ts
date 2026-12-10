import type { AuditLogEntry, Observation, Page, Patient, Session, Task, TimeEntry } from './types';

const BASE = '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string;
  body?: unknown;
  skipRefresh?: boolean;
}

type UnauthorizedHandler = () => void;
type SessionProvider = () => Session | null;
type SessionRefreshedHandler = (session: Session) => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;
let sessionProvider: SessionProvider | null = null;
let sessionRefreshedHandler: SessionRefreshedHandler | null = null;
let refreshInFlight: Promise<Session | null> | null = null;

/**
 * Registers the handlers used when a token expires. If a refresh token is
 * present, the client rotates it once before retrying; otherwise it returns
 * the user to login.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export function setSessionHandlers(
  provider: SessionProvider | null,
  onRefreshed: SessionRefreshedHandler | null,
): void {
  sessionProvider = provider;
  sessionRefreshedHandler = onRefreshed;
}

async function tryRefreshSession(): Promise<Session | null> {
  if (refreshInFlight) return refreshInFlight;

  const current = sessionProvider?.();
  if (!current?.refreshToken) return null;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!response.ok) return null;
      const next = (await response.json()) as Session;
      sessionRefreshedHandler?.(next);
      return next;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const send = async (token?: string) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;

    return fetch(`${BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  };

  let response = await send(options.token);

  if (response.status === 401 && options.token && !options.skipRefresh) {
    const refreshed = await tryRefreshSession();
    if (refreshed?.token) {
      response = await send(refreshed.token);
    }
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && options.token) unauthorizedHandler?.();
    const error = (payload as { error?: { message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(
      response.status,
      error?.message ?? `Request failed with status ${response.status}`,
      error?.details,
    );
  }

  return payload as T;
}

export interface LoginPayload {
  tenantSlug: string;
  email: string;
  password: string;
  mfaCode?: string;
}

export interface CreatePatientPayload {
  mrn: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  program: string;
  phone?: string;
  email?: string;
}

export interface UpdatePatientPayload {
  program?: string;
  status?: string;
  phone?: string;
  email?: string;
  consent?: {
    ccmConsentAt?: string;
    rpmConsentAt?: string;
    bhiConsentAt?: string;
  };
}

export interface CreateObservationPayload {
  type: string;
  measuredAt: string;
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
  weightKg?: number;
  spo2?: number;
  glucoseMgDl?: number;
}

export interface CreateTaskPayload {
  patientId: string;
  type: string;
  title: string;
  description?: string;
  priority?: string;
  dueAt?: string;
}

export interface CreateUserPayload {
  email: string;
  displayName: string;
  password: string;
  roles: string[];
}

export interface CreatedUser {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  scopes: string[];
  status: string;
  mfaEnabled: boolean;
  createdAt: string;
}

export interface CreateTimeEntryPayload {
  patientId: string;
  program: string;
  serviceDate: string;
  minutes: number;
  activity: string;
  note?: string;
}

export const api = {
  login: (payload: LoginPayload) =>
    request<Session>('/auth/login', { method: 'POST', body: payload, skipRefresh: true }),

  logout: (refreshToken: string) =>
    request<void>('/auth/logout', { method: 'POST', body: { refreshToken }, skipRefresh: true }),

  requestEmailOtp: (payload: { tenantSlug: string; email: string }) =>
    request<{ data: { sent: boolean } }>('/auth/email-otp/request', {
      method: 'POST',
      body: payload,
      skipRefresh: true,
    }),

  listPatients: (token: string, search?: string) =>
    request<Page<Patient>>(
      `/patients?limit=50${search ? `&q=${encodeURIComponent(search)}` : ''}`,
      { token },
    ),

  getPatient: (token: string, patientId: string) =>
    request<{ data: Patient }>(`/patients/${patientId}`, { token }),

  createPatient: (token: string, payload: CreatePatientPayload) =>
    request<{ data: Patient }>('/patients', { method: 'POST', token, body: payload }),

  updatePatient: (token: string, patientId: string, payload: UpdatePatientPayload) =>
    request<{ data: Patient }>(`/patients/${patientId}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  archivePatient: (token: string, patientId: string) =>
    request<void>(`/patients/${patientId}`, { method: 'DELETE', token }),

  listObservations: (token: string, patientId: string) =>
    request<Page<Observation>>(`/patients/${patientId}/observations?limit=50`, { token }),

  createObservation: (token: string, patientId: string, payload: CreateObservationPayload) =>
    request<{ data: Observation }>(`/patients/${patientId}/observations`, {
      method: 'POST',
      token,
      body: payload,
    }),

  listTimeEntries: (token: string, status?: string, page = 1) =>
    request<Page<TimeEntry>>(
      `/time-entries?limit=100&page=${page}${status ? `&status=${encodeURIComponent(status)}` : ''}`,
      { token },
    ),

  createTimeEntry: (token: string, payload: CreateTimeEntryPayload) =>
    request<{ data: TimeEntry }>('/time-entries', { method: 'POST', token, body: payload }),

  reviewTimeEntry: (
    token: string,
    entryId: string,
    payload: { decision: 'approve' | 'reject'; reason?: string },
  ) =>
    request<{ data: TimeEntry }>(`/time-entries/${entryId}/review`, {
      method: 'POST',
      token,
      body: payload,
    }),

  listAuditLogs: (token: string, resourceType?: string) =>
    request<Page<AuditLogEntry>>(
      `/audit-logs?limit=50${resourceType ? `&resourceType=${encodeURIComponent(resourceType)}` : ''}`,
      { token },
    ),

  listTasks: (token: string) => request<Page<Task>>('/tasks?limit=50', { token }),

  createTask: (token: string, payload: CreateTaskPayload) =>
    request<{ data: Task }>('/tasks', { method: 'POST', token, body: payload }),

  updateTask: (token: string, taskId: string, payload: { status?: string; note?: string }) =>
    request<{ data: Task }>(`/tasks/${taskId}`, { method: 'PATCH', token, body: payload }),

  createUser: (token: string, payload: CreateUserPayload) =>
    request<{ data: CreatedUser }>('/users', { method: 'POST', token, body: payload }),
};
