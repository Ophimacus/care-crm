import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Patient, TimeEntry } from '../types';
import { PageHeader } from './PageHeader';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  patients: Patient[];
  /** Coordinators, clinicians and org_admin may log entries. */
  canCreate: boolean;
  /** Only org_admin and billing may decide an entry. */
  canReview: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string | null) => void;
}

const PROGRAMS = ['CCM', 'RPM', 'BHI', 'PCM', 'APCM'];
const ACTIVITIES = ['outreach', 'care_coordination', 'education', 'device_review', 'documentation'];

// Local calendar date (toISOString is UTC and lags near midnight).
const todayIso = (): string => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
};

const patientLabel = (patients: Patient[], patientId: string): string => {
  const patient = patients.find((item) => item.id === patientId);
  return patient ? `${patient.lastName}, ${patient.firstName}` : 'Patient not loaded';
};

export function TimeEntryPanel({
  token,
  patients,
  canCreate,
  canReview,
  onSuccess,
  onError,
}: Props) {
  const [status, setStatus] = useState('submitted');
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approveId, setApproveId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    patientId: '',
    program: 'CCM',
    serviceDate: todayIso(),
    minutes: '20',
    activity: 'care_coordination',
    note: '',
  });

  const effectivePatientId = form.patientId || patients[0]?.id || '';

  const load = useCallback(
    async (filter: string = status) => {
      setLoading(true);
      try {
        const page = await api.listTimeEntries(token, filter === 'all' ? undefined : filter);
        setEntries(page.data);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Could not load time entries');
      } finally {
        setLoading(false);
      }
    },
    [token, status, onError],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const totalMinutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!effectivePatientId) return;
    setCreating(true);
    onError(null);
    try {
      await api.createTimeEntry(token, {
        patientId: effectivePatientId,
        program: form.program,
        serviceDate: form.serviceDate,
        minutes: Number(form.minutes),
        activity: form.activity,
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
      });
      setForm({ ...form, minutes: '20', note: '' });
      setShowCreate(false);
      // New entries land in Submitted; switch the filter so the entry is visible.
      setStatus('submitted');
      await load('submitted');
      onSuccess('Time entry submitted for review.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not log time entry');
    } finally {
      setCreating(false);
    }
  };

  const review = async (entry: TimeEntry, decision: 'approve' | 'reject', text?: string) => {
    setBusyId(entry.id);
    onError(null);
    try {
      await api.reviewTimeEntry(token, entry.id, {
        decision,
        ...(text && text.trim() ? { reason: text.trim() } : {}),
      });
      setRejectId(null);
      setApproveId(null);
      setReason('');
      await load();
      onSuccess(decision === 'approve' ? 'Time entry approved.' : 'Time entry rejected.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not review the entry');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="card">
      <PageHeader title="Time entries">
        <select
          aria-label="Filter time entries by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="submitted">Submitted</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All</option>
        </select>
        {canCreate && patients.length > 0 ? (
          <button
            type="button"
            className="ghost small"
            onClick={() => setShowCreate((value) => !value)}
          >
            {showCreate ? 'Close' : '+ Log time'}
          </button>
        ) : null}
      </PageHeader>

      {showCreate && canCreate ? (
        <form className="stack" onSubmit={create}>
          <h3>Log coordination time</h3>
          <div className="row-inputs">
            <select
              aria-label="Time entry patient"
              value={effectivePatientId}
              onChange={(event) => setForm({ ...form, patientId: event.target.value })}
              required
            >
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.lastName}, {patient.firstName} ({patient.mrn})
                </option>
              ))}
            </select>
            <select
              aria-label="Time entry program"
              value={form.program}
              onChange={(event) => setForm({ ...form, program: event.target.value })}
            >
              {PROGRAMS.map((program) => (
                <option key={program} value={program}>
                  {program}
                </option>
              ))}
            </select>
          </div>
          <div className="row-inputs">
            <input
              type="date"
              aria-label="Service date"
              value={form.serviceDate}
              onChange={(event) => setForm({ ...form, serviceDate: event.target.value })}
              required
            />
            <input
              type="number"
              min={1}
              max={240}
              aria-label="Minutes spent"
              placeholder="Minutes"
              value={form.minutes}
              onChange={(event) => setForm({ ...form, minutes: event.target.value })}
              required
            />
            <select
              aria-label="Activity type"
              value={form.activity}
              onChange={(event) => setForm({ ...form, activity: event.target.value })}
            >
              {ACTIVITIES.map((activity) => (
                <option key={activity} value={activity}>
                  {activity.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="row-inputs">
            <input
              placeholder="Note (optional)"
              aria-label="Time entry note"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
            <button type="submit" disabled={creating || !effectivePatientId}>
              {creating ? 'Submitting…' : 'Submit entry'}
            </button>
          </div>
        </form>
      ) : null}

      <p className="count" aria-live="polite">
        {entries.length} entries · {totalMinutes} minutes
      </p>

      <ul className="list" aria-busy={loading}>
        {entries.map((entry) => (
          <li key={entry.id} className="entry">
            <div>
              <strong>
                {patientLabel(patients, entry.patientId)} · {entry.minutes} min
              </strong>
              <p className="muted">
                <span>Service {entry.serviceDate}</span>
                <span>·</span>
                <span>Logged {new Date(entry.createdAt).toLocaleString()}</span>
                <span>·</span>
                <span>{entry.program}</span>
                <span>·</span>
                <span>{entry.activity.replace(/_/g, ' ')}</span>
                <StatusPill value={entry.status} />
                {entry.reviewedAt ? (
                  <span>· reviewed {new Date(entry.reviewedAt).toLocaleString()}</span>
                ) : null}
              </p>
              {entry.note ? <p>{entry.note}</p> : null}
              {entry.reviewReason ? <p className="muted">Reason: {entry.reviewReason}</p> : null}
            </div>

            {canReview && entry.status === 'submitted' ? (
              <div className="actions">
                <button
                  type="button"
                  disabled={busyId === entry.id}
                  onClick={() => {
                    setApproveId(approveId === entry.id ? null : entry.id);
                    setRejectId(null);
                    setReason('');
                  }}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busyId === entry.id}
                  onClick={() => {
                    setRejectId(rejectId === entry.id ? null : entry.id);
                    setApproveId(null);
                    setReason('');
                  }}
                >
                  Reject
                </button>
              </div>
            ) : null}

            {canReview && approveId === entry.id ? (
              <div className="actions">
                <span className="hint">
                  Approval records your review decision. Final billing sign-off remains with the
                  practice.
                </span>
                <button
                  type="button"
                  disabled={busyId === entry.id}
                  onClick={() => void review(entry, 'approve')}
                >
                  Confirm approve
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={busyId === entry.id}
                  onClick={() => setApproveId(null)}
                >
                  Cancel
                </button>
              </div>
            ) : null}

            {canReview && rejectId === entry.id ? (
              <div className="row-inputs">
                <input
                  placeholder="Reason for rejection (required)"
                  aria-label="Reason for rejection"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
                <button
                  type="button"
                  disabled={busyId === entry.id || reason.trim().length < 3}
                  onClick={() => void review(entry, 'reject', reason)}
                >
                  Confirm reject
                </button>
              </div>
            ) : null}
          </li>
        ))}
        {loading ? (
          <li className="empty">
            <strong>Loading entries…</strong>
          </li>
        ) : null}
        {!loading && entries.length === 0 ? (
          <li className="empty">
            <strong>Nothing {status === 'all' ? 'here' : `in ${status}`}</strong>
            Coordinators submit entries, then billing reviews them here.
          </li>
        ) : null}
      </ul>

      {!canReview ? (
        <p className="hint">
          Billing approves or rejects entries. This account can only read them.
        </p>
      ) : null}
    </section>
  );
}
