import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { dueLabel, isOverdue } from '../lib/care';
import type { Patient, Task } from '../types';
import { PageHeader } from './PageHeader';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  tasks: Task[];
  patients: Patient[];
  loading: boolean;
  canWrite: boolean;
  onChanged: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string | null) => void;
}

const TASK_TYPES = ['outreach', 'care_plan_review', 'billing_exception', 'time_reconciliation'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

const patientLabel = (patients: Patient[], patientId: string): string => {
  const patient = patients.find((item) => item.id === patientId);
  return patient ? `${patient.lastName}, ${patient.firstName}` : 'Patient';
};

export function TaskPanel({
  token,
  tasks,
  patients,
  loading,
  canWrite,
  onChanged,
  onSuccess,
  onError,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    patientId: '',
    type: 'outreach',
    title: '',
    priority: 'normal',
    description: '',
    dueDate: '',
  });
  const [statusFilter, setStatusFilter] = useState('all');

  const [noteTaskId, setNoteTaskId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  const effectivePatientId = form.patientId || patients[0]?.id || '';

  const visibleTasks =
    statusFilter === 'all' ? tasks : tasks.filter((task) => task.status === statusFilter);

  const move = async (task: Task, status: string) => {
    setBusyId(task.id);
    onError(null);
    try {
      await api.updateTask(token, task.id, { status });
      onChanged();
      onSuccess(`Task moved to ${status.replace(/_/g, ' ')}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update the task');
    } finally {
      setBusyId(null);
    }
  };

  const addNote = async (task: Task) => {
    if (!noteText.trim()) return;
    setBusyId(task.id);
    onError(null);
    try {
      await api.updateTask(token, task.id, { note: noteText.trim() });
      setNoteTaskId(null);
      setNoteText('');
      onChanged();
      onSuccess('Handoff note added.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not add handoff note');
    } finally {
      setBusyId(null);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!effectivePatientId) return;
    setCreating(true);
    onError(null);
    try {
      await api.createTask(token, {
        patientId: effectivePatientId,
        type: form.type,
        title: form.title.trim(),
        priority: form.priority,
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        ...(form.dueDate ? { dueAt: new Date(form.dueDate).toISOString() } : {}),
      });
      setForm({ ...form, title: '', description: '', dueDate: '' });
      setShowCreate(false);
      onChanged();
      onSuccess('Task added to the work queue.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create task');
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="card">
      <PageHeader
        title="Work queue"
        meta={
          <span className="count">
            {visibleTasks.length}
            {statusFilter !== 'all' ? ` of ${tasks.length}` : ''} tasks
          </span>
        }
      >
        <select
          aria-label="Filter tasks by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="blocked">Blocked</option>
          <option value="done">Done</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {canWrite && patients.length > 0 ? (
          <button
            type="button"
            className="ghost small"
            onClick={() => setShowCreate((value) => !value)}
          >
            {showCreate ? 'Close' : '+ New task'}
          </button>
        ) : null}
      </PageHeader>

      {showCreate && canWrite ? (
        <form className="stack" onSubmit={create}>
          <h3>New task</h3>
          <div className="row-inputs">
            <select
              aria-label="Task patient"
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
              aria-label="Task type"
              value={form.type}
              onChange={(event) => setForm({ ...form, type: event.target.value })}
            >
              {TASK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="row-inputs">
            <input
              placeholder="Task title"
              aria-label="Task title"
              minLength={3}
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              required
            />
            <select
              aria-label="Task priority"
              value={form.priority}
              onChange={(event) => setForm({ ...form, priority: event.target.value })}
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          </div>
          <div className="row-inputs">
            <input
              type="date"
              aria-label="Due date (optional)"
              value={form.dueDate}
              onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
            />
            <input
              placeholder="Description (optional)"
              aria-label="Task description"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
            <button type="submit" disabled={creating || !effectivePatientId}>
              {creating ? 'Creating…' : 'Create task'}
            </button>
          </div>
        </form>
      ) : null}

      <ul className="list">
        {visibleTasks.map((task) => (
          <li key={task.id} className="task">
            <div>
              <strong>{task.title}</strong>
              <p className="muted">
                <span>{patientLabel(patients, task.patientId)}</span>
                <span>·</span>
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
              {task.description ? <p>{task.description}</p> : null}
              {task.notes.length > 0 ? (
                <ul className="notes">
                  {task.notes.map((note, index) => (
                    <li key={`${task.id}-note-${index}`}>
                      {note.body} · {new Date(note.at).toLocaleString()}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {canWrite ? (
              <div className="actions">
                {task.status === 'open' ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busyId === task.id}
                    onClick={() => void move(task, 'in_progress')}
                  >
                    Start
                  </button>
                ) : null}
                {task.status === 'blocked' ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busyId === task.id}
                    onClick={() => void move(task, 'in_progress')}
                  >
                    Resume
                  </button>
                ) : null}
                {task.status === 'in_progress' ? (
                  <button
                    type="button"
                    className="small"
                    disabled={busyId === task.id}
                    onClick={() => void move(task, 'done')}
                  >
                    Complete
                  </button>
                ) : null}
                {task.status === 'open' || task.status === 'in_progress' ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busyId === task.id}
                    onClick={() => void move(task, 'blocked')}
                  >
                    Block
                  </button>
                ) : null}
                {task.status !== 'done' && task.status !== 'cancelled' ? (
                  <button
                    type="button"
                    className="danger small"
                    disabled={busyId === task.id}
                    onClick={() => void move(task, 'cancelled')}
                  >
                    Cancel
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ghost small"
                  disabled={busyId === task.id}
                  onClick={() => {
                    setNoteTaskId(noteTaskId === task.id ? null : task.id);
                    setNoteText('');
                  }}
                >
                  Add note
                </button>
              </div>
            ) : null}

            {canWrite && noteTaskId === task.id ? (
              <div className="row-inputs">
                <input
                  placeholder="Append handoff note"
                  aria-label="Handoff note"
                  value={noteText}
                  onChange={(event) => setNoteText(event.target.value)}
                />
                <button
                  type="button"
                  disabled={busyId === task.id || noteText.trim().length === 0}
                  onClick={() => void addNote(task)}
                >
                  Save note
                </button>
              </div>
            ) : null}
          </li>
        ))}
        {loading && tasks.length === 0 ? (
          <li className="empty" aria-live="polite">
            <strong>Loading tasks…</strong>
          </li>
        ) : null}
        {!loading && tasks.length === 0 ? (
          <li className="empty">
            <strong>Queue is empty</strong>
            New tasks from the care team show up here.
          </li>
        ) : null}
        {statusFilter !== 'all' && visibleTasks.length === 0 ? (
          <li className="empty">
            <strong>No {statusFilter.replace(/_/g, ' ')} tasks</strong>
            Try another status filter.
          </li>
        ) : null}
      </ul>
    </section>
  );
}
