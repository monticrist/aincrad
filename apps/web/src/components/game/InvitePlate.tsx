import { useEffect, useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import { ko, type InviteView } from '@aincrad/shared';
import { api, ApiFailure } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/EmptyState.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const I = ko.invite;

/** One's own link to give to somebody, and who has come by it. */
export function InvitePlate() {
  const [view, setView] = useState<InviteView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const load = () => { setError(null); api.invites().then(setView, (e) => setError(e instanceof ApiFailure ? e.code : 'generic')); };
  useEffect(load, []);
  const link = view && `${location.origin}/i/${view.code}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link!); setCopied('yes'); } catch { setCopied('no'); }
  };
  return (
    <Plate title={I.title} id="invite">
      {error ? <StatusLine tone="danger" role="alert">{(ko.errors as Record<string, string>)[error] ?? ko.errors.generic} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine>
        : !view ? <Skeleton rows={3} /> : (
          <>
            <p className="muted">{I.lead}</p>
            <div className="field">
              <label htmlFor="invite-link">{I.link}</label>
              <input id="invite-link" className="input num" readOnly value={link!} onFocus={(e) => e.currentTarget.select()} />
            </div>
            <div className="activity-actions">
              <Button icon={<Copy aria-hidden="true" strokeWidth={1.75} />} onClick={() => void copy()}>{I.copy}</Button>
              {'share' in navigator && (
                <Button kind="quiet" icon={<Share2 aria-hidden="true" strokeWidth={1.75} />} onClick={() => void navigator.share({ title: 'AINCRAD', text: I.words, url: link! }).catch(() => undefined)}>{I.share}</Button>
              )}
            </div>
            {copied && <StatusLine tone={copied === 'yes' ? 'success' : 'caution'} role="status">{copied === 'yes' ? I.copied : I.byHand}</StatusLine>}
            <h3 className="invite-head">{I.came(view.came.length)}</h3>
            {view.came.length === 0 ? <p className="faint">{I.nobody}</p>
              : <ul className="invite-came">{view.came.map((c) => <li key={c.name}><span className="title-face">{c.name}</span> <span className="num faint">{c.alive ? `Lv ${c.level}` : I.dead(c.level)}</span></li>)}</ul>}
          </>
        )}
    </Plate>
  );
}
