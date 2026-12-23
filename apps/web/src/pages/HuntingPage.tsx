import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronUp, SlidersHorizontal, Swords } from 'lucide-react';
import { CHAIN_BASIC, CHAIN_WAIT, ko, PARTY_ORDERS, PARTY_ORDER_INFO, canUsePartyOrder, restLine, type PartyOrder, type HuntingAreasResponse, type HuntingPolicy, type PartyResponse, type RiskLevel, type TownPlaceView } from '@aincrad/shared';
import { activeSkill, BALANCE, fieldPackRange, SKILLS, weaponSkillFor } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { RiskBadge } from '../components/ui/RiskBadge.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { ActivityPanel } from '../components/game/ActivityPanel.tsx';
import { ErrandGlance } from '../components/game/ErrandMarks.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { HuntingLocation } from '../components/game/HuntingLocation.tsx';
import { StoryGlance } from '../components/game/StoryMarks.tsx';
import { TownGrounds } from '../components/game/TownGrounds.tsx';
import { MonsterRules } from '../components/game/MonsterRules.tsx';
import { HuntingSafetyPolicy } from '../components/game/HuntingSafetyPolicy.tsx';
import { CombatDoctrine, DoctrineSummary } from '../components/game/CombatDoctrine.tsx';
import { Companions } from '../components/game/Companions.tsx';
import { PartyTimeline, type PartyLane } from '../components/game/PartyTimeline.tsx';
import { RestPolicy } from '../components/game/Rest.tsx';
import { StressMeter } from '../components/game/StressMeter.tsx';
import { myTimeline } from '../lib/kit.ts';
import { walkMinutes } from '../lib/format.ts';
import { potionsLeft } from '../lib/policy.ts';
import { breaksAt, handlingMultiplier, restsBelow } from '@aincrad/game-engine/public';
import { TABLE_SLOTS, type SpeciesTimetable, type SpeciesTables } from '@aincrad/shared';

const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const K = ko.hunting.towns;
/** Ground one sets foot on only after saying so. */
const isRisky = (risk: RiskLevel) => ['high', 'uncertain', 'immediate'].includes(risk);

/** Policy with defaults filled and keys sorted, to tell whether local edits differ from the running hunt. */
function canon(p: HuntingPolicy): string {
  const full: Record<string, unknown> = {
    groupSearch: 'normal', tempo: 'efficient', scoutFocus: 'mixed', engage: 'all', lowHpSwordSkills: 'opportunistic', partyOrder:'formation', recoverIn: 'field', ...p,
    breakAt: breaksAt(p), restAt: restLine(p), rest: undefined,
  };
  if (p.monsterRules) full.monsterRules = [...p.monsterRules].sort((a, b) => a.monsterId.localeCompare(b.monsterId));
  return JSON.stringify(full, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value);
}

export function HuntingPage() {
  const { data, mutate } = useGame();
  const c = data?.character;
  const [places, setPlaces] = useState<HuntingAreasResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [policy, setPolicy] = useState<HuntingPolicy | null>(c?.huntingPolicy ?? null);
  /** a lethal departure waiting for a yes: into the chosen ground, or on foot to a town */
  const [confirm, setConfirm] = useState<'hunt' | TownPlaceView | null>(null);
  /** what is being asked of the server, and what it refused: 'hunt', or the town one wanted to walk to */
  const [pending, setPending] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ what: string; text: string } | null>(null);
  const [applyState, setApplyState] = useState<{ busy: boolean; error: string | null; done: boolean }>({ busy: false, error: null, done: false });
  /** in the field the page is for watching; the doctrine editor opens on request */
  const [editing, setEditing] = useState(false);
  const knowledge = data?.knowledge.fragments ?? 0;
  const huntingNow = c?.activity?.type === 'hunting';
  const currentArea = huntingNow ? c.activity?.areaId : null;
  /** a walk from town to town crosses a ground without choosing it */
  const onTrip = c?.activity?.walk?.kind === 'trip';
  const floor = c?.floor, here = c?.town.id;
  const busy = pending !== null;
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setLoadError(null);
    try {
      const r = await api.huntingAreas();
      if (id !== loadId.current) return;
      setPlaces(r);
      setAreaId((cur) => (onTrip ? null : currentArea ?? (r.areas.some((a) => a.id === cur) ? cur : null)));
    } catch (e) {
      if (id !== loadId.current) return;
      setLoadError(errText(e instanceof ApiFailure ? e.code : 'generic'));
    }
  }, [currentArea, onTrip]);
  // another floor has other hunting grounds: the old ones do not linger while its own are fetched
  useEffect(() => setPlaces(null), [floor]);
  // Area knowledge changes as fragments are recorded, and every distance with the town one stands in.
  useEffect(() => { void load(); }, [load, floor, here, knowledge, c?.activity?.report?.upgradedFragments]);
  // Party members' field timelines, to line my own up against theirs (A32).
  const [partyRes, setPartyRes] = useState<PartyResponse | null>(null);
  useEffect(() => { api.party().then(setPartyRes, () => setPartyRes(null)); }, [c?.activity?.type]);

  if (!c || !policy) return null;
  const areas = places?.areas;
  // until one is picked: the first ground around the town one is in
  const area = areas?.find((a) => a.id === (currentArea ?? areaId))
    ?? (huntingNow ? null : areas?.find((a) => a.towns[0]?.id === here) ?? areas?.[0] ?? null);
  const potions = potionsLeft(c);
  const restsAt = restsBelow(policy, potions);
  const crystals = c.inventory.find((i) => i.itemId === 'teleportCrystal')?.quantity ?? 0;
  const weapon = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const weaponSkillId = weapon?.weapon && weaponSkillFor(weapon.weapon.type);
  const weaponSlotted = c.skills.find((s) => s.skillId === weaponSkillId && activeSkill(s));
  const moves = weaponSlotted?.swordMastery ?? [];
  const swordSkillId = moves.find((s) => s.id === policy.swordSkillId)?.id;
  const allMoves = weaponSkillId ? SKILLS[weaponSkillId]?.swordSkills ?? [] : [];
  const active = huntingNow ? c.activity!.policy : null;
  // Keep species preferences across equipment changes, dropping unavailable technique pins.
  const usablePlan = (plan: SpeciesTimetable): SpeciesTimetable => ({
    ...plan, chain: plan.chain.map(id => id === CHAIN_WAIT || moves.some(m => m.id === id) ? id : CHAIN_BASIC),
  });
  const usableTables = (tables: SpeciesTables) => Object.fromEntries(TABLE_SLOTS.flatMap(id =>
    tables[id] ? [[id, usablePlan(tables[id])]] : []));
  const monsterRules = policy.monsterRules?.map((rule) => ({
    ...rule, swordSkillId: moves.find((m) => m.id === rule.swordSkillId)?.id,
    timetable: rule.timetable && usablePlan(rule.timetable),
    timetables: rule.timetables && usableTables(rule.timetables),
  })).filter((rule) => rule.mode || rule.swordSkills || rule.swordSkillId || rule.timetable || rule.timetables);
  const draft = { ...policy, swordSkillId, monsterRules: monsterRules?.length ? monsterRules : undefined };
  const countRules = (p: HuntingPolicy | null) =>
    area?.knownMonsters.filter((m) => p?.monsterRules?.some((r) => r.monsterId === m.id)).length ?? 0;
  const dirty = active !== null && canon(draft) !== canon(active);
  const edit = (p: HuntingPolicy) => {
    setPolicy(p);
    setApplyState((s) => ({ ...s, done: false, error: null }));
  };
  const apply = async () => {
    setApplyState({ busy: true, error: null, done: false });
    const err = await mutate(() => api.updateHuntPolicy(draft, !huntingNow));
    setApplyState({ busy: false, error: err ? errText(err) : null, done: !err });
    if (!err) setEditing(false);
  };
  const showEditor = !huntingNow || editing;
  const mates = (partyRes?.party?.members ?? []).filter((m) => !m.isMe);
  const group = fieldPackRange(mates.length + 1, policy.groupSearch);
  const role = mates.length ? partyRes?.party?.members.find((m) => m.isMe)?.role ?? null : null;
  const partyLeader=!!partyRes?.party?.members.find(m=>m.isMe&&m.isLeader);
  const lead = partyRes?.party?.fieldSuggestion;
  const accepted = lead?.reply === 'accepted';
  const fieldPolicy = accepted ? { ...draft, position: lead.position, tempo: lead.tempo, switch: 'mutual' as const } : draft;
  const weaponIntervalMs = weapon?.weapon
    ? weapon.weapon.intervalMs * handlingMultiplier(c.attributes, weapon.weapon.strengthScale ?? 0) : 0;
  const mine = weapon?.weapon
    ? myTimeline({ policy: fieldPolicy, weapon: weapon.weapon.type, weaponIntervalMs, agility: c.attributes.agility, moves, role })
    : null;
  const lanes: PartyLane[] = mine ? [
    { key: 'me', name: c.name, me: true, timeline: mine },
    ...mates.flatMap((m) => (m.timeline ? [{ key: m.id, name: m.name, timeline: m.timeline }] : [])),
  ] : [];
  const needsConfirm = !!area && isRisky(area.risk);

  const setOut = async (what: 'hunt' | TownPlaceView, acknowledgeRisk: boolean) => {
    const key = what === 'hunt' ? what : what.id;
    if (what === 'hunt' && !area) return;
    setPending(key);
    setRefused(null);
    const err = await mutate(() => (what === 'hunt'
      ? api.startHunting(area!.id, draft, acknowledgeRisk) : api.walkTo(what.id, draft, acknowledgeRisk)));
    setPending(null);
    setConfirm(null);
    if (err) setRefused({ what: key, text: errText(err) });
  };
  const askOrGo = (what: 'hunt' | TownPlaceView, risky: boolean) => (risky ? setConfirm(what) : void setOut(what, false));
  const disabledReason = !weapon ? ko.hunting.noWeapon : !area ? ko.hunting.area : null;
  const trip = confirm !== 'hunt' ? confirm : null;

  return (
    <div className="hunt">
      <div className="hunt-main">
        {huntingNow && (
          <Plate title={ko.dashboard.currentActivity} headingLevel="h1" tone={c.activity!.risk === 'immediate' ? 'danger' : 'default'}>
            <ActivityPanel c={c} />
          </Plate>
        )}
        {huntingNow && <><StoryGlance /><ErrandGlance /></>}
        {/* While in the field the area cannot change: the battle doctrine takes this place instead. */}
        {!huntingNow && (
          <Plate title={ko.hunting.areas(c.floor)} headingLevel="h1" meta={<FloorPicker titled />} flush>
            <p className="muted hunt-lead">{ko.hunting.lead} {ko.hunting.walk.lead}</p>
            {loadError ? (
              <div className="hunt-pad">
                <StatusLine tone="danger" role="alert">{loadError}</StatusLine>
                <Button size="sm" onClick={() => void load()}>다시 불러오기</Button>
              </div>
            ) : !places || !areas ? (
              <div className="hunt-pad"><Skeleton rows={4} /></div>
            ) : areas.length === 0 ? <EmptyState>{ko.hunting.noAreas}</EmptyState> : <>
              <ul className="htown-list" aria-label={ko.hunting.areas(c.floor)}>
                {places.towns.map((t) => {
                  const around = areas.filter((a) => (a.towns[0]?.id ?? places.towns[0]?.id) === t.id);
                  return (
                    <TownGrounds
                      key={t.id} town={t} busy={pending === t.id} blocked={weapon ? null : K.needWeapon}
                      error={refused?.what === t.id ? refused.text : null} onTravel={() => askOrGo(t, isRisky(t.via!.risk))}
                    >
                      {around.map((a) => (
                        <HuntingLocation key={a.id} area={a} name="hunting-area" selected={a.id === area?.id} onSelect={() => setAreaId(a.id)} />
                      ))}
                      {!around.length && <li className="hunt-lead faint">{K.noGrounds}</li>}
                    </TownGrounds>
                  );
                })}
              </ul>
              <p className="faint hunt-lead">{K.more}</p>
            </>}
          </Plate>
        )}
        {weapon?.weapon && !!area?.knownMonsters.length && <nav className="hunt-timetable-links" aria-label="몬스터 타임테이블 바로가기">
          <strong>타임테이블</strong>
          {area.knownMonsters.map(mon => <a key={mon.id} href={'#timetable-' + mon.id}>{mon.nameKo} ↓</a>)}
        </nav>}
        {weapon && showEditor && (
          <Plate title={ko.doctrine.title} id="combat-doctrine">
            <CombatDoctrine
              policy={draft} onChange={edit} moves={moves} all={allMoves}
              proficiency={weaponSlotted ? weaponSlotted.proficiency : null} basicMs={mine?.basicMs}
              weapon={weapon?.weapon?.type ?? null} role={role}
              party={lanes.length > 1 ? <><p className="tac-label">{ko.kit.party}</p><p className="faint">{ko.kit.partyLead}</p><PartyTimeline lanes={lanes} tempo={fieldPolicy.tempo} /></> : null}
              enemies={(area?.knownMonsters ?? []).flatMap((m) => (m.intervalMs === null ? [] : [{
                id: m.id, nameKo: m.nameKo, intervalMs: m.intervalMs, windupMs: m.moves.find((x) => x.key === 'basic')?.windupMs ?? null,
              }]))}
            />
            {lead && <p><Link to="/party#npc-plan">{lead.name}의 사냥 지휘 · {accepted ? PARTY_ORDER_INFO[lead.order].name + ' 수락함' : '제안 보기'}</Link></p>}
            {partyLeader && !accepted && <div className="tac-group">
              <label className="tac-label" htmlFor="party-order">조건부 파티 지휘</label>
              <p className="faint">통솔력 {(c.abilityPractice?.leadership?.value??0).toFixed(2)} · 전술 설계 {(c.abilityPractice?.tacticalPlanning?.value??0).toFixed(2)}</p>
              <select id="party-order" className="select" value={draft.partyOrder??'formation'} onChange={ev=>edit({...draft,partyOrder:ev.target.value as PartyOrder})}>
                {PARTY_ORDERS.map(o=><option key={o} value={o} disabled={!canUsePartyOrder(o,c.abilityPractice,partyLeader)}>{PARTY_ORDER_INFO[o].name}{o==='formation'?'':` (통솔 ${PARTY_ORDER_INFO[o].leadership} / 전술 ${PARTY_ORDER_INFO[o].planning})`}</option>)}
              </select>
              <p className="faint">{PARTY_ORDER_INFO[draft.partyOrder??'formation'].description} 기존 동의, 체력, 위치 및 행동 준비 제한은 유지됩니다.</p>
            </div>}
          </Plate>
        )}
        {huntingNow && loadError && <div className="hunt-pad">
          <StatusLine tone="danger" role="alert">{loadError}</StatusLine>
          <Button size="sm" onClick={() => void load()}>다시 불러오기</Button>
        </div>}
        {(area?.fruitKnown || area?.flowerKnown) && <Plate title={ko.hunting.nepenthes.title}>
          {area.flowerKnown && <p>{ko.hunting.nepenthes.flower}</p>}
          {area.fruitKnown && <>
            <p>{ko.hunting.nepenthes.fruit}</p>
            <label className="fruit-order">{ko.hunting.nepenthes.response}
              <select className="select" value={draft.fruitResponse ?? 'precise'} disabled={busy || applyState.busy || (huntingNow && !editing)}
                onChange={e => edit({ ...draft, fruitResponse: e.target.value as HuntingPolicy['fruitResponse'] })}>
                {(['precise', 'avoid', 'normal'] as const).map((id) => <option key={id} value={id}>{ko.hunting.nepenthes.opts[id]}</option>)}
              </select>
            </label>
          </>}
        </Plate>}
        {area && weapon?.weapon && <MonsterRules area={area} moves={moves} weapon={weapon.weapon.type}
          attributes={c.attributes} practice={c.abilityPractice} positionOverride={fieldPolicy.position} role={role} weaponIntervalMs={weaponIntervalMs}
          policy={draft} onChange={edit} busy={busy || applyState.busy} />}
        {!huntingNow && weapon?.weapon && !!area?.knownMonsters.length && <div className="hunt-start">
          <Button kind="primary" busy={applyState.busy} disabled={busy} onClick={() => void apply()}>시간표와 사냥 설정 저장</Button>
          {applyState.error && <StatusLine tone="danger" role="alert">{applyState.error}</StatusLine>}
          {applyState.done && <StatusLine tone="success">다음 사냥에 사용할 설정을 저장했습니다.</StatusLine>}
        </div>}
      </div>
      <aside className="hunt-side" aria-label={showEditor ? ko.hunting.policy : ko.doctrine.summary.title}>
        {huntingNow && !editing && (
          <Plate title={ko.doctrine.summary.title} id="doctrine-summary">
            <DoctrineSummary policy={active ?? policy} moves={moves} potions={potions} weapon={weapon?.weapon?.type ?? null} role={role} />
            {countRules(active) > 0 && <a href="#monster-rules">{ko.hunting.rules.count(countRules(active))}</a>}
            {applyState.done && <StatusLine tone="success">{ko.doctrine.applied}</StatusLine>}
            <Button icon={<SlidersHorizontal aria-hidden="true" strokeWidth={1.75} />} onClick={() => setEditing(true)}>
              {ko.doctrine.summary.edit}
            </Button>
          </Plate>
        )}
        {!huntingNow && <Plate title={ko.hunting.expedition} meta={<Link to="/party">{ko.nav.party}</Link>}>
          <strong>{[c.name, ...mates.map((m) => m.name)].join(' · ')}</strong>
          <StatusLine tone={mates.some((m) => m.kind === 'npc') ? 'info' : 'caution'}>
            {mates.some((m) => m.kind === 'npc') ? ko.hunting.groupWarning : ko.hunting.soloWarning}
          </StatusLine>
          {policy.engage !== 'scout' && (
            <p className="num">{ko.hunting.packForecast(mates.length + 1, group.min, group.max)}</p>
          )}
          <p className="faint">{ko.hunting.recoveryNote(BALANCE.hunting.field.forcedRest * 100)}</p>
        </Plate>}
        {showEditor && (
          <Plate title={ko.hunting.policy}>
            <HuntingSafetyPolicy
              policy={policy} onChange={edit} hp={c.hp} maxHp={c.maxHp} potions={potions} crystals={crystals}
              showBar={!huntingNow}
            />
          </Plate>
        )}
        {showEditor && (
          <Plate title={ko.hunting.rest.title} id="rest-policy">
            <div className="policy">
              {!huntingNow && c.stress !== undefined && <StressMeter value={c.stress} breakAt={breaksAt(policy)} />}
              <RestPolicy c={c} policy={policy} onChange={edit} potions={potions} />
            </div>
          </Plate>
        )}
        {huntingNow && (
          <Plate title={ko.hunting.party.title} id="hunt-companions">
            <Companions companions={c.activity!.companions} />
          </Plate>
        )}
        <Plate title={ko.hunting.resources}>
          <dl className="facts">
            <div><dt>{ko.hunting.weapon}</dt><dd>{weapon ? weapon.nameKo : ko.equipment.none}</dd></div>
            {weapon?.weapon && <div><dt>{ko.equipment.durability}</dt><dd className="num"><Link to="/equipment">{weapon.weapon.durability}/100</Link></dd></div>}
            <div><dt>소모품</dt><dd>{ko.hunting.potions(potions)} · {ko.hunting.crystals(crystals)}</dd></div>
          </dl>
          {weapon?.weapon?.durability === 0 && <StatusLine tone="caution">{ko.equipment.worn} · <Link to="/equipment">{ko.equipment.title}</Link></StatusLine>}
          {weapon && !weaponSlotted && <StatusLine tone="caution">{ko.hunting.weaponUnslotted} <Link to="/skills">스킬</Link></StatusLine>}
          {!huntingNow && <p className="faint"><Link to="/inventory">{ko.inventory.shop(c.town.nameKo)}</Link> · <Link to="/equipment">{ko.equipment.title}</Link></p>}
        </Plate>
        {huntingNow ? (
          (editing || dirty) && (
            <div className="hunt-start" aria-live="polite">
              {dirty && <StatusLine tone="caution">{ko.doctrine.dirty}</StatusLine>}
              {applyState.error && <StatusLine tone="danger" role="alert">{applyState.error}</StatusLine>}
              <Button kind="primary" busy={applyState.busy} disabledReason={dirty ? null : ko.doctrine.noChanges} onClick={() => void apply()}>
                {ko.doctrine.apply}
              </Button>
              <div className="hunt-start-row">
                {dirty && active && <Button kind="quiet" size="sm" onClick={() => edit(active)}>{ko.doctrine.revert}</Button>}
                {editing && <Button kind="quiet" size="sm" icon={<ChevronUp aria-hidden="true" strokeWidth={1.75} />} onClick={() => setEditing(false)}>
                  {ko.doctrine.summary.close}
                </Button>}
              </div>
            </div>
          )
        ) : (
          <div className="hunt-start">
            {area && (
              <p className="hunt-target">
                <span>{area.nameKo}</span>
                <RiskBadge level={area.risk} />
              </p>
            )}
            {!!area?.approachBouts && <p className="muted num">{ko.hunting.walk.far(walkMinutes(area.approachBouts))}</p>}
            <Button
              kind="primary" icon={<Swords aria-hidden="true" strokeWidth={1.75} />} busy={pending === 'hunt' && !confirm}
              disabledReason={disabledReason}
              onClick={() => askOrGo('hunt', needsConfirm)}
            >
              {ko.hunting.start}
            </Button>
            {refused?.what === 'hunt' && <StatusLine tone="danger" role="alert">{refused.text}</StatusLine>}
          </div>
        )}
      </aside>
      <ConfirmDialog
        open={confirm !== null} cancelLabel={ko.hunting.cancel} title={trip ? K.confirmTitle : ko.hunting.confirmTitle}
        confirmLabel={trip ? K.confirmGo : ko.hunting.confirmGo}
        busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => confirm && void setOut(confirm, true)}
      >
        {trip ? <p className="confirm-target"><strong>{K.goTo(trip.nameKo)}</strong> <span>{K.via(trip.via!.nameKo)}</span> <RiskBadge level={trip.via!.risk} /></p>
          : area && <p className="confirm-target"><strong>{area.nameKo}</strong> <RiskBadge level={area.risk} /></p>}
        <p>{trip ? K.confirmBody : ko.hunting.confirmBody}</p>
        <ul className="confirm-list">
          {!trip && policy.engage !== 'scout' && <li>{ko.doctrine.searchModes[policy.groupSearch ?? 'normal']} · {ko.hunting.packForecast(mates.length + 1, group.min, group.max)}</li>}
          <li>{ko.hunting.potionAt} HP {policy.potionAt}% · {ko.hunting.potions(potions)}</li>
          <li>{ko.hunting.rest.start} {restsAt > 0 ? ko.hunting.rest.at(restsAt) : ko.hunting.rest.never} · {ko.hunting.rest.whereHint[policy.recoverIn ?? 'field']}</li>
          <li>{ko.hunting.disengageAt[policy.recoverIn ?? 'field']} HP {policy.disengageAt}%</li>
          <li>{ko.hunting.retreatAt} HP {policy.retreatAt}%</li>
          <li>{policy.engage === 'scout' ? ko.doctrine.focus[policy.scoutFocus ?? 'mixed'] : ko.tactics.confirm(ko.tactics.usageOpts[policy.swordSkills])}</li>
          {countRules(draft) > 0 && <li>{ko.hunting.rules.count(countRules(draft))}</li>}
          <li>{ko.hunting.crystalAt}: {policy.crystalAt === null ? ko.hunting.crystalOff : `HP ${policy.crystalAt}% · ${ko.hunting.crystals(crystals)}`}</li>
          {!trip && area && <li>{area.knownMonsters.length === 0 ? ko.hunting.noKnownMonsters : `${ko.hunting.knownMonsters}: ${area.knownMonsters.map((m) => m.nameKo).join(', ')}`}</li>}
        </ul>
        <p className="confirm-note">{ko.hunting.policyNote}</p>
      </ConfirmDialog>
    </div>
  );
}
