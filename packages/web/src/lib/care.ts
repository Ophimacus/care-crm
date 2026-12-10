import type { Patient, Task } from '../types';

/** Pure care-domain helpers shared by the workspace panels. No I/O. */

export type ConsentKey = 'ccmConsentAt' | 'rpmConsentAt' | 'bhiConsentAt';

export const consentKeyFor = (program: string): ConsentKey | null => {
  if (program === 'CCM' || program === 'PCM' || program === 'APCM') return 'ccmConsentAt';
  if (program === 'RPM') return 'rpmConsentAt';
  if (program === 'BHI') return 'bhiConsentAt';
  return null;
};

export const hasConsent = (patient: Patient): boolean => {
  const key = consentKeyFor(patient.program);
  return key ? Boolean(patient.consent[key]) : false;
};

/** Monthly coordination-minute targets per CMS program. APCM is bundle-based (no minute minimum). */
export const PROGRAM_MONTHLY_MINUTES: Record<string, number | null> = {
  CCM: 20,
  PCM: 30,
  BHI: 20,
  RPM: 20,
  APCM: null,
};

export const currentBillingMonth = (now = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

const DAY_MS = 86_400_000;
const startOfDay = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const isOverdue = (task: Task, now = new Date()): boolean =>
  Boolean(task.dueAt) &&
  task.status !== 'done' &&
  task.status !== 'cancelled' &&
  new Date(task.dueAt as string).getTime() < now.getTime();

/** Short due-date phrase: "Due today", "Due tomorrow", "Due Dec 12", "Overdue 2d". Empty when no due date. */
export const dueLabel = (task: Task, now = new Date()): string => {
  if (!task.dueAt) return '';
  const due = new Date(task.dueAt);
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY_MS);
  if (days < 0) return `Overdue ${Math.abs(days)}d`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due ${due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
};
