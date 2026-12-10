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
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/**
 * The app registers one handler. The API calls it when a request that carried a
 * token is rejected with 401, so an expired session returns the user to login.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.token) headers.authorization = `Bearer ${options.token}`;

  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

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

export const api = {
  login: (payload: LoginPayload) =>
    request<Session>('/auth/login', { method: 'POST', body: payload }),

  requestEmailOtp: (payload: { tenantSlug: string; email: string }) =>
    request<{ data: { sent: boolean } }>('/auth/email-otp/request', {
      method: 'POST',
      body: payload,
    }),

  listPatients: (token: string, search?: string) =>
    request<Page<Patient>>(
      `/patients?limit=50${search ? `&q=${encodeURIComponent(search)}` : ''}`,
      { token },
    ),

  createPatient: (token: string, payload: CreatePatientPayload) =>
    request<{ data: Patient }>('/patients', { method: 'POST', token, body: payload }),

  listObservations: (token: string, patientId: string) =>
    request<Page<Observation>>(`/patients/${patientId}/observations?limit=50`, { token }),

  createObservation: (token: string, patientId: string, payload: CreateObservationPayload) =>
    request<{ data: Observation }>(`/patients/${patientId}/observations`, {
      method: 'POST',
      token,
      body: payload,
    }),

  listTimeEntries: (token: string, status?: string) =>
    request<Page<TimeEntry>>(
      `/time-entries?limit=50${status ? `&status=${encodeURIComponent(status)}` : ''}`,
      { token },
    ),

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

  updateTask: (token: string, taskId: string, payload: { status?: string; note?: string }) =>
    request<{ data: Task }>(`/tasks/${taskId}`, { method: 'PATCH', token, body: payload }),
};
