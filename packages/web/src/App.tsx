import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { LoginPanel } from './components/LoginPanel';
import { PatientPanel } from './components/PatientPanel';
import { TaskPanel } from './components/TaskPanel';
import { VitalsPanel } from './components/VitalsPanel';
import type { Patient, Session, Task } from './types';

const SESSION_KEY = 'care-crm-session';

const readSession = (): Session | null => {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
};

export function App() {
  const [session, setSession] = useState<Session | null>(readSession);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;

  const refresh = useCallback(async (active: Session) => {
    try {
      const [patientPage, taskPage] = await Promise.all([
        api.listPatients(active.token),
        api.listTasks(active.token),
      ]);
      setPatients(patientPage.data);
      setTasks(taskPage.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load data');
    }
  }, []);

  useEffect(() => {
    if (session) void refresh(session);
  }, [session, refresh]);

  const handleLogin = (next: Session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
  };

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setPatients([]);
    setTasks([]);
    setSelectedPatientId(null);
  };

  if (!session) return <LoginPanel onLogin={handleLogin} />;

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <h1>Care CRM</h1>
          <p className="muted">
            {session.user.displayName} · {session.user.tenantSlug} · {session.user.roles.join(', ')}
          </p>
        </div>
        <button type="button" className="ghost" onClick={handleLogout}>
          Sign out
        </button>
      </header>

      {error ? <p className="banner error">{error}</p> : null}

      <main className="grid">
        <PatientPanel
          token={session.token}
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelect={setSelectedPatientId}
          onChanged={() => void refresh(session)}
          onError={setError}
        />
        <VitalsPanel token={session.token} patient={selectedPatient} onError={setError} />
        <TaskPanel
          token={session.token}
          tasks={tasks}
          onChanged={() => void refresh(session)}
          onError={setError}
        />
      </main>
    </div>
  );
}
