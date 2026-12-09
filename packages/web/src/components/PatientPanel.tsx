import { useMemo, useState, type FormEvent } from 'react';
import { api, type CreatePatientPayload } from '../api';
import type { Patient } from '../types';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  patients: Patient[];
  selectedPatientId: string | null;
  onSelect: (patientId: string) => void;
  onChanged: () => void;
  onError: (message: string | null) => void;
}

const PROGRAMS = ['CCM', 'RPM', 'BHI', 'PCM', 'APCM'];

export function PatientPanel({
  token,
  patients,
  selectedPatientId,
  onSelect,
  onChanged,
  onError,
}: Props) {
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    mrn: '',
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    program: 'CCM',
  });
  const [busy, setBusy] = useState(false);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return patients;
    return patients.filter((patient) =>
      `${patient.firstName} ${patient.lastName} ${patient.mrn}`.toLowerCase().includes(needle),
    );
  }, [patients, search]);

  const submit = async (event: FormEvent) => {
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
      };
      await api.createPatient(token, payload);
      setForm({ mrn: '', firstName: '', lastName: '', dateOfBirth: '', program: form.program });
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create the patient');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="panel-head">
        <h2>Patients</h2>
        <span className="count">{visible.length} shown</span>
      </div>
      <input
        type="search"
        className="search"
        placeholder="Search name or MRN"
        aria-label="Search patients by name or MRN"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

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
              </span>
            </button>
          </li>
        ))}
        {visible.length === 0 ? (
          <li className="empty">
            <strong>{search ? 'No match' : 'No patients yet'}</strong>
            {search ? 'Try another name or MRN.' : 'Add the first patient below.'}
          </li>
        ) : null}
      </ul>

      <form className="stack" onSubmit={submit}>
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
    </section>
  );
}
