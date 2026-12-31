import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PARTY_ENTRIES, PARTY_PURPOSES, ROLE_IDS, ko, type PartyEntry, type PartyPurpose, type PartyResponse, type PartyView, type RoleId } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { api } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Folds } from '../ui/Folds.tsx';
import { MoreList } from '../ui/MoreList.tsx';
import { Plate } from '../ui/Plate.tsx';

/** People finding each other (A57): parties to join, who asks to come in, whom to invite. */

const P = ko.party;
const W = P.people;
const floorN = ko.character.floorN;
/** People take a line or two each, and some of them wait for an answer: more of them stand there than of parties. */
const PEOPLE = { few: 5, unit: W.personUnit };

/** Sends one intent of the page; says whether it went through. */
export type Act = (key: string, send: () => Promise<PartyResponse>, done: string) => Promise<boolean>;

export function RolePicker({ value, onChange, name, label = P.myRole }: { value: RoleId; onChange: (r: RoleId) => void; name: string; label?: string }) {
  return (
    <div className="segmented tac-opts" role="radiogroup" aria-label={label} style={{ '--n': 3 } as React.CSSProperties}>
      {ROLE_IDS.map((r) => (
        <label key={r} className="segmented-opt" data-on={value === r ? '' : undefined}>
          <input type="radio" name={name} value={r} checked={value === r} onChange={() => onChange(r)} />
          {P.roles[r]}
        </label>
      ))}
    </div>
  );
}

function Pick<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  return (
    <label><span>{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value as V)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </label>
  );
}
const PURPOSES = PARTY_PURPOSES.map((id) => [id, W.purpose[id]] as const);
const ENTRIES = PARTY_ENTRIES.map((id) => [id, W.entry[id]] as const);
export const PurposePick = (x: { value: PartyPurpose; onChange: (v: PartyPurpose) => void }) => <Pick label={W.purposeLabel} options={PURPOSES} {...x} />;
export const EntryPick = (x: { value: PartyEntry; onChange: (v: PartyEntry) => void }) => <Pick label={W.entryLabel} options={ENTRIES} {...x} />;

/** Floors a search looks on: `null` is the character's own, 0 all of them. */
export type Look = number | null;
function FloorPick({ res, own, look, setLook }: { res: PartyResponse; own: number; look: Look; setLook: (v: Look) => void }) {
  return (
    <Pick label={W.floorLabel} value={String(look ?? own)} onChange={(v) => setLook(Number(v) === own ? null : Number(v))}
      options={[...res.floors.map((f) => [String(f), floorN(f)] as const), ['0', W.allFloors] as const]} />
  );
}

function Row({ name, facts, note, children }: { name: ReactNode; facts: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <li className="mk-row pt-row">
      <div className="mk-main"><strong>{name}</strong><span className="faint">{facts}</span>{note}</div>
      <div className="mk-side">{children}</div>
    </li>
  );
}

/** Without a party: what came for me, the parties that look for people, and letting them find me. */
export function FindParty({ res, own, look, setLook, act, busy }: {
  res: PartyResponse; own: number; look: Look; setLook: (v: Look) => void; act: Act; busy: string | null;
}) {
  const [role, setRole] = useState<RoleId>(res.seeking?.role ?? 'striker');
  const [purpose, setPurpose] = useState<PartyPurpose | 'any'>('any');
  const shown = res.openParties.filter((o) => purpose === 'any' || o.purpose === purpose);
  const answer = (id: string, accept: boolean, done: string) => act(`letter-${id}`, () => api.answerLetter(id, { accept, role }), done);
  return <>
    {res.letters.length > 0 && (
      <Plate id="party-letters" title={res.letters.some((l) => l.kind === 'invite') ? W.forMe : W.mine} flush>
        <MoreList items={res.letters}>
          {(l) => (
            <Row key={l.id} name={l.party.name} facts={`${P.leader} ${l.party.leaderName} Lv ${l.party.leaderLevel} · ${floorN(l.party.floor)} · ${W.purpose[l.party.purpose]} · ${P.membersCount(l.party.members, l.party.maxMembers)}`}>
              {l.kind === 'invite' ? <>
                <Button size="sm" kind="primary" busy={busy === `letter-${l.id}`} onClick={() => void answer(l.id, true, P.joined)}>{W.accept}</Button>
                <Button size="sm" kind="quiet" disabled={!!busy} onClick={() => void answer(l.id, false, W.refused)}>{W.refuse}</Button>
              </> : <>
                <span className="chip">{W.asked}</span>
                <Button size="sm" kind="quiet" busy={busy === `letter-${l.id}`} onClick={() => void answer(l.id, false, W.takenBack)}>{W.takeBack}</Button>
              </>}
            </Row>
          )}
        </MoreList>
      </Plate>
    )}
    <Plate id="party-open" title={P.open} flush>
      <div className="pt-find">
        <FloorPick res={res} own={own} look={look} setLook={setLook} />
        <Pick label={W.purposeLabel} value={purpose} onChange={setPurpose} options={[['any', W.anyPurpose], ...PURPOSES]} />
        <div className="pt-find-role"><span>{W.asRole}</span><RolePicker value={role} onChange={setRole} name="join-role" label={W.asRole} /></div>
      </div>
      {shown.length === 0 ? <EmptyState>{W.noOpen}</EmptyState> : (
        <MoreList items={shown}>
          {(o) => (
            <Row key={o.id} name={o.name}
              facts={`${P.leader} ${o.leaderName} Lv ${o.leaderLevel} · ${floorN(o.floor)} · ${P.membersCount(o.members, o.maxMembers)}${o.companions ? ` · ${W.companions(o.companions)}` : ''}`}
              note={<>
                <span className="pt-tags">
                  <span className="chip" data-on="">{W.purpose[o.purpose]}</span>
                  {o.minLevel > 1 && <span className="chip">{W.level(o.minLevel)}</span>}
                  {o.wanted.length > 0 && <span className="chip">{W.wanted} · {o.wanted.map((r) => P.roles[r]).join(', ')}</span>}
                  {o.area && <span className="chip">{W.ground(o.area.nameKo)}</span>}
                </span>
                {o.whyKo && o.way === 'ask' && <span className="faint">{o.whyKo}</span>}
              </>}>
              {o.way === 'join' ? <Button size="sm" busy={busy === `join-${o.id}`} onClick={() => void act(`join-${o.id}`, () => api.joinParty(o.id, role), P.joined)}>{P.join}</Button>
                : o.way === 'ask' ? <Button size="sm" busy={busy === `join-${o.id}`} onClick={() => void act(`join-${o.id}`, () => api.askParty(o.id, role), W.askSent)}>{W.ask}</Button>
                  : o.way === null ? <Button size="sm" disabledReason={o.whyKo ?? W.why.full}>{P.join}</Button>
                    : <span className="chip">{o.way === 'asked' ? W.asked : W.invited}</span>}
            </Row>
          )}
        </MoreList>
      )}
      <div className="pt-seek">
        <div><strong>{W.seekTitle}</strong><p className="faint">{res.seeking ? W.seeking(P.roles[res.seeking.role], W.purpose[res.seeking.purpose]) : W.seekLead}</p></div>
        {res.seeking
          ? <Button size="sm" kind="quiet" busy={busy === 'seek'} onClick={() => void act('seek', () => api.seekParty(null), W.seekGone)}>{W.seekOff}</Button>
          : <Button size="sm" busy={busy === 'seek'} onClick={() => void act('seek', () => api.seekParty({ role, purpose: purpose === 'any' ? 'hunt' : purpose }), W.seekSet)}>{W.seekOn}</Button>}
      </div>
    </Plate>
  </>;
}

const noticeLine = (n: PartyView['notice']) => [
  W.purpose[n.purpose], W.entry[n.entry], ...(n.minLevel > 1 ? [W.level(n.minLevel)] : []),
  ...(n.roles.length ? [n.roles.map((r) => P.roles[r]).join(', ')] : []), ...(n.areaId ? [W.ground(n.areaNameKo)] : []),
].join(' · ');

/** In a party: who wants to come in, whom to ask, and what the notice says. The leader decides; the others read it. */
export function Recruiting({ res, party, own, look, setLook, act, busy, blocked }: {
  res: PartyResponse; party: PartyView; own: number; look: Look; setLook: (v: Look) => void; act: Act; busy: string | null; blocked: string | null;
}) {
  const [open, setOpen] = useState<string | null>('party-invite');
  if (!party.isLeader) {
    return <Plate id="party-people" title={W.noticeTitle}><p>{noticeLine(party.notice)}</p><p className="faint">{W.noticeReadOnly}</p></Plate>;
  }
  const asks = party.letters.filter((l) => l.kind === 'ask'), invites = party.letters.filter((l) => l.kind === 'invite');
  const answer = (id: string, accept: boolean, done: string) => act(`letter-${id}`, () => api.answerLetter(id, { accept }), done);
  return <>
    <Plate id="party-people" title={W.waiting} flush>
      {asks.length === 0 ? <EmptyState>{W.noWaiting}</EmptyState> : <MoreList items={asks} {...PEOPLE}>
        {(l) => (
          <Row key={l.id} name={<>{l.name} <span className="faint">Lv {l.level}</span></>} facts={`${floorN(l.floor)}${l.role ? ` · ${P.roles[l.role]}` : ''}`}>
            <Button size="sm" kind="primary" busy={busy === `letter-${l.id}`} disabledReason={blocked} onClick={() => void answer(l.id, true, W.taken(l.name))}>{W.accept}</Button>
            <Button size="sm" kind="quiet" disabled={!!busy || !!blocked} onClick={() => void answer(l.id, false, W.refused)}>{W.refuse}</Button>
          </Row>
        )}
      </MoreList>}
      {asks.length > 0 && party.members.length >= party.maxMembers && party.members.some((m) => m.npcId) && <p className="mk-note faint">{W.makesRoom}</p>}
    </Plate>
    <Plate title={P.views.people} flush>
      <Folds open={open} onOpen={setOpen} items={[
        {
          id: 'party-invite', title: W.inviteTitle, now: `${W.seekers} ${res.seekers.length}`,
          body: <Invite {...{ res, own, look, setLook, act, busy, blocked }} sent={invites.map((l) => (
            <Row key={l.id} name={<>{l.name} <span className="faint">Lv {l.level}</span></>} facts={`${floorN(l.floor)} · ${W.sentInvites}`}>
              <span className="chip">{W.asked}</span>
              <Button size="sm" kind="quiet" busy={busy === `letter-${l.id}`} onClick={() => void answer(l.id, false, W.takenBack)}>{W.takeBack}</Button>
            </Row>
          ))} />,
        },
        { id: 'party-notice', title: W.noticeTitle, now: noticeLine(party.notice), body: <Notice key={JSON.stringify(party.notice)} {...{ res, party, act, busy, blocked }} /> },
      ]} />
    </Plate>
  </>;
}

function Invite({ res, own, look, setLook, act, busy, blocked, sent }: {
  res: PartyResponse; own: number; look: Look; setLook: (v: Look) => void; act: Act; busy: string | null; blocked: string | null; sent: ReactNode[];
}) {
  const [name, setName] = useState('');
  const invite = (who: string) => act(`invite-${who}`, () => api.invitePlayer(who), W.inviteSent(who));
  const rows = [
    ...res.seekers.filter((s) => !s.invited).map((s) => ({ sent: false, row: (
      <Row key={s.characterId} name={<>{s.name} <span className="faint">Lv {s.level}</span></>} facts={`${floorN(s.floor)} · ${P.roles[s.role]} · ${W.purpose[s.purpose]}`}>
        <Button size="sm" busy={busy === `invite-${s.name}`} disabledReason={blocked} onClick={() => void invite(s.name)}>{W.invite}</Button>
      </Row>
    ) })),
    ...sent.map((row) => ({ sent: true, row })),
  ];
  return (
    <div className="adv-one">
      <form className="pt-find" onSubmit={(e) => { e.preventDefault(); void invite(name.trim()).then((ok) => ok && setName('')); }}>
        <label><span>{W.inviteName}</span><input className="input" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} /></label>
        <Button size="sm" type="submit" busy={busy === `invite-${name.trim()}`} disabled={!name.trim() || !!blocked}>{W.invite}</Button>
        <FloorPick res={res} own={own} look={look} setLook={setLook} />
      </form>
      <p className="faint">{W.outside} <Link to="/account#invite">{ko.invite.link}</Link></p>
      <strong>{W.seekers}</strong>
      {res.seekers.length === 0 && <p className="faint">{W.noSeekers}</p>}
      <MoreList items={rows} {...PEOPLE} keep={(r) => r.sent}>{(r) => r.row}</MoreList>
    </div>
  );
}

function Notice({ res, party, act, busy, blocked }: { res: PartyResponse; party: PartyView; act: Act; busy: string | null; blocked: string | null }) {
  const { areaNameKo: _, ...now } = party.notice;
  const [n, setN] = useState(now);
  const levels = Array.from({ length: BALANCE.xp.maxLevel }, (_x, i) => i + 1);
  return (
    <form className="mk-form pt-notice" onSubmit={(e) => { e.preventDefault(); void act('notice', () => api.postNotice(n), W.noticeSaved); }}>
      <PurposePick value={n.purpose} onChange={(purpose) => setN({ ...n, purpose })} />
      <EntryPick value={n.entry} onChange={(entry) => setN({ ...n, entry })} />
      <Pick label={W.groundLabel} value={n.areaId ?? ''} onChange={(id) => setN({ ...n, areaId: id || null })}
        options={[['', W.noGround], ...res.grounds.map((g) => [g.id, g.nameKo] as const),
          // still named in the notice after the party went to another floor
          ...(n.areaId && !res.grounds.some((g) => g.id === n.areaId) ? [[n.areaId, W.ground(party.notice.areaNameKo)] as const] : [])]} />
      <Pick label={W.minLevel} value={String(n.minLevel)} onChange={(v) => setN({ ...n, minLevel: Number(v) })} options={levels.map((l) => [String(l), W.level(l)] as const)} />
      <fieldset className="pt-roles"><legend>{W.wanted}</legend>
        {ROLE_IDS.map((r) => (
          <label key={r}><input type="checkbox" checked={n.roles.includes(r)} onChange={(e) => setN({ ...n, roles: ROLE_IDS.filter((x) => (x === r ? e.target.checked : n.roles.includes(x))) })} />{P.roles[r]}</label>
        ))}
        {n.roles.length === 0 && <span className="faint">{W.wantedAny}</span>}
      </fieldset>
      <Button size="sm" type="submit" busy={busy === 'notice'} disabledReason={blocked}>{W.noticeSave}</Button>
    </form>
  );
}
