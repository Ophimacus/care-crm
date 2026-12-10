import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { AuditLogEntry } from '../types';
import { PageHeader } from './PageHeader';
import { StatusPill } from './StatusPill';

interface Props {
  token: string;
  onError: (message: string | null) => void;
}

const RESOURCE_TYPES = [
  'patient',
  'observation',
  'task',
  'time_entry',
  'user',
  'tenant',
  'session',
  'webhook',
];

export function AuditLogPanel({ token, onError }: Props) {
  const [resourceType, setResourceType] = useState('all');
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const page = await api.listAuditLogs(
        token,
        resourceType === 'all' ? undefined : resourceType,
      );
      setEntries(page.data);
      setTotal(page.meta.total);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load the audit log');
    } finally {
      setLoading(false);
    }
  }, [token, resourceType, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="card">
      <PageHeader title="Audit log">
        <select
          aria-label="Filter audit records by record type"
          value={resourceType}
          onChange={(event) => setResourceType(event.target.value)}
        >
          <option value="all">All records</option>
          {RESOURCE_TYPES.map((type) => (
            <option key={type} value={type}>
              {type.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <button type="button" className="ghost" onClick={() => void load()}>
          Refresh
        </button>
      </PageHeader>

      <p className="count" aria-live="polite">
        {total} records · newest first · field names only
      </p>

      <ul className="list" aria-busy={loading}>
        {entries.map((entry) => (
          <li key={entry.id} className="entry">
            <div>
              <strong>
                {entry.action} · {entry.resourceType.replace('_', ' ')}
              </strong>
              <p className="muted">
                <span>{new Date(entry.at).toLocaleString()}</span>
                <StatusPill value={entry.outcome} />
                <span>·</span>
                <span>{entry.actorRoles.length > 0 ? entry.actorRoles.join(', ') : 'system'}</span>
              </p>
              <p className="muted">
                fields: {entry.changedFields.length > 0 ? entry.changedFields.join(', ') : 'none'}
                {entry.resourceId ? ` · record ${entry.resourceId.slice(0, 8)}` : ''}
                {entry.entryHash ? ` · hash ${entry.entryHash.slice(0, 8)}` : ''}
                {entry.requestId ? ` · request ${entry.requestId.slice(0, 8)}` : ''}
              </p>
            </div>
          </li>
        ))}
        {loading ? (
          <li className="empty">
            <strong>Loading records…</strong>
          </li>
        ) : null}
        {!loading && entries.length === 0 ? (
          <li className="empty">
            <strong>No records in this view</strong>
            Every patient read and every change is logged. Try All records.
          </li>
        ) : null}
      </ul>
    </section>
  );
}
