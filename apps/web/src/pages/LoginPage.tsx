import { useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { CastleTiers } from '../components/CastleTiers.tsx';

export function LoginPage() {
  const { me, refreshMe } = useGame();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(new URLSearchParams(location.search).get('error') ? 'Google 로그인에 실패했습니다. 다시 시도하세요.' : null);

  const devLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.devLogin(name.trim());
      await refreshMe();
    } catch {
      setError(ko.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <CastleTiers />
      <div className="login-panel">
        <h1 className="login-title title-face">AINCRAD</h1>
        <p className="login-sub">{ko.app.tagline}</p>
        <p className="muted login-lead">{ko.login.lead}</p>
        <div className="login-actions">
          {me?.googleLoginAvailable ? (
            <a className="btn" data-kind="primary" href="/api/auth/google/start">
              <LogIn aria-hidden="true" strokeWidth={1.75} />
              {ko.login.google}
            </a>
          ) : (
            <Button kind="primary" disabledReason={ko.login.googleUnavailable}>{ko.login.google}</Button>
          )}
          {me?.devLoginAvailable && (
            <form className="login-dev" onSubmit={devLogin}>
              <div className="field">
                <label htmlFor="dev-name">{ko.login.devName}</label>
                <input id="dev-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="off" />
                <span className="field-hint">{ko.login.devNote}</span>
              </div>
              <Button type="submit" busy={busy} disabled={!name.trim()}>{ko.login.dev}</Button>
            </form>
          )}
        </div>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
        <p className="faint login-notice">{ko.login.notice}</p>
      </div>
    </div>
  );
}
