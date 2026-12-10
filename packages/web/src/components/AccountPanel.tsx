import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { PageHeader } from './PageHeader';

interface Props {
  token: string;
  onSuccess: (message: string) => void;
  onError: (message: string | null) => void;
}

const ALL_ROLES = ['org_admin', 'care_coordinator', 'clinician', 'billing', 'auditor'];

/** Org-admin-only account provisioning. The server assigns scopes from roles. */
export function AccountPanel({ token, onSuccess, onError }: Props) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [roles, setRoles] = useState<string[]>(['care_coordinator']);
  const [busy, setBusy] = useState(false);

  const toggleRole = (role: string) => {
    setRoles((current) =>
      current.includes(role) ? current.filter((item) => item !== role) : [...current, role],
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    onError(null);
    try {
      const created = await api.createUser(token, {
        email: email.trim(),
        displayName: displayName.trim(),
        password,
        roles,
      });
      setEmail('');
      setDisplayName('');
      setPassword('');
      onSuccess(`Account created for ${created.data.email}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create the account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <PageHeader title="Accounts" />
      <p className="hint">
        Only org_admin can create accounts. Access scopes are assigned automatically from the roles
        you pick. New users sign in with a code sent to their email — no authenticator app is set up
        yet.
      </p>
      <form className="stack" onSubmit={submit}>
        <div className="row-inputs">
          <input
            type="email"
            placeholder="Email"
            aria-label="New user email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <input
            placeholder="Display name"
            aria-label="New user display name"
            autoComplete="off"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </div>
        <div className="row-inputs">
          <input
            type="password"
            placeholder="Temporary password (12+ characters)"
            aria-label="New user password"
            autoComplete="new-password"
            minLength={12}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        <fieldset className="role-picker">
          <legend>Roles</legend>
          {ALL_ROLES.map((role) => (
            <label key={role} className="role-option">
              <input
                type="checkbox"
                checked={roles.includes(role)}
                onChange={() => toggleRole(role)}
              />
              {role.replace(/_/g, ' ')}
            </label>
          ))}
        </fieldset>
        <div className="row-inputs">
          <button type="submit" disabled={busy || roles.length === 0}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
        </div>
      </form>
    </section>
  );
}
