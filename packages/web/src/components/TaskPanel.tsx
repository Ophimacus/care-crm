import { useState } from 'react';
import { api } from '../api';
import type { Task } from '../types';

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
      <h2>Work queue</h2>
      <ul className="list">
        {tasks.map((task) => (
          <li key={task.id} className="task">
            <div>
              <strong>{task.title}</strong>
              <p className="muted">
                {task.type.replace('_', ' ')} · {task.priority} · {task.status}
                {task.dueAt ? ` · due ${new Date(task.dueAt).toLocaleDateString()}` : ''}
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
        {tasks.length === 0 ? <li className="muted">No open tasks.</li> : null}
      </ul>
    </section>
  );
}
