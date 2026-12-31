import { CheckCircle2, KeyRound, Link2, LogOut } from 'lucide-react';
import { Link, useLocation, useOutletContext } from 'react-router';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { InvitePlate } from '../components/game/InvitePlate.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const A = ko.account;
/** what the way back from Google says of the try (routes/auth.ts) */
const SAID: Record<string, { tone: 'success' | 'danger'; text: string }> = {
  linked: { tone: 'success', text: A.linked }, taken: { tone: 'danger', text: A.taken }, already: { tone: 'danger', text: A.already },
  failed: { tone: 'danger', text: ko.login.googleFailed },
};

/** The ways into this account, and the way out. An account made with a name and a password can be tied to Google here and keeps everything. */
export function AccountPage() {
  const { logout } = useOutletContext<{ logout: () => Promise<void> }>();
  const { me } = useGame(), { search } = useLocation();
  const said = SAID[new URLSearchParams(search).get('google') ?? ''], ways = me?.account?.ways ?? [];
  return (
    <div className="page-grid account">
      <Plate title={A.title} id="account" headingLevel="h1">
        {said && <StatusLine tone={said.tone} role={said.tone === 'danger' ? 'alert' : 'status'}>{said.text}</StatusLine>}
        {ways.length > 0 && <ul className="account-ways" aria-label={A.ways}>
          {ways.includes('google') && <li><CheckCircle2 aria-hidden="true" strokeWidth={1.75} /><span>{A.google}</span></li>}
          {ways.includes('password') && <li><KeyRound aria-hidden="true" strokeWidth={1.75} /><span>{A.password}</span></li>}
        </ul>}
        {!ways.includes('google') && (me?.googleLoginAvailable ? (
          <>
            <p className="muted">{A.why}</p>
            <div><a className="btn" data-kind="primary" data-size="md" href="/api/auth/google/start?link=1"><Link2 aria-hidden="true" strokeWidth={1.75} />{A.link}</a></div>
          </>
        ) : ways.includes('password') && <p className="faint">{ko.login.lost}</p>)}
        <p className="faint">{ways.includes('google') || me?.googleLoginAvailable ? `${A.kept} ` : ''}{A.noted} <Link to="/privacy">{ko.privacy.title}</Link></p>
        <p className="faint account-number">{A.number} <span className="num">{me?.account?.id}</span></p>
        <div className="activity-actions">{me?.account?.role === 'admin' && <Link className="btn" data-kind="secondary" data-size="md" to="/report">{A.report}</Link>}<Button kind="quiet" icon={<LogOut aria-hidden="true" strokeWidth={1.75} />} onClick={() => void logout()}>{ko.nav.logout}</Button></div>
      </Plate>
      <InvitePlate />
    </div>
  );
}
