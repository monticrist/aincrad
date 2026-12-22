import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Swords } from 'lucide-react';
import { ROLE_IDS, ko, type DirectiveCategoryId, type PartyResponse, type RoleId } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Adventurers, CompanionPlans } from '../components/game/Adventurers.tsx';
import { PartyTimeline, type PartyLane } from '../components/game/PartyTimeline.tsx';
import { npcTimeline } from '../lib/kit.ts';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { HealthBar } from '../components/game/HealthBar.tsx';
import { TacticalDirectives } from '../components/game/TacticalDirectives.tsx';
import { DirectivePresets } from '../components/game/DirectivePresets.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { fmt, relativeTime } from '../lib/format.ts';

const P = ko.party;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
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
  /** an adventurer shown in the party timeline before hiring */
  const [preview, setPreview] = useState<string | null>(null);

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

  if (!party) {
    return (
      <div className="pt">
        <Plate id="party-intro" title={P.title} headingLevel="h1">
          <p className="muted kn-lead">{P.lead}</p>
          <StatusLine tone="info">{P.none}</StatusLine>
          {msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>}
        </Plate>
        <div className="mk-grid">
          <Plate id="party-open" title={P.open} meta={<FloorPicker />} flush>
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
          <Plate id="party-create" title={P.create}>
            <form className="mk-form" onSubmit={(e) => { e.preventDefault(); void run('create', () => api.createParty(name.trim(), role), P.created); }}>
              <label><span>{P.name}</span><input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
              <div className="mk-form-field"><span className="tac-label">{P.myRole}</span><RolePicker value={role} onChange={setRole} name="create-role" /><p className="faint">{P.roleHint[role]}</p></div>
              <Button kind="primary" type="submit" busy={busy === 'create'} disabledReason={away ?? (name.trim() ? null : P.name)}>{P.create}</Button>
            </form>
          </Plate>
        </div>
        <Adventurers npcs={res.npcs} blocked={P.recruit.intro} busy={busy} />
        <RecentBattles res={res} now={now} />
      </div>
    );
  }

  const me = party.members.find((m) => m.isMe);
  const setDirective = (category: DirectiveCategoryId, id: string) => run(`dir-${category}`, () => api.setPartyDirective(category, id, enc?.id), P.applied);
  const candidate = preview ? res.npcs.find((n) => n.id === preview && !n.hired) : undefined;
  const lanes: PartyLane[] = [
    ...party.members.flatMap((m) => (m.timeline ? [{ key: m.id, name: m.name, me: m.isMe, timeline: m.timeline }] : [])),
    ...(candidate ? [{ key: `preview-${candidate.id}`, name: candidate.nameKo, preview: true, timeline: npcTimeline(candidate) }] : []),
  ];

  return (
    <div className="pt">
      <div className="hunt">
        <div className="hunt-main">
          <Plate id="party-members" title={party.name} headingLevel="h1" meta={<span className="num">{P.membersCount(party.members.length, party.maxMembers)}</span>} flush>
            {msg && <div className="hunt-lead"><StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine></div>}
            {party.members.length > party.maxMembers && (
              <div className="hunt-lead"><StatusLine tone="caution">{P.overCapacity(party.members.length, party.maxMembers)}</StatusLine></div>
            )}
            <p className="hunt-lead faint">{P.huntTogether} <a href="#party-hire">{P.recruit.roster}</a></p>
            <ul className="mk-list">
              {party.members.map((m) => (
                <li key={m.id} className="mk-row pt-member">
                  <div className="mk-main">
                    <strong>{m.name} <span className="faint">Lv {m.level}</span></strong>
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
                  {party.isLeader && !m.isMe && (
                    <div className="mk-side">
                      <Button size="sm" kind="quiet" busy={busy === `dis-${m.id}`} disabledReason={battling}
                        onClick={() => run(`dis-${m.id}`, () => api.dismissMember(m.id), m.npcId ? P.recruit.removed : P.left)}>{m.npcId ? P.recruit.remove : P.dismiss}</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {me && (
              <div className="hunt-pad">
                <span className="tac-label">{P.changeRole}</span>
                <RolePicker value={me.role} name="my-role" onChange={(r) => void run('role', () => api.setPartyRole(r), P.applied)} />
              </div>
            )}
          </Plate>

          <Plate id="party-timeline" title={ko.kit.party}>
            <p className="muted">{ko.kit.partyLead}</p>
            <PartyTimeline lanes={lanes} />
          </Plate>

          <CompanionPlans key={party.members.filter((m) => m.npcId).map((m) => m.id).join(',')} npcs={res.npcs} busy={busy} readOnly={!party.isLeader || !!battling}
            party={party} command={request => run('command', () => api.fieldCommand(request),
              request.action === 'reset' ? '자율 전술을 복원했습니다.' : request.action === 'appoint' ? '사냥 지휘관을 변경했습니다.' : '제안에 대한 응답을 저장했습니다.')}
            save={(id, plan) => run('plan-' + id, () => api.setNpcPlan(id, plan), P.recruit.saved)} />
          <Adventurers npcs={res.npcs} busy={busy} preview={preview} onPreview={setPreview}
            blocked={!party.isLeader ? P.leaderOnly : battling ?? (party.members.length >= party.maxMembers ? ko.errors.party_full : null)}
            hire={(id) => void run('hire-' + id, () => api.hireNpc(id), P.hiredMsg).then(() => setPreview(null))} />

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

          <RecentBattles res={res} now={now} />
        </div>

        <aside className="hunt-side">
          <div className="hunt-start">
            {party.battleId ? (
              <>
                <StatusLine tone="caution">{P.inBattle}</StatusLine>
                <Link className="btn" data-kind="primary" data-size="md" to={`/battle/${party.battleId}`}><Swords aria-hidden="true" strokeWidth={1.75} />{P.viewBattle}</Link>
              </>
            ) : (
              <>
                <p className="faint">{P.huntCtaNote}</p>
                <Link className="btn" data-kind="primary" data-size="md" to="/hunting"><Swords aria-hidden="true" strokeWidth={1.75} />{P.huntCta}</Link>
              </>
            )}
            <Button kind="quiet" busy={busy === 'leave'} disabledReason={battling}
              onClick={() => run('leave', () => api.leaveParty(), P.left)}>{party.isLeader ? P.disband : P.leave}</Button>
          </div>
        </aside>
      </div>
    </div>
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
