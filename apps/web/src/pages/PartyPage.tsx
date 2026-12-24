import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Swords } from 'lucide-react';
import { ROLE_IDS, ko, type DirectiveCategoryId, type PartyResponse, type RoleId } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Adventurers, CompanionPlans, type PlanDrafts } from '../components/game/Adventurers.tsx';
import { PartyTimeline, type PartyLane } from '../components/game/PartyTimeline.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { HealthBar } from '../components/game/HealthBar.tsx';
import { TacticalDirectives } from '../components/game/TacticalDirectives.tsx';
import { DirectivePresets } from '../components/game/DirectivePresets.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { fmt, relativeTime } from '../lib/format.ts';
import { useView, useWide } from '../lib/view.ts';

const P = ko.party;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
/** Without a party: the ones to join. In one: how it fights together, and what the leader decides. */
const ALONE = ['open', 'hire', 'recent'] as const;
const TOGETHER = ['timeline', 'hire', 'plans', 'tactics', 'recent'] as const;
/** on a narrow screen who is in the party is a view of its own; on a wide one it stands beside all of them */
const NARROW = ['members', ...TOGETHER] as const;
type View = typeof ALONE[number] | typeof NARROW[number];
const HOME: Record<string, View> = {
  'party-members': 'members', 'party-open': 'open', 'party-timeline': 'timeline', 'party-hire': 'hire', 'npc-plan': 'plans', 'party-directives': 'tactics', 'party-presets': 'tactics', 'party-recent': 'recent',
};
type Msg = { tone: 'success' | 'danger'; text: string } | null;

function RolePicker({ value, onChange, name }: { value: RoleId; onChange: (r: RoleId) => void; name: string }) {
  return (
    <div className="segmented tac-opts" role="radiogroup" aria-label={P.myRole} style={{ '--n': 3 } as React.CSSProperties}>
      {ROLE_IDS.map((r) => (
        <label key={r} className="segmented-opt" data-on={value === r ? '' : undefined}>
          <input type="radio" name={name} value={r} checked={value === r} onChange={() => onChange(r)} />
          {P.roles[r]}
        </label>
      ))}
    </div>
  );
}

export function PartyPage() {
  const { data, now, refresh } = useGame();
  const [res, setRes] = useState<PartyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<RoleId>('striker');
  const [drafts, setDrafts] = useState<PlanDrafts>({});
  const wide = useWide();
  const views: readonly View[] = res?.party ? wide ? TOGETHER : NARROW : ALONE;
  const [asked, openView] = useView<View>(views, (id) => HOME[id], res !== null);
  // a plan begun for a companion is of no use once the companions are others
  const companions = res?.party?.members.filter((m) => m.npcId).map((m) => m.id).join(',') ?? '';
  useEffect(() => setDrafts({}), [companions]);

  const load = useCallback(() => {
    api.party().then((r) => { setRes(r); setError(null); }, (e) => setError(e instanceof ApiFailure ? e.code : 'generic'));
  }, []);
  // the parties looking for members are those of the floor one stands on
  const floor = data?.character?.floor;
  useEffect(() => load(), [load, floor]);

  const run = async (key: string, fn: () => Promise<PartyResponse>, ok: string) => {
    setBusy(key);
    setMsg(null);
    try {
      setRes(await fn());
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
  const away = res.inTown ? null : P.notInTown;
  const battling = party?.status === 'in_battle' ? P.inBattle : null;

  const shown = views.filter((v) => v !== 'plans' || companions);
  const view = shown.includes(asked) ? asked : shown[0]!;
  const tabs = <ViewTabs label={P.title} value={view} onChange={(v) => { setMsg(null); openView(v); }} tabs={shown.map((id) => ({ id, label: P.views[id] }))} />;
  const said = msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>;

  if (!party) {
    return (
      <Board className="party board-first" sideLabel={P.create} head={
        <header className="page-line">
          <h1>{P.title}</h1>
          <p className="muted">{P.lead}</p>
          <FloorPicker />
        </header>
      } side={
        <div className="board-card">
          <Plate id="party-create" title={P.create}>
            <form className="mk-form" onSubmit={(e) => { e.preventDefault(); void run('create', () => api.createParty(name.trim(), role), P.created); }}>
              <StatusLine tone="info">{P.none}</StatusLine>
              <label><span>{P.name}</span><input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
              <div className="mk-form-field"><span className="tac-label">{P.myRole}</span><RolePicker value={role} onChange={setRole} name="create-role" /><p className="faint">{P.roleHint[role]}</p></div>
              <Button kind="primary" type="submit" busy={busy === 'create'} disabledReason={away ?? (name.trim() ? null : P.name)}>{P.create}</Button>
            </form>
          </Plate>
        </div>
      }>
        {tabs}
        {said}
        <ViewPanel view={view}>
          {view === 'open' && (
            <Plate id="party-open" title={P.open} flush>
              {res.openParties.length === 0 ? <EmptyState>{P.noOpen}</EmptyState> : (
                <ul className="mk-list">
                  {res.openParties.map((o) => (
                    <li key={o.id} className="mk-row">
                      <div className="mk-main"><strong>{o.name}</strong><span className="faint">{P.leader} {o.leaderName} · {P.membersCount(o.members, o.maxMembers)}</span></div>
                      <div className="mk-side">
                        <Button size="sm" busy={busy === `join-${o.id}`} disabledReason={away ?? (o.members >= o.maxMembers ? ko.errors.party_full : null)}
                          onClick={() => run(`join-${o.id}`, () => api.joinParty(o.id, role), P.joined)}>{P.join}</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Plate>
          )}
          {view === 'hire' && <Adventurers npcs={res.npcs} blocked={P.recruit.intro} busy={busy} />}
          {view === 'recent' && <RecentBattles res={res} now={now} />}
        </ViewPanel>
      </Board>
    );
  }

  const me = party.members.find((m) => m.isMe);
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
                        onClick={() => run(`dis-${m.id}`, () => api.dismissMember(m.id), m.npcId ? P.recruit.removed : P.left)}>{m.npcId ? P.recruit.remove : P.dismiss}</Button>
                    )}
                  </div>
                  <span className="pt-tags">
                    <span className="chip" data-on="">{m.npcId ? ko.weapons[res.npcs.find((n) => n.id === m.npcId)!.weapon] : P.roles[m.role]}</span>
                    {m.isLeader && <span className="chip">{P.leader}</span>}
                    {m.isMe && <span className="chip">{P.me}</span>}
                    {m.floor !== null && m.floor !== floor && <span className="chip">{P.onFloor(m.floor)}</span>}
                    {m.kind === 'npc' && <span className="chip">{P.npc} · {P.fee(fmt(m.fee ?? 0))}</span>}
                  </span>
                  <HealthBar hp={m.hp} maxHp={m.maxHp} compact />
                  {m.kind === 'player' && <span className="faint">{P.safety(m.retreatAt ?? 25, m.potions ?? 0)}</span>}
                  {!m.ready && <StatusLine tone="caution">{m.notReadyReason}</StatusLine>}
                </div>
              </li>
            ))}
          </ul>
          {me && (
            <div className="hunt-pad">
              <span className="tac-label">{P.changeRole}</span>
              <RolePicker value={me.role} name="my-role" onChange={(r) => void run('role', () => api.setPartyRole(r), P.applied)} />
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
        <Button kind="quiet" busy={busy === 'leave'} disabledReason={battling}
          onClick={() => run('leave', () => api.leaveParty(), P.left)}>{party.isLeader ? P.disband : P.leave}</Button>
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
        {view === 'hire' && (
          <Adventurers npcs={res.npcs} busy={busy} lanes={lanes}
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
