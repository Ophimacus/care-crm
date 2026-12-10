import { useEffect, useState, type FormEvent } from 'react';
import { api, type CreateObservationPayload } from '../api';
import type { Observation, Patient } from '../types';
import { PageHeader } from './PageHeader';

interface Props {
  token: string;
  patient: Patient | null;
  canCreate: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string | null) => void;
}

const TYPES = ['blood_pressure', 'heart_rate', 'weight', 'spo2', 'glucose'];

const TYPE_LABELS: Record<string, string> = {
  blood_pressure: 'Blood pressure',
  heart_rate: 'Heart rate',
  weight: 'Weight',
  spo2: 'SpO2',
  glucose: 'Glucose',
};

const localNow = (): string => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
};

const describe = (observation: Observation): string => {
  switch (observation.type) {
    case 'blood_pressure':
      return `${observation.systolic ?? '?'}/${observation.diastolic ?? '?'} mmHg`;
    case 'heart_rate':
      return `${observation.heartRate ?? '?'} bpm`;
    case 'weight':
      return `${observation.weightKg ?? '?'} kg`;
    case 'spo2':
      return `${observation.spo2 ?? '?'} %`;
    case 'glucose':
      return `${observation.glucoseMgDl ?? '?'} mg/dL`;
    default:
      return '—';
  }
};

/**
 * Operational review prompts from recorded values only. These thresholds are
 * presentation-layer intake rules, not clinical interpretation — see the
 * disclaimer rendered above the readings list.
 */
const flagFor = (observation: Observation): 'review' | 'check' | null => {
  switch (observation.type) {
    case 'blood_pressure':
      return (observation.systolic ?? 0) >= 180 || (observation.diastolic ?? 0) >= 110
        ? 'review'
        : null;
    case 'spo2':
      return (observation.spo2 ?? 100) < 90 ? 'review' : null;
    case 'glucose':
      return (observation.glucoseMgDl ?? 0) > 300 ? 'review' : null;
    case 'heart_rate': {
      const hr = observation.heartRate ?? 0;
      return hr > 120 || hr < 40 ? 'check' : null;
    }
    default:
      return null;
  }
};

export function VitalsPanel({ token, patient, canCreate, onSuccess, onError }: Props) {
  const [observations, setObservations] = useState<Observation[]>([]);
  const [type, setType] = useState('blood_pressure');
  const [measuredAt, setMeasuredAt] = useState(localNow);
  const [values, setValues] = useState({
    systolic: '',
    diastolic: '',
    heartRate: '',
    weightKg: '',
    spo2: '',
    glucoseMgDl: '',
  });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!patient) {
      setObservations([]);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .listObservations(token, patient.id)
      .then((page) => {
        if (active) setObservations(page.data);
      })
      .catch((err: unknown) => {
        if (active) onError(err instanceof Error ? err.message : 'Could not load readings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, patient, onError]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!patient) return;
    setBusy(true);
    onError(null);

    const payload: CreateObservationPayload = {
      type,
      measuredAt: new Date(measuredAt).toISOString(),
    };
    const numeric = (value: string): number | undefined => {
      const parsed = Number(value);
      return value.trim() === '' || Number.isNaN(parsed) ? undefined : parsed;
    };

    if (type === 'blood_pressure') {
      payload.systolic = numeric(values.systolic);
      payload.diastolic = numeric(values.diastolic);
    }
    if (type === 'heart_rate') payload.heartRate = numeric(values.heartRate);
    if (type === 'weight') payload.weightKg = numeric(values.weightKg);
    if (type === 'spo2') payload.spo2 = numeric(values.spo2);
    if (type === 'glucose') payload.glucoseMgDl = numeric(values.glucoseMgDl);

    try {
      const created = await api.createObservation(token, patient.id, payload);
      setObservations((current) => [created.data, ...current]);
      setValues({
        systolic: '',
        diastolic: '',
        heartRate: '',
        weightKg: '',
        spo2: '',
        glucoseMgDl: '',
      });
      onSuccess(`Reading saved for patient ${patient.mrn}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save the reading');
    } finally {
      setBusy(false);
    }
  };

  if (!patient) {
    return (
      <section className="card">
        <PageHeader title="Readings" />
        <p className="empty">
          <strong>No patient selected</strong>
          Select a patient in the list to see readings.
        </p>
      </section>
    );
  }

  return (
    <section className="card">
      <PageHeader
        title={
          <>
            {patient.firstName} {patient.lastName}
          </>
        }
        meta={<span className="count">Readings · {observations.length}</span>}
      />
      <p className="hint">
        Flags are operational review prompts based on recorded values only — clinicians make all
        clinical judgments.
      </p>

      {canCreate ? (
        <form className="stack" onSubmit={submit}>
          <div className="row-inputs">
            <select
              aria-label="Reading type"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {TYPES.map((option) => (
                <option key={option} value={option}>
                  {option.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              type="datetime-local"
              aria-label="Measured at"
              value={measuredAt}
              onChange={(event) => setMeasuredAt(event.target.value)}
              required
            />
          </div>

          <div className="row-inputs">
            {type === 'blood_pressure' ? (
              <>
                <input
                  placeholder="Systolic"
                  aria-label="Systolic"
                  inputMode="numeric"
                  value={values.systolic}
                  onChange={(event) => setValues({ ...values, systolic: event.target.value })}
                  required
                />
                <input
                  placeholder="Diastolic"
                  aria-label="Diastolic"
                  inputMode="numeric"
                  value={values.diastolic}
                  onChange={(event) => setValues({ ...values, diastolic: event.target.value })}
                  required
                />
              </>
            ) : null}
            {type === 'heart_rate' ? (
              <input
                placeholder="Heart rate"
                aria-label="Heart rate"
                inputMode="numeric"
                value={values.heartRate}
                onChange={(event) => setValues({ ...values, heartRate: event.target.value })}
                required
              />
            ) : null}
            {type === 'weight' ? (
              <input
                placeholder="Weight (kg)"
                aria-label="Weight in kilograms"
                inputMode="decimal"
                value={values.weightKg}
                onChange={(event) => setValues({ ...values, weightKg: event.target.value })}
                required
              />
            ) : null}
            {type === 'spo2' ? (
              <input
                placeholder="SpO2 (%)"
                aria-label="Oxygen saturation in percent"
                inputMode="numeric"
                value={values.spo2}
                onChange={(event) => setValues({ ...values, spo2: event.target.value })}
                required
              />
            ) : null}
            {type === 'glucose' ? (
              <input
                placeholder="Glucose (mg/dL)"
                aria-label="Glucose in milligrams per deciliter"
                inputMode="numeric"
                value={values.glucoseMgDl}
                onChange={(event) => setValues({ ...values, glucoseMgDl: event.target.value })}
                required
              />
            ) : null}
            <button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Add reading'}
            </button>
          </div>
        </form>
      ) : null}

      <ul className="list" aria-busy={loading}>
        {observations.map((observation, index) => {
          const flag = flagFor(observation);
          const previous = observations[index + 1];
          const trend =
            previous && previous.type === observation.type ? ` · prev ${describe(previous)}` : '';
          return (
            <li key={observation.id} className="reading">
              <span>
                {TYPE_LABELS[observation.type] ?? observation.type} · {describe(observation)}
                {flag ? (
                  <>
                    {' '}
                    <span className={`pill ${flag === 'review' ? 'bad' : 'warn'}`}>
                      {flag === 'review' ? 'Review today' : 'Check'}
                    </span>
                  </>
                ) : null}
              </span>
              <span className="muted">
                {new Date(observation.measuredAt).toLocaleString()} · {observation.source}
                {trend}
              </span>
            </li>
          );
        })}
        {loading ? (
          <li className="empty" aria-live="polite">
            <strong>Loading readings…</strong>
          </li>
        ) : null}
        {!loading && observations.length === 0 ? (
          <li className="empty">
            <strong>No readings yet</strong>
            {canCreate ? 'Add the first reading above.' : 'No vitals recorded for this patient.'}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
