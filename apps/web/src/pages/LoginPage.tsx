import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LogIn, UserPlus, UserRoundPlus } from 'lucide-react';
import { Link } from 'react-router';
import { LOGIN_NAME_RE, PASSWORD_LENGTH, ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { CastleTiers } from '../components/CastleTiers.tsx';
import { invite } from '../lib/invite.ts';

const L = ko.login;
const errorText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const codeOf = (err: unknown) => (err instanceof ApiFailure ? err.code : 'generic');

type Field = 'name' | 'password' | 'again';

/**
 * Sign in, or make an account. Switching keeps what was typed; what a new account needs is said before it is asked for. `closed`: new
 * accounts are made with Google only, and this is for whoever has an old one.
 */
function AccountForm({ closed }: { closed: boolean }) {
  const { refreshMe } = useGame();
  const [joining, setJoining] = useState(false);
  const [values, setValues] = useState<Record<Field, string>>({ name: '', password: '', again: '' });
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState<{ code: string; field?: Field } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const refuse = (code: string, field?: Field) => {
    setFault({ code, field });
    if (field) form.current?.querySelector<HTMLInputElement>(`#login-${field}`)?.focus();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = values.name.trim();
    if (!name) return refuse('login_empty', 'name');
    if (joining && !LOGIN_NAME_RE.test(name)) return refuse('login_name_invalid', 'name');
    if (!values.password) return refuse('login_empty', 'password');
    if (joining && values.password.length < PASSWORD_LENGTH.min) return refuse('password_length', 'password');
    if (joining && values.again !== values.password) return refuse('password_mismatch', 'again');
    setBusy(true);
    setFault(null);
    try {
      await (joining ? api.signUp : api.signIn)(name, values.password);
      await refreshMe();
    } catch (err) {
      const code = codeOf(err);
      refuse(code, code === 'login_taken' || code === 'login_name_invalid' ? 'name' : code.startsWith('password_') ? 'password' : undefined);
    } finally {
      setBusy(false);
    }
  };
  const input = (field: Field, label: string, autoComplete: string, hint?: string) => (
    <div className="field">
      <label htmlFor={`login-${field}`}>{label}</label>
      <input
        id={`login-${field}`} name={field} className="input" type={field === 'name' ? 'text' : 'password'} value={values[field]}
        onChange={(e) => { setValues({ ...values, [field]: e.target.value }); setFault(null); }}
        maxLength={field === 'name' ? 20 : PASSWORD_LENGTH.max} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false}
        aria-invalid={fault?.field === field || undefined} aria-describedby={hint ? `login-${field}-hint` : undefined}
      />
      {hint && <span id={`login-${field}-hint`} className="field-hint">{hint}</span>}
    </div>
  );

  return (
    <form className="login-form" ref={form} onSubmit={submit} noValidate aria-label={joining ? L.join : L.signIn}>
      {input('name', L.name, 'username', joining ? L.nameHint : undefined)}
      {input('password', L.password, joining ? 'new-password' : 'current-password', joining ? L.passwordHint(PASSWORD_LENGTH.min) : undefined)}
      {joining && input('again', L.again, 'new-password')}
      {joining && <StatusLine tone="caution">{L.lost}</StatusLine>}
      {fault && <StatusLine tone="danger" role="alert">{errorText(fault.code)}</StatusLine>}
      <Button type="submit" kind={closed ? 'secondary' : 'primary'} icon={joining ? <UserPlus aria-hidden="true" strokeWidth={1.75} /> : <LogIn aria-hidden="true" strokeWidth={1.75} />} busy={busy}>
        {joining ? L.join : L.signIn}
      </Button>
      {closed ? <p className="faint login-note">{L.byNameNote}</p> : <div className="login-switch">
        <span>{joining ? L.known : L.newHere}</span>
        <Button kind="quiet" onClick={() => { setJoining(!joining); setFault(null); }}>{joining ? L.backToSignIn : L.join}</Button>
      </div>}
    </form>
  );
}

/** Local development and QA only: a name is enough (the server has no such route in production). */
function DevLoginForm({ codeRequired, primary }: { codeRequired: boolean; primary: boolean }) {
  const { refreshMe } = useGame();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.devLogin(name.trim(), codeRequired ? code.trim() : undefined);
      await refreshMe();
    } catch (err) {
      setError(errorText(codeOf(err)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="login-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="dev-name">{L.devName}</label>
        <input id="dev-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="off" />
        <span className="field-hint">{L.devNote}</span>
      </div>
      {codeRequired && (
        <div className="field">
          <label htmlFor="dev-code">{L.accessCode}</label>
          <input
            id="dev-code" className="input num" value={code} onChange={(e) => setCode(e.target.value)} maxLength={64}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="dev-code-hint"
          />
          <span id="dev-code-hint" className="field-hint">{L.accessCodeHint}</span>
        </div>
      )}
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      <Button type="submit" kind={primary ? 'primary' : 'secondary'} icon={<LogIn aria-hidden="true" />} busy={busy} disabled={!name.trim() || (codeRequired && !code.trim())}>{L.dev}</Button>
    </form>
  );
}

export function LoginPage() {
  const { me } = useGame();
  const [by, setBy] = useState<string | null>(null);
  useEffect(() => { const code = invite(); if (code) api.inviter(code).then((r) => setBy(r.name), () => undefined); }, []);
  const [googleFailed] = useState(() => new URLSearchParams(location.search).has('error'));
  const own = me?.passwordLoginAvailable ?? false, first = Boolean(me?.googleLoginAvailable && !me.passwordSignUpAvailable);
  return (
    <div className="login">
      <div className="login-panel">
        <CastleTiers />
        <h1 className="login-title title-face">AINCRAD</h1>
        <p className="login-sub">{ko.app.tagline}</p>
        <p className="muted login-lead">{L.lead}</p>
        {by && <p className="login-by"><UserRoundPlus aria-hidden="true" strokeWidth={1.75} />{ko.invite.by(by)}</p>}
        {own && !first && <div className="login-actions"><AccountForm closed={false} /></div>}
        {/* Without accounts of its own the server has to have Google; that it is missing is then worth saying. */}
        {(me?.googleLoginAvailable || !own) && (
          <div className="login-actions">
            {googleFailed && <StatusLine tone="danger" role="alert">{L.googleFailed}</StatusLine>}
            {me?.googleLoginAvailable ? (
              <>
                <a className="btn" data-kind={own && !first ? 'secondary' : 'primary'} data-size="md" href="/api/auth/google/start">
                  <LogIn aria-hidden="true" strokeWidth={1.75} />
                  {first ? L.start : L.google}
                </a>
                {first && <p className="faint login-note">{L.startNote}</p>}
              </>
            ) : (
              <Button kind="primary" disabledReason={L.googleUnavailable}>{L.google}</Button>
            )}
          </div>
        )}
        {own && first && <details className="login-actions login-old"><summary>{L.byName}</summary><AccountForm closed /></details>}
        {me?.devLoginAvailable && (
          <div className="login-actions"><DevLoginForm codeRequired={me.devAccessCodeRequired} primary={!own && !me.googleLoginAvailable} /></div>
        )}
        <p className="faint login-notice">{L.notice} <Link to="/privacy">{ko.privacy.title}</Link></p>
      </div>
    </div>
  );
}
