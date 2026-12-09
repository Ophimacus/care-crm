import { useCallback, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api';
import { AuditLogPanel } from './components/AuditLogPanel';
import { LoginPanel } from './components/LoginPanel';
import { PatientPanel } from './components/PatientPanel';
import { TaskPanel } from './components/TaskPanel';
import { TimeEntryPanel } from './components/TimeEntryPanel';
import { VitalsPanel } from './components/VitalsPanel';
import type { Patient, Session, Task } from './types';

const SESSION_KEY = 'care-crm-session';

const REVIEW_ROLES = ['org_admin', 'billing'];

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
  const [notice, setNotice] = useState<string | null>(null);

  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;

  const canReadTimeEntries = Boolean(session?.user.scopes.includes('user/TimeEntry.rs'));
  const canReviewTimeEntries = Boolean(
    session?.user.roles.some((role) => REVIEW_ROLES.includes(role)),
  );
  const canReadAuditLogs = Boolean(session?.user.scopes.includes('user/AuditLog.rs'));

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

  // An expired token sends the user back to the sign-in screen with a short note.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      sessionStorage.removeItem(SESSION_KEY);
      setSession(null);
      setPatients([]);
      setTasks([]);
      setSelectedPatientId(null);
      setError(null);
      setNotice('Your session ended. Sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const handleLogin = (next: Session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    setError(null);
    setNotice(null);
  };

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setPatients([]);
    setTasks([]);
    setSelectedPatientId(null);
    setError(null);
    setNotice(null);
  };

  if (!session) return <LoginPanel onLogin={handleLogin} notice={notice} />;

  return (
    <div className="shell">
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>

      <header className="topbar">
        <div className="brand">
          <h1>Care CRM</h1>
          <p>{session.user.displayName}</p>
        </div>
        <div className="identity">
          <span className="chip">{session.user.tenantSlug}</span>
          {session.user.roles.map((role) => (
            <span key={role} className="chip">
              {role.replace(/_/g, ' ')}
            </span>
          ))}
          <button type="button" className="ghost" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </header>

      {error ? (
        <div className="banner error" role="alert">
          <p>{error}</p>
          <button type="button" className="ghost small" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <main className="grid" id="workspace">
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
        {canReadTimeEntries ? (
          <TimeEntryPanel
            token={session.token}
            patients={patients}
            canReview={canReviewTimeEntries}
            onError={setError}
          />
        ) : null}
        {canReadAuditLogs ? <AuditLogPanel token={session.token} onError={setError} /> : null}
      </main>
    </div>
  );
}
