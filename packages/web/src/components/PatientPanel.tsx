import { useEffect, useState, type FormEvent } from 'react';
import { api, type CreatePatientPayload, type UpdatePatientPayload } from '../api';
import { consentKeyFor, dueLabel, hasConsent, isOverdue } from '../lib/care';
import type { Patient, Task } from '../types';
import { PageHeader } from './PageHeader';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  patients: Patient[];
  tasks: Task[];
  loading: boolean;
  selectedPatientId: string | null;
  canCreate: boolean;
  canUpdate: boolean;
  canArchive: boolean;
  onSelect: (patientId: string | null) => void;
  onChanged: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string | null) => void;
}

const PROGRAMS = ['CCM', 'RPM', 'BHI', 'PCM', 'APCM'];
const STATUSES = ['enrolled', 'paused', 'discharged'];

export function PatientPanel({
  token,
  patients,
  tasks,
  loading,
  selectedPatientId,
  canCreate,
  canUpdate,
  canArchive,
  onSelect,
  onChanged,
  onSuccess,
  onError,
}: Props) {
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    mrn: '',
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    program: 'CCM',
    phone: '',
    email: '',
  });
  const [busy, setBusy] = useState(false);

  const [detail, setDetail] = useState<Patient | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [editForm, setEditForm] = useState({
    program: 'CCM',
    status: 'enrolled',
    phone: '',
    email: '',
  });

  useEffect(() => {
    setEditing(false);
    setConfirmArchive(false);
    if (!selectedPatientId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    api
      .getPatient(token, selectedPatientId)
      .then((res) => {
        if (!active) return;
        setDetail(res.data);
        setEditForm({
          program: res.data.program,
          status: res.data.status,
          phone: res.data.phone ?? '',
          email: res.data.email ?? '',
        });
      })
      .catch((err: unknown) => {
        if (active) onError(err instanceof Error ? err.message : 'Could not load patient record');
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [token, selectedPatientId, onError]);

  // Search runs server-side (?q=) so patients beyond the first loaded page are findable.
  const [serverResults, setServerResults] = useState<Patient[] | null>(null);
  useEffect(() => {
    const needle = search.trim();
    if (!needle) {
      setServerResults(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      api
        .listPatients(token, needle)
        .then((res) => {
          if (active) setServerResults(res.data);
        })
        .catch((err: unknown) => {
          if (active) onError(err instanceof Error ? err.message : 'Could not search patients');
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, token, onError]);

  const visible = search.trim() ? (serverResults ?? patients) : patients;

  const submitCreate = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    onError(null);
    try {
      const payload: CreatePatientPayload = {
        mrn: form.mrn.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        dateOfBirth: form.dateOfBirth,
        program: form.program,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
      };
      const created = await api.createPatient(token, payload);
      setForm({
        mrn: '',
        firstName: '',
        lastName: '',
        dateOfBirth: '',
        program: form.program,
        phone: '',
        email: '',
      });
      onSelect(created.data.id);
      onChanged();
      onSuccess(`Patient ${created.data.mrn} added.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create the patient');
    } finally {
      setBusy(false);
    }
  };

  const submitUpdate = async (event: FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    setBusy(true);
    onError(null);
    try {
      const payload: UpdatePatientPayload = {
        program: editForm.program,
        status: editForm.status,
        ...(editForm.phone.trim() ? { phone: editForm.phone.trim() } : {}),
        ...(editForm.email.trim() ? { email: editForm.email.trim() } : {}),
      };
      const updated = await api.updatePatient(token, detail.id, payload);
      setDetail(updated.data);
      setEditing(false);
      onChanged();
      onSuccess(`Patient ${updated.data.mrn} updated.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update the patient');
    } finally {
      setBusy(false);
    }
  };

  const recordConsent = async () => {
    if (!detail) return;
    const key = consentKeyFor(detail.program);
    if (!key) return;
    setBusy(true);
    onError(null);
    try {
      const updated = await api.updatePatient(token, detail.id, {
        consent: { [key]: new Date().toISOString() },
      });
      setDetail(updated.data);
      onChanged();
      onSuccess(`${detail.program} consent recorded for ${detail.mrn}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not record consent');
    } finally {
      setBusy(false);
    }
  };

  const archiveSelected = async () => {
    if (!detail) return;
    setBusy(true);
    onError(null);
    try {
      await api.archivePatient(token, detail.id);
      const mrn = detail.mrn;
      setDetail(null);
      setConfirmArchive(false);
      onSelect(null);
      onChanged();
      onSuccess(`Patient ${mrn} archived.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not archive the patient');
    } finally {
      setBusy(false);
    }
  };

  const consentTimestamp = detail
    ? (detail.consent[consentKeyFor(detail.program) ?? 'ccmConsentAt'] ?? null)
    : null;

  const openTasks = detail
    ? tasks.filter(
        (task) =>
          task.patientId === detail.id && task.status !== 'done' && task.status !== 'cancelled',
      )
    : [];

  return (
    <section className="card">
      <PageHeader title="Patients" meta={<span className="count">{visible.length} shown</span>} />
      <label>
        Search patients
        <input
          type="search"
          className="search"
          placeholder="Name or MRN"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      <ul className="list">
        {visible.map((patient) => (
          <li key={patient.id}>
            <button
              type="button"
              className={patient.id === selectedPatientId ? 'row selected' : 'row'}
              aria-pressed={patient.id === selectedPatientId}
              onClick={() => onSelect(patient.id)}
            >
              <span>
                {patient.lastName}, {patient.firstName}
              </span>
              <span className="muted">
                {patient.mrn} · {patient.program} · <StatusPill value={patient.status} />
                {!hasConsent(patient) ? (
                  <>
                    {' '}
                    <span className="pill warn">No consent</span>
                  </>
                ) : null}
              </span>
            </button>
          </li>
        ))}
        {visible.length === 0 ? (
          <li className="empty" aria-live="polite">
            <strong>
              {loading ? 'Loading patients…' : search ? 'No match' : 'No patients yet'}
            </strong>
            {loading
              ? 'Fetching the patient list.'
              : search
                ? 'Try another name or MRN.'
                : 'Add the first patient below.'}
          </li>
        ) : null}
      </ul>

      {selectedPatientId ? (
        <div className="stack" aria-busy={loadingDetail}>
          <div className="panel-head">
            <h3>
              {detail ? `${detail.lastName}, ${detail.firstName} · ${detail.mrn}` : 'Patient file'}
            </h3>
            {detail && canUpdate ? (
              <div className="actions">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setEditing((value) => !value)}
                >
                  {editing ? 'Cancel edit' : 'Edit'}
                </button>
                {!consentTimestamp ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busy}
                    onClick={() => void recordConsent()}
                  >
                    Record consent
                  </button>
                ) : null}
                {canArchive && !confirmArchive ? (
                  <button
                    type="button"
                    className="danger small"
                    disabled={busy}
                    onClick={() => setConfirmArchive(true)}
                  >
                    Archive
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {confirmArchive ? (
            <div className="actions">
              <span className="hint">Archive this patient record?</span>
              <button
                type="button"
                className="danger small"
                disabled={busy}
                onClick={() => void archiveSelected()}
              >
                Confirm archive
              </button>
              <button
                type="button"
                className="ghost small"
                disabled={busy}
                onClick={() => setConfirmArchive(false)}
              >
                Keep
              </button>
            </div>
          ) : null}

          {detail && !editing ? (
            <>
              <dl className="detail-grid">
                <div>
                  <dt>Program & status</dt>
                  <dd>
                    {detail.program} · {detail.status}
                  </dd>
                </div>
                <div>
                  <dt>Consent</dt>
                  <dd>
                    {consentTimestamp
                      ? new Date(consentTimestamp).toLocaleDateString()
                      : 'Not recorded'}
                  </dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{detail.phone ?? '—'}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{detail.email ?? '—'}</dd>
                </div>
                <div>
                  <dt>Date of birth</dt>
                  <dd>{detail.dateOfBirth}</dd>
                </div>
                <div>
                  <dt>Timezone</dt>
                  <dd>{detail.timezone}</dd>
                </div>
              </dl>

              <h3>Open tasks</h3>
              <ul className="list">
                {openTasks.map((task) => (
                  <li key={task.id} className="task">
                    <div>
                      <strong>{task.title}</strong>
                      <p className="muted">
                        <span>{task.type.replace(/_/g, ' ')}</span>
                        <span>·</span>
                        <span>{task.priority} priority</span>
                        <StatusPill value={task.status} />
                        {task.dueAt ? (
                          <span className={isOverdue(task) ? 'due-overdue' : undefined}>
                            · {dueLabel(task)}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </li>
                ))}
                {openTasks.length === 0 ? (
                  <li className="empty">
                    <strong>No open tasks</strong>
                    Open work for this patient appears in the work queue.
                  </li>
                ) : null}
              </ul>
            </>
          ) : null}

          {detail && editing && canUpdate ? (
            <form className="stack" onSubmit={submitUpdate}>
              <div className="row-inputs">
                <select
                  aria-label="Edit care program"
                  value={editForm.program}
                  onChange={(event) => setEditForm({ ...editForm, program: event.target.value })}
                >
                  {PROGRAMS.map((program) => (
                    <option key={program} value={program}>
                      {program}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Edit patient status"
                  value={editForm.status}
                  onChange={(event) => setEditForm({ ...editForm, status: event.target.value })}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
              <div className="row-inputs">
                <input
                  placeholder="Phone"
                  aria-label="Edit phone number"
                  autoComplete="off"
                  value={editForm.phone}
                  onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })}
                />
                <input
                  type="email"
                  placeholder="Email"
                  aria-label="Edit email address"
                  autoComplete="off"
                  value={editForm.email}
                  onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}
                />
                <button type="submit" disabled={busy}>
                  {busy ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {canCreate ? (
        <form className="stack" onSubmit={submitCreate}>
          <h3>Add patient</h3>
          <div className="row-inputs">
            <input
              placeholder="MRN"
              aria-label="Medical record number"
              autoComplete="off"
              value={form.mrn}
              onChange={(event) => setForm({ ...form, mrn: event.target.value })}
              required
            />
            <input
              placeholder="First name"
              aria-label="First name"
              autoComplete="off"
              value={form.firstName}
              onChange={(event) => setForm({ ...form, firstName: event.target.value })}
              required
            />
            <input
              placeholder="Last name"
              aria-label="Last name"
              autoComplete="off"
              value={form.lastName}
              onChange={(event) => setForm({ ...form, lastName: event.target.value })}
              required
            />
          </div>
          <div className="row-inputs">
            <input
              placeholder="Phone (optional)"
              aria-label="Phone number"
              autoComplete="off"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
            <input
              type="email"
              placeholder="Email (optional)"
              aria-label="Email address"
              autoComplete="off"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
          <div className="row-inputs">
            <input
              type="date"
              aria-label="Date of birth"
              value={form.dateOfBirth}
              onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
              required
            />
            <select
              aria-label="Care program"
              value={form.program}
              onChange={(event) => setForm({ ...form, program: event.target.value })}
            >
              {PROGRAMS.map((program) => (
                <option key={program} value={program}>
                  {program}
                </option>
              ))}
            </select>
            <button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Add'}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
