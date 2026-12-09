import { useState } from 'react';
import { api } from '../api';
import type { Task } from '../types';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  tasks: Task[];
  onChanged: () => void;
  onError: (message: string | null) => void;
}

export function TaskPanel({ token, tasks, onChanged, onError }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const move = async (task: Task, status: string) => {
    setBusyId(task.id);
    onError(null);
    try {
      await api.updateTask(token, task.id, { status });
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update the task');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="card">
      <div className="panel-head">
        <h2>Work queue</h2>
        <span className="count">{tasks.length} tasks</span>
      </div>
      <ul className="list">
        {tasks.map((task) => (
          <li key={task.id} className="task">
            <div>
              <strong>{task.title}</strong>
              <p className="muted">
                <span>{task.type.replace(/_/g, ' ')}</span>
                <span>·</span>
                <span>{task.priority} priority</span>
                <StatusPill value={task.status} />
                {task.dueAt ? <span>· due {new Date(task.dueAt).toLocaleDateString()}</span> : null}
              </p>
              {task.description ? <p>{task.description}</p> : null}
            </div>
            <div className="actions">
              {task.status === 'open' ? (
                <button
                  type="button"
                  className="ghost"
                  disabled={busyId === task.id}
                  onClick={() => void move(task, 'in_progress')}
                >
                  Start
                </button>
              ) : null}
              {task.status === 'in_progress' || task.status === 'blocked' ? (
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => void move(task, 'done')}
                >
                  Complete
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {tasks.length === 0 ? (
          <li className="empty">
            <strong>Queue is empty</strong>
            New tasks from the care team show up here.
          </li>
        ) : null}
      </ul>
    </section>
  );
}
