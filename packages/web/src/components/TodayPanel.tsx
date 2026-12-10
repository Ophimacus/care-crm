import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import {
  currentBillingMonth,
  dueLabel,
  hasConsent,
  isOverdue,
  PROGRAM_MONTHLY_MINUTES,
} from '../lib/care';
import type { Patient, Task, TimeEntry } from '../types';
import { PageHeader } from './PageHeader';

interface Props {
  token: string;
  patients: Patient[];
  tasks: Task[];
  canReadTimeEntries: boolean;
  canSelectPatient: boolean;
  onSelectPatient: (patientId: string) => void;
  onOpenView: (view: 'patients' | 'tasks' | 'time' | 'vitals') => void;
  onError: (message: string | null) => void;
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export function TodayPanel({
  token,
  patients,
  tasks,
  canReadTimeEntries,
  canSelectPatient,
  onSelectPatient,
  onOpenView,
  onError,
}: Props) {
  const [monthEntries, setMonthEntries] = useState<TimeEntry[]>([]);

  useEffect(() => {
    if (!canReadTimeEntries) {
      setMonthEntries([]);
      return;
    }
    let active = true;
    // Page through every entry (100/page) so monthly totals are not capped at 50.
    (async () => {
      const all: TimeEntry[] = [];
      let page = 1;
      for (;;) {
        const res = await api.listTimeEntries(token, undefined, page);
        all.push(...res.data);
        if (!active || page >= res.meta.totalPages || res.data.length === 0) break;
        page += 1;
      }
      if (active) setMonthEntries(all);
    })().catch((err: unknown) => {
      if (active) onError(err instanceof Error ? err.message : 'Could not load time entries');
    });
    return () => {
      active = false;
    };
  }, [token, canReadTimeEntries, onError]);

  const month = currentBillingMonth();

  const openTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.status !== 'done' && task.status !== 'cancelled')
        .sort((a, b) => {
          const rank = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
          if (rank !== 0) return rank;
          const aDue = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          const bDue = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          return aDue - bDue;
        }),
    [tasks],
  );

  const overdueCount = openTasks.filter((task) => isOverdue(task)).length;
  const blockedCount = openTasks.filter((task) => task.status === 'blocked').length;
  const noConsent = patients.filter((patient) => !hasConsent(patient));
  const submittedThisMonth = monthEntries.filter(
    (entry) => entry.billingMonth === month && entry.status === 'submitted',
  ).length;

  const minutesByPatient = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of monthEntries) {
      if (entry.billingMonth !== month) continue;
      if (entry.status !== 'approved' && entry.status !== 'submitted') continue;
      map.set(entry.patientId, (map.get(entry.patientId) ?? 0) + entry.minutes);
    }
    return map;
  }, [monthEntries, month]);

  const enrolled = patients.filter((patient) => patient.status === 'enrolled');

  // Dashboard previews use the record reference only; full identity lives in the patient workspace.
  const patientRef = (patientId: string): string => {
    const patient = patients.find((item) => item.id === patientId);
    return patient ? `${patient.mrn} · ${patient.program}` : 'Patient';
  };

  const openPatient = (patientId: string) => {
    onSelectPatient(patientId);
    onOpenView(canSelectPatient ? 'vitals' : 'patients');
  };

  return (
    <section className="card">
      <PageHeader title="Today" meta={<span className="count">{month} · billing month</span>} />

      <h3>Needs attention</h3>
      <ul className="list">
        {openTasks.map((task) => {
          const overdue = isOverdue(task);
          return (
            <li key={task.id} className="attn-row">
              <span className="attn-dot" aria-hidden="true" />
              <div className="attn-main">
                <strong>{task.title}</strong>
                <p className="muted">
                  {patientRef(task.patientId)} · {task.type.replace(/_/g, ' ')} · {task.priority}{' '}
                  priority{task.dueAt ? ` · ${dueLabel(task)}` : ''}
                </p>
              </div>
              <span className={`pill ${overdue ? 'bad' : 'neutral'}`}>
                {overdue ? 'Overdue' : task.status.replace(/_/g, ' ')}
              </span>
              <button
                type="button"
                className="ghost small"
                onClick={() => openPatient(task.patientId)}
              >
                Open
              </button>
            </li>
          );
        })}
        {overdueCount === 0 && blockedCount === 0 && openTasks.length === 0 ? (
          <li className="empty">
            <strong>Nothing needs attention</strong>
            Open tasks, overdue work and blocked items appear here.
          </li>
        ) : null}
      </ul>

      <h3>Workload summary</h3>
      <div className="stat-row" aria-label="Today at a glance">
        <div className="stat">
          <span className="stat-value">{openTasks.length}</span>
          <span className="muted">open tasks</span>
        </div>
        <div className="stat">
          <span className="stat-value">{overdueCount}</span>
          <span className="muted">overdue</span>
        </div>
        <div className="stat">
          <span className="stat-value">{blockedCount}</span>
          <span className="muted">blocked</span>
        </div>
        <div className="stat">
          <span className="stat-value">{enrolled.length}</span>
          <span className="muted">enrolled patients</span>
        </div>
        {canReadTimeEntries ? (
          <div className="stat">
            <span className="stat-value">{submittedThisMonth}</span>
            <span className="muted">time awaiting review</span>
          </div>
        ) : null}
      </div>

      {canReadTimeEntries ? (
        <>
          <h3>Monthly minutes toward threshold</h3>
          <ul className="list">
            {enrolled.map((patient) => {
              const target = PROGRAM_MONTHLY_MINUTES[patient.program] ?? null;
              const minutes = minutesByPatient.get(patient.id) ?? 0;
              const pct = target ? Math.min(100, Math.round((minutes / target) * 100)) : 0;
              return (
                <li key={patient.id} className="meter-row">
                  <span className="meter-label">
                    {patient.mrn} · {patient.program}
                  </span>
                  {target === null ? (
                    <span className="hint">Bundle program — no minute target</span>
                  ) : (
                    <span
                      className="meter"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${patient.program} minutes this month`}
                    >
                      <span className="meter-fill" style={{ width: `${pct}%` }} />
                    </span>
                  )}
                  <span className="count">
                    {target === null ? `${minutes} min logged` : `${minutes} / ${target} min`}
                  </span>
                </li>
              );
            })}
            {enrolled.length === 0 ? (
              <li className="empty">
                <strong>No enrolled patients</strong>
                Monthly minute progress appears once a patient is enrolled.
              </li>
            ) : null}
          </ul>
          <p className="hint">
            Targets are operational guides (CCM/RPM/BHI 20 min, PCM 30 min). APCM is bundle based —
            no minute minimum.
          </p>
        </>
      ) : null}

      {noConsent.length > 0 ? (
        <>
          <h3>Consent missing</h3>
          <ul className="list">
            {noConsent.map((patient) => (
              <li key={patient.id} className="attn-row">
                <span className="attn-dot warn" aria-hidden="true" />
                <div className="attn-main">
                  <strong>
                    {patient.mrn} · {patient.program}
                  </strong>
                  <p className="muted">
                    No {patient.program} consent recorded for this patient — record it before
                    outreach billing.
                  </p>
                </div>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    onSelectPatient(patient.id);
                    onOpenView('patients');
                  }}
                >
                  Record
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
