import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Swords } from 'lucide-react';
import { ko, type DirectiveCategoryId, type PartyEntry, type PartyPurpose, type PartyResponse, type RoleId } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Adventurers, CompanionPlans, type PlanDrafts } from '../components/game/Adventurers.tsx';
import { PartyTimeline, type PartyLane } from '../components/game/PartyTimeline.tsx';
import { EntryPick, FindParty, PurposePick, Recruiting, RolePicker, type Look } from '../components/game/PartyPeople.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { HealthBar } from '../components/game/HealthBar.tsx';
import { TacticalDirectives } from '../components/game/TacticalDirectives.tsx';
import { DirectivePresets } from '../components/game/DirectivePresets.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { fmt, relativeTime } from '../lib/format.ts';
import { useView, useWide } from '../lib/view.ts';

const P = ko.party;
const W = P.people;
/** how often the page looks what the others did */
const REFRESH_MS = 15_000;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
/** Without a party: the ones to join. In one: how it fights together, and what the leader decides. */
const ALONE = ['open', 'hire', 'recent'] as const;
const TOGETHER = ['timeline', 'people', 'hire', 'plans', 'tactics', 'recent'] as const;
/** on a narrow screen who is in the party is a view of its own; on a wide one it stands beside all of them */
const NARROW = ['members', ...TOGETHER] as const;
type View = typeof ALONE[number] | typeof NARROW[number];
const HOME: Record<string, View> = {
  'party-members': 'members', 'party-open': 'open', 'party-letters': 'open', 'party-people': 'people', 'party-invite': 'people', 'party-notice': 'people', 'party-timeline': 'timeline', 'party-hire': 'hire', 'npc-plan': 'plans', 'party-directives': 'tactics', 'party-presets': 'tactics', 'party-recent': 'recent',
};
type Msg = { tone: 'success' | 'danger'; text: string } | null;

export function PartyPage() {
  const { data, now, refresh } = useGame();
  const [res, setRes] = useState<PartyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<RoleId>('striker');
  const [purpose, setPurpose] = useState<PartyPurpose>('hunt');
  const [entry, setEntry] = useState<PartyEntry>('open');
  /** where to look for parties and people */
  const [look, setLook] = useState<Look>(null);
  const [ask, setAsk] = useState<{ title: string; body: string; confirm: string; go: () => void } | null>(null);
  const [drafts, setDrafts] = useState<PlanDrafts>({});
  const wide = useWide();
  const views: readonly View[] = res?.party ? wide ? TOGETHER : NARROW : ALONE;
  const [asked, openView] = useView<View>(views, (id) => HOME[id] ?? (id.startsWith('adv-') ? 'hire' : undefined), res !== null);
  // a plan begun for a companion is of no use once the companions are others
  const companions = res?.party?.members.filter((m) => m.npcId).map((m) => m.id).join(',') ?? '';
  useEffect(() => setDrafts({}), [companions]);

  // an answer that was asked for before something changed is of no use any more
  const serial = useRef(0);
  const load = useCallback(() => {
    const mine = ++serial.current;
    api.party(look).then((r) => { if (mine === serial.current) { setRes(r); setError(null); } }, (e) => { if (mine === serial.current) setError(e instanceof ApiFailure ? e.code : 'generic'); });
  }, [look]);
  // the parties looking for members are those of the floor one stands on
  const floor = data?.character?.floor;
  const letters = data?.partyLetters;
  useEffect(() => load(), [load, floor, letters]);
  // others act on a party too: what they did shows without a reload
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const run = async (key: string, fn: () => Promise<PartyResponse>, ok: string) => {
    setBusy(key);
    setMsg(null);
    serial.current++;
    try {
      const r = await fn();
      serial.current++;
      setRes(r);
      if (look !== null) load();
      setMsg({ tone: 'success', text: ok });
      void refresh();
      return true;
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (error && !res) {
    return <Plate title={P.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={() => load()}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (!res || !data?.character) return <Skeleton rows={6} />;
  const party = res.party;
  // Party directives now serve the raid: judge their knowledge locks against the floor boss's room.
  const enc = res.encounters.find((e) => e.boss) ?? res.encounters[0];
  const battling = party?.status === 'in_battle' ? P.inBattle : null;

  const waiting = party ? (party.isLeader ? party.letters.filter((l) => l.kind === 'ask').length : 0) : res.letters.filter((l) => l.kind === 'invite').length;
  const shown = views.filter((v) => v !== 'plans' || companions);
  const view = shown.includes(asked) ? asked : shown[0]!;
  const tabs = <ViewTabs label={P.title} value={view} onChange={(v) => { setMsg(null); openView(v); }} tabs={shown.map((id) => ({ id, label: P.views[id], ...((id === 'people' || id === 'open') && waiting > 0 && { news: waiting, newsLabel: W.letters(waiting) }) }))} />;
  const said = msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>;

  if (!party) {
    return (
      // an invitation waits for an answer: it comes before making a party of one's own
      <Board className={`party ${waiting ? '' : 'board-first'}`} sideLabel={P.create} head={
        <header className="page-line">
          <h1>{P.title}</h1>
          <p className="muted">{P.lead}</p>
          <FloorPicker />
        </header>
      } side={
        <div className="board-card">
          <Plate id="party-create" title={P.create}>
            <form className="mk-form" onSubmit={(e) => { e.preventDefault(); void run('create', () => api.createParty(name.trim(), role, { purpose, entry }), P.created); }}>
              <StatusLine tone="info">{P.none}</StatusLine>
              <label><span>{P.name}</span><input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
              <div className="mk-form-field"><span className="tac-label">{P.myRole}</span><RolePicker value={role} onChange={setRole} name="create-role" /><p className="faint">{P.roleHint[role]}</p></div>
              <div className="pt-pair"><PurposePick value={purpose} onChange={setPurpose} /><EntryPick value={entry} onChange={setEntry} /></div>
              <Button kind="primary" type="submit" busy={busy === 'create'} disabledReason={name.trim() ? null : P.name}>{P.create}</Button>
            </form>
          </Plate>
        </div>
      }>
        {tabs}
        {said}
        <ViewPanel view={view}>
          {view === 'open' && <FindParty res={res} own={data.character.floor} look={look} setLook={setLook} act={run} busy={busy} />}
          {view === 'hire' && <Adventurers npcs={res.npcs} here={data.character.town.id} blocked={P.recruit.intro} busy={busy} />}
          {view === 'recent' && <RecentBattles res={res} now={now} />}
        </ViewPanel>
      </Board>
    );
  }

  const me = party.members.find((m) => m.isMe);
  // who follows when the leader goes: the player who has been in it longest (the list stands in that order)
  const heir = party.members.find((m) => m.kind === 'player' && !m.isMe);
  const setDirective = (category: DirectiveCategoryId, id: string) => run(`dir-${category}`, () => api.setPartyDirective(category, id, enc?.id), P.applied);
  const lanes: PartyLane[] = party.members.flatMap((m) => (m.timeline ? [{ key: m.id, name: m.name, me: m.isMe, timeline: m.timeline }] : []));

  return (
    <Board className="party" sideLabel={party.name} side={<>
      {(wide || view === 'members') && <div className="board-card">
        <Plate id="party-members" title={party.name} headingLevel="h1" meta={<span className="num">{P.membersCount(party.members.length, party.maxMembers)}</span>} flush>
          {party.members.length > party.maxMembers && (
            <div className="hunt-lead"><StatusLine tone="caution">{P.overCapacity(party.members.length, party.maxMembers)}</StatusLine></div>
          )}
          <ul className="mk-list">
            {party.members.map((m) => (
              <li key={m.id} className="mk-row pt-member">
                <div className="mk-main">
                  <div className="pt-who">
                    <strong>{m.name} <span className="faint">Lv {m.level}</span></strong>
                    {party.isLeader && !m.isMe && (
                      <Button size="sm" kind="quiet" busy={busy === `dis-${m.id}`} disabledReason={battling}
                        onClick={() => run(`dis-${m.id}`, () => api.dismissMember(m.id), m.npcId ? P.recruit.removed : P.dismissed)}>{m.npcId ? P.recruit.remove : P.dismiss}</Button>
                    )}
                  </div>
                  <span className="pt-tags">
                    <span className="chip" data-on="">{m.npcId ? ko.weapons[res.npcs.find((n) => n.id === m.npcId)!.weapon] : P.roles[m.role]}</span>
                    {m.isLeader && <span className="chip">{P.leader}</span>}
                    {m.isMe && <span className="chip">{P.me}</span>}
                    {m.floor !== null && m.floor !== floor && <span className="chip">{P.onFloor(m.floor)}</span>}
                    {m.kind === 'npc' && <span className="chip">{P.npc} · {P.share(m.share ?? 0)} · {P.fee(fmt(m.fee ?? 0))}</span>}
                  </span>
                  <HealthBar hp={m.hp} maxHp={m.maxHp} compact />
                  {m.kind === 'player' && <span className="faint">{P.safety(m.retreatAt ?? 25, m.potions ?? 0)}</span>}
                  {m.hunting && !m.isMe && <span className="faint">{W.huntingAt(m.hunting.nameKo)}{m.hunting.areaId && m.floor === floor && <> · <Link to={`/hunting?area=${m.hunting.areaId}`}>{W.goThere}</Link></>}</span>}
                  {m.awayHours !== null && !m.isMe && <span className="faint">{W.away(m.awayHours)}</span>}
                  {party.isLeader && m.kind === 'player' && !m.isMe && (
                    <Button size="sm" kind="quiet" busy={busy === `lead-${m.id}`} disabledReason={battling}
                      onClick={() => setAsk({ title: W.leadTitle(m.name), body: W.leadBody, confirm: W.lead, go: () => { setAsk(null); void run(`lead-${m.id}`, () => api.leadParty(m.id), W.leadDone); } })}>{W.lead}</Button>
                  )}
                  {!m.ready && <StatusLine tone="caution">{m.notReadyReason}</StatusLine>}
                </div>
              </li>
            ))}
          </ul>
          {party.totalFee + (party.feePaidFor ?? 0) > 0 && <p className="hunt-pad muted num">{P.totalFee(fmt(party.totalFee))}{party.feePaidFor && ` · ${ko.work.feePaid(fmt(party.feePaidFor))}`}</p>}
          {me && (
            <div className="hunt-pad">
              <span className="tac-label">{P.changeRole}</span>
              <RolePicker value={me.role} name="my-role" onChange={(r) => void run('role', () => api.setPartyRole(r), P.applied)} />
            </div>
          )}
          {party.canTakeLead && me && (
            <div className="hunt-pad">
              <StatusLine tone="caution">{W.takeLeadNote}</StatusLine>
              <Button size="sm" busy={busy === 'take-lead'} onClick={() => void run('take-lead', () => api.leadParty(me.id), W.leadTaken)}>{W.takeLead}</Button>
            </div>
          )}
          <p className="hunt-pad faint">{P.huntTogether}</p>
        </Plate>
      </div>}
      <div className="board-act">
        {party.battleId ? (
          <>
            <StatusLine tone="caution">{P.inBattle}</StatusLine>
            <Link className="btn" data-kind="primary" data-size="md" to={`/battle/${party.battleId}`}><Swords aria-hidden="true" strokeWidth={1.75} />{P.viewBattle}</Link>
          </>
        ) : (
          <Link className="btn" data-kind="primary" data-size="md" title={P.huntCtaNote} to="/hunting"><Swords aria-hidden="true" strokeWidth={1.75} />{P.huntCta}</Link>
        )}
        <div className="pt-exit">
        {(!party.isLeader || heir) && (
          <Button kind="quiet" busy={busy === 'leave'} disabledReason={battling} onClick={() => (party.isLeader && heir
            ? setAsk({ title: W.leaveTitle, body: W.leaveBody(heir.name), confirm: P.leave, go: () => { setAsk(null); void run('leave', () => api.leaveParty(), P.left); } })
            : void run('leave', () => api.leaveParty(), P.left))}>{P.leave}</Button>
        )}
        {party.isLeader && (
          <Button kind="quiet" busy={busy === 'end'} disabledReason={battling} onClick={() => (heir
            ? setAsk({ title: W.endTitle, body: W.endBody, confirm: P.disband, go: () => { setAsk(null); void run('end', () => api.endParty(), W.ended); } })
            : void run('end', () => api.endParty(), W.ended))}>{P.disband}</Button>
        )}
        </div>
      </div>
    </>}>
      {tabs}
      {said}
      <ViewPanel view={view}>
        {view === 'timeline' && (
          <Plate id="party-timeline" title={ko.kit.party}>
            <p className="muted">{ko.kit.partyLead}</p>
            <PartyTimeline lanes={lanes} />
            <p className="faint">{P.huntCtaNote}</p>
          </Plate>
        )}
        {view === 'people' && <Recruiting res={res} party={party} own={data.character.floor} look={look} setLook={setLook} act={run} busy={busy} blocked={battling} />}
        {view === 'hire' && (
          <Adventurers npcs={res.npcs} here={data.character.town.id} busy={busy} lanes={lanes}
            blocked={!party.isLeader ? P.leaderOnly : battling ?? (party.members.length >= party.maxMembers ? ko.errors.party_full : null)}
            hire={(id) => void run('hire-' + id, () => api.hireNpc(id), P.hiredMsg)} />
        )}
        {view === 'plans' && (
          <CompanionPlans npcs={res.npcs} busy={busy} readOnly={!party.isLeader || !!battling} drafts={drafts} setDrafts={setDrafts}
            party={party} command={request => run('command', () => api.fieldCommand(request),
              request.action === 'reset' ? '자율 전술을 복원했습니다.' : request.action === 'appoint' ? '사냥 지휘관을 변경했습니다.' : '제안에 대한 응답을 저장했습니다.')}
            save={(id, plan) => run('plan-' + id, () => api.setNpcPlan(id, plan), P.recruit.saved)} />
        )}
        {view === 'tactics' && <>
          <Plate id="party-directives" title={P.directives}>
            <p className="muted tac-lead">{P.directivesRaid}</p>
            {party.raidId && (
              <StatusLine tone="info">{ko.raid.raidDirectivesLead} <Link to="/raid">{ko.raid.viewRaid}</Link></StatusLine>
            )}
            <TacticalDirectives directives={party.directives} readOnlyReason={!party.isLeader ? P.leaderOnly : battling} lockReasons={party.lockReasons}
              onChange={setDirective} busy={busy?.startsWith('dir-') ? busy.slice(4) as DirectiveCategoryId : null} />
          </Plate>
          <Plate id="party-presets" title={ko.preset.title}>
            <DirectivePresets directives={party.directives} lockReasons={party.lockReasons} canSave
              applyBlocked={!party.isLeader ? P.leaderOnly : battling}
              onApply={async (presetId) => { const r = await api.applyPresetToParty(presetId, enc?.id); load(); return r; }} />
          </Plate>
        </>}
        {view === 'recent' && <RecentBattles res={res} now={now} />}
      </ViewPanel>
      <ConfirmDialog open={ask !== null} title={ask?.title ?? ''} confirmLabel={ask?.confirm ?? ''} cancelLabel={W.stay} onCancel={() => setAsk(null)} onConfirm={() => ask?.go()}>
        <p>{ask?.body}</p>
      </ConfirmDialog>
    </Board>
  );
}

function RecentBattles({ res, now }: { res: PartyResponse; now: number }) {
  return (
    <Plate id="party-recent" title={P.recent}>
      {res.recentBattles.length === 0 ? <EmptyState>{P.noRecent}</EmptyState> : (
        <ul className="kn-recent">
          {res.recentBattles.map((b) => (
            <li key={b.id}>
              <Link to={`/battle/${b.id}`}>{b.encounterNameKo}</Link>
              <span className="faint">{ko.battle.outcome[b.status as keyof typeof ko.battle.outcome]} · {relativeTime(b.startedAt, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </Plate>
  );
}
