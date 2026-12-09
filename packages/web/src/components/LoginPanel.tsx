import { useState, type FormEvent } from 'react';
import { api, type LoginPayload } from '../api';
import type { Session } from '../types';

interface Props {
  onLogin: (session: Session) => void;
}

export function LoginPanel({ onLogin }: Props) {
  const [tenantSlug, setTenantSlug] = useState('demo-clinic');
  const [email, setEmail] = useState('coordinator@demo-clinic.test');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: LoginPayload = { tenantSlug, email, password };
      if (mfaCode.trim()) payload.mfaCode = mfaCode.trim();
      onLogin(await api.login(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <h1>Care CRM</h1>
        <p className="muted">Care coordination workspace. MFA is required.</p>

        <label>
          Practice
          <input
            value={tenantSlug}
            onChange={(event) => setTenantSlug(event.target.value)}
            required
          />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={12}
            required
          />
        </label>
        <label>
          6-digit code
          <input
            inputMode="numeric"
            pattern="\d{6}"
            value={mfaCode}
            onChange={(event) => setMfaCode(event.target.value)}
            placeholder="123456"
          />
        </label>

        {error ? <p className="banner error">{error}</p> : null}

        <button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
