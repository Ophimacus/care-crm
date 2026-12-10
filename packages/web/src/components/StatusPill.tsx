type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';

const TONES: Record<string, Tone> = {
  active: 'ok',
  enrolled: 'ok',
  approved: 'ok',
  done: 'ok',
  success: 'ok',
  discharged: 'neutral',
  cancelled: 'neutral',
  draft: 'neutral',
  open: 'neutral',
  submitted: 'info',
  in_progress: 'info',
  paused: 'warn',
  pending: 'warn',
  blocked: 'warn',
  on_hold: 'warn',
  rejected: 'bad',
  failed: 'bad',
  denied: 'bad',
  error: 'bad',
  urgent: 'bad',
  high: 'warn',
  critical: 'bad',
  low: 'warn',
  recorded: 'ok',
  no_consent: 'warn',
};

/** A short, quiet label for a state value. Text only, no animation. */
export function StatusPill({ value }: { value: string }) {
  const tone = TONES[value] ?? 'neutral';
  return <span className={`pill ${tone}`}>{value.replace(/_/g, ' ')}</span>;
}
