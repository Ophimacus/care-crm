import { useState, type FormEvent } from 'react';
import { api, type LoginPayload } from '../api';
import type { Session } from '../types';

interface Props {
  onLogin: (session: Session) => void;
  notice?: string | null;
}

export function LoginPanel({ onLogin, notice }: Props) {
  const [tenantSlug, setTenantSlug] = useState('demo-clinic');
  const [email, setEmail] = useState('coordinator@demo-clinic.test');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const requestCode = async () => {
    setSending(true);
    setError(null);
    try {
      await api.requestEmailOtp({ tenantSlug, email });
      setSentTo(email);
    } catch (err) {
      setSentTo(null);
      setError(err instanceof Error ? err.message : 'Could not send the code');
    } finally {
      setSending(false);
    }
  };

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
        <div>
          <h1>Care CRM</h1>
          <p className="muted">Care coordination workspace. MFA is required.</p>
        </div>

        <label>
          Practice
          <input
            value={tenantSlug}
            autoComplete="organization"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setTenantSlug(event.target.value)}
            required
          />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
            minLength={12}
            required
          />
        </label>
        <label>
          6-digit code
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            value={mfaCode}
            onChange={(event) => setMfaCode(event.target.value)}
            placeholder="123456"
            aria-describedby="mfa-hint"
          />
        </label>
        <p className="hint" id="mfa-hint">
          Code from your authenticator app.
        </p>

        <button
          type="button"
          className="ghost"
          onClick={() => void requestCode()}
          disabled={sending || busy || !email.trim() || !tenantSlug.trim()}
        >
          {sending ? 'Sending…' : sentTo ? 'Send another code' : 'Email me a code'}
        </button>

        {sentTo ? (
          <p className="banner notice" role="status">
            If {sentTo} has an account, a code is on its way. It expires in 10 minutes.
          </p>
        ) : null}

        {notice ? (
          <p className="banner notice" role="status">
            {notice}
          </p>
        ) : null}

        {error ? (
          <p className="banner error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
