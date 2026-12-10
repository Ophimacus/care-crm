import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setSessionHandlers, setUnauthorizedHandler } from './api';
import { AccountPanel } from './components/AccountPanel';
import { AuditLogPanel } from './components/AuditLogPanel';
import { LoginPanel } from './components/LoginPanel';
import { PatientPanel } from './components/PatientPanel';
import { TaskPanel } from './components/TaskPanel';
import { TimeEntryPanel } from './components/TimeEntryPanel';
import { TodayPanel } from './components/TodayPanel';
import { VitalsPanel } from './components/VitalsPanel';
import { isOverdue } from './lib/care';
import type { Patient, Session, Task } from './types';

const SESSION_KEY = 'care-crm-session';

const PATIENT_CREATE_ROLES = ['org_admin', 'care_coordinator'];
const PATIENT_UPDATE_ROLES = ['org_admin', 'care_coordinator', 'clinician'];
const OBS_CREATE_ROLES = ['org_admin', 'care_coordinator', 'clinician'];
const TASK_WRITE_ROLES = ['org_admin', 'care_coordinator', 'clinician', 'billing'];
const TIME_CREATE_ROLES = ['org_admin', 'care_coordinator', 'clinician'];
const TIME_REVIEW_ROLES = ['org_admin', 'billing'];

type View = 'today' | 'patients' | 'vitals' | 'tasks' | 'time' | 'audit' | 'accounts';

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
  const sessionRef = useRef<Session | null>(session);
  sessionRef.current = session;

  const [patients, setPatients] = useState<Patient[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>('today');

  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;

  const scopes = session?.user.scopes ?? [];
  const roles = session?.user.roles ?? [];
  const hasRole = (allowed: string[]) => roles.some((role) => allowed.includes(role));

  const canReadPatients = scopes.includes('patient/Patient.rs');
  const canCreatePatients = scopes.includes('patient/Patient.c') && hasRole(PATIENT_CREATE_ROLES);
  const canUpdatePatients = scopes.includes('patient/Patient.u') && hasRole(PATIENT_UPDATE_ROLES);
  const canArchivePatients = scopes.includes('patient/Patient.u') && roles.includes('org_admin');
  const canReadObservations = scopes.includes('patient/Observation.rs');
  const canCreateObservations =
    scopes.includes('patient/Observation.c') && hasRole(OBS_CREATE_ROLES);
  const canReadTasks = scopes.includes('user/Task.rs');
  const canWriteTasks = scopes.includes('user/Task.write') && hasRole(TASK_WRITE_ROLES);
  const canReadTimeEntries = scopes.includes('user/TimeEntry.rs');
  const canCreateTimeEntries =
    scopes.includes('user/TimeEntry.write') && hasRole(TIME_CREATE_ROLES);
  const canReviewTimeEntries =
    scopes.includes('user/TimeEntry.write') && hasRole(TIME_REVIEW_ROLES);
  const canReadAuditLogs = scopes.includes('user/AuditLog.rs');
  const canManageUsers = roles.includes('org_admin');

  const overdueCount = tasks.filter((task) => isOverdue(task)).length;

  const navItems: Array<{ view: View; label: string; badge?: number; visible: boolean }> = [
    { view: 'today', label: 'Today', badge: overdueCount || undefined, visible: true },
    { view: 'patients', label: 'Patients', visible: canReadPatients },
    { view: 'vitals', label: 'Vitals', visible: canReadObservations },
    { view: 'tasks', label: 'Tasks', visible: canReadTasks },
    { view: 'time', label: 'Time entries', visible: canReadTimeEntries },
    { view: 'audit', label: 'Audit log', visible: canReadAuditLogs },
    { view: 'accounts', label: 'Accounts', visible: canManageUsers },
  ];

  const activeView = navItems.find((item) => item.view === view && item.visible)
    ? view
    : (navItems.find((item) => item.visible)?.view ?? 'today');

  const navGroups = [
    { label: 'Workspace', views: ['today', 'patients', 'vitals', 'tasks'] as View[] },
    { label: 'Operations', views: ['time'] as View[] },
    { label: 'Governance', views: ['accounts', 'audit'] as View[] },
  ]
    .map((group) => ({
      ...group,
      items: navItems.filter((item) => item.visible && group.views.includes(item.view)),
    }))
    .filter((group) => group.items.length > 0);

  const notifyError = useCallback((message: string | null) => {
    setError(message);
    if (message) setSuccess(null);
  }, []);

  const notifySuccess = useCallback((message: string) => {
    setSuccess(message);
    setError(null);
  }, []);

  const refresh = useCallback(async (active: Session) => {
    const userScopes = active.user.scopes;
    setLoadingData(true);
    try {
      const [patientPage, taskPage] = await Promise.all([
        userScopes.includes('patient/Patient.rs')
          ? api.listPatients(active.token)
          : Promise.resolve({ data: [] as Patient[] }),
        userScopes.includes('user/Task.rs')
          ? api.listTasks(active.token)
          : Promise.resolve({ data: [] as Task[] }),
      ]);
      setPatients(patientPage.data);
      setTasks(taskPage.data);
      setSelectedPatientId((current) =>
        current && patientPage.data.some((patient) => patient.id === current) ? current : null,
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load data');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (session) void refresh(session);
  }, [session, refresh]);

  // Register token refresh and 401 expiry handlers.
  useEffect(() => {
    setSessionHandlers(
      () => sessionRef.current,
      (next) => {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
        setSession(next);
      },
    );
    setUnauthorizedHandler(() => {
      sessionStorage.removeItem(SESSION_KEY);
      setSession(null);
      setPatients([]);
      setTasks([]);
      setSelectedPatientId(null);
      setError(null);
      setSuccess(null);
      setNotice('Your session ended. Sign in again.');
    });
    return () => {
      setSessionHandlers(null, null);
      setUnauthorizedHandler(null);
    };
  }, []);

  const handleLogin = (next: Session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    setError(null);
    setSuccess(null);
    setNotice(null);
  };

  const handleLogout = () => {
    const refreshToken = session?.refreshToken;
    if (refreshToken) void api.logout(refreshToken).catch(() => undefined);
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setPatients([]);
    setTasks([]);
    setSelectedPatientId(null);
    setError(null);
    setSuccess(null);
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

      {success ? (
        <div className="banner success" role="status">
          <p>{success}</p>
          <button type="button" className="ghost small" onClick={() => setSuccess(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="layout">
        <nav className="rail" aria-label="Workspace">
          {navGroups.map((group) => (
            <div key={group.label} className="rail-group">
              <span className="rail-group-label">{group.label}</span>
              {group.items.map((item) => (
                <button
                  key={item.view}
                  type="button"
                  className={item.view === activeView ? 'rail-item active' : 'rail-item'}
                  aria-current={item.view === activeView ? 'page' : undefined}
                  aria-label={
                    item.view === 'today' && item.badge
                      ? `Today, ${item.badge} overdue ${item.badge === 1 ? 'task' : 'tasks'}`
                      : undefined
                  }
                  onClick={() => setView(item.view)}
                >
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="rail-badge" aria-hidden="true">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <main id="workspace" className="workspace">
          {activeView === 'today' ? (
            <TodayPanel
              token={session.token}
              patients={patients}
              tasks={tasks}
              canReadTimeEntries={canReadTimeEntries}
              canSelectPatient={canReadObservations}
              onSelectPatient={setSelectedPatientId}
              onOpenView={setView}
              onError={notifyError}
            />
          ) : null}
          {activeView === 'patients' && canReadPatients ? (
            <PatientPanel
              token={session.token}
              patients={patients}
              tasks={tasks}
              loading={loadingData}
              selectedPatientId={selectedPatientId}
              canCreate={canCreatePatients}
              canUpdate={canUpdatePatients}
              canArchive={canArchivePatients}
              onSelect={setSelectedPatientId}
              onChanged={() => void refresh(session)}
              onSuccess={notifySuccess}
              onError={notifyError}
            />
          ) : null}
          {activeView === 'vitals' && canReadObservations ? (
            <VitalsPanel
              token={session.token}
              patient={selectedPatient}
              canCreate={canCreateObservations}
              onSuccess={notifySuccess}
              onError={notifyError}
            />
          ) : null}
          {activeView === 'tasks' && canReadTasks ? (
            <TaskPanel
              token={session.token}
              tasks={tasks}
              patients={patients}
              loading={loadingData}
              canWrite={canWriteTasks}
              onChanged={() => void refresh(session)}
              onSuccess={notifySuccess}
              onError={notifyError}
            />
          ) : null}
          {activeView === 'time' && canReadTimeEntries ? (
            <TimeEntryPanel
              token={session.token}
              patients={patients}
              canCreate={canCreateTimeEntries}
              canReview={canReviewTimeEntries}
              onSuccess={notifySuccess}
              onError={notifyError}
            />
          ) : null}
          {activeView === 'audit' && canReadAuditLogs ? (
            <AuditLogPanel token={session.token} onError={notifyError} />
          ) : null}
          {activeView === 'accounts' && canManageUsers ? (
            <AccountPanel token={session.token} onSuccess={notifySuccess} onError={notifyError} />
          ) : null}
        </main>
      </div>
    </div>
  );
}
