import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Swords } from 'lucide-react';
import {
  CHAIN_BASIC, CHAIN_WAIT, ko, PARTY_ORDERS, PARTY_ORDER_INFO, canUsePartyOrder, restLine, TABLE_SLOTS, type PartyOrder, type HuntingAreasResponse,
  type HuntingPolicy, type PartyResponse, type SpeciesTables, type SpeciesTimetable, type TownPlaceView,
} from '@aincrad/shared';
import { activeSkill, fieldPackRange, SKILLS, weaponSkillFor } from '@aincrad/game-data/public';
import { breaksAt, handlingMultiplier, repairLine, restsBelow, goesFurther, riskWith } from '@aincrad/game-engine/public';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { RiskBadge } from '../components/ui/RiskBadge.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { AloneAgainstGroups, AttitudeChoice, attitudeName } from '../components/game/Attitude.tsx';
import { Why } from '../components/game/CombatDoctrine.tsx';
import { Companions } from '../components/game/Companions.tsx';
import { Departure, LimitsLine, Target } from '../components/game/Departure.tsx';
import { ErrandGlance } from '../components/game/ErrandMarks.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { GroundDetail, HuntingLocation } from '../components/game/HuntingLocation.tsx';
import { HuntingStage } from '../components/game/HuntingStage.tsx';
import { HuntReport } from '../components/game/HuntReport.tsx';
import { HuntSettings } from '../components/game/HuntSettings.tsx';
import { BasicWeapon, HuntStatus, Recall, RepairFirst, SkipTime } from '../components/game/HuntStatus.tsx';
import { equippedLook } from '../components/game/hunterRig.ts';
import { MonsterRules } from '../components/game/MonsterRules.tsx';
import { PartyTimeline, type PartyLane } from '../components/game/PartyTimeline.tsx';
import { StoryGlance } from '../components/game/StoryMarks.tsx';
import { TownGrounds } from '../components/game/TownGrounds.tsx';
import { myTimeline } from '../lib/kit.ts';
import { isRisky, potionsLeft, weaponless } from '../lib/policy.ts';
import { useView, useWide } from '../lib/view.ts';

const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const K = ko.hunting.towns;

/** Policy with defaults filled and keys sorted, to tell whether local edits differ from the running hunt. */
function canon(p: HuntingPolicy): string {
  const full: Record<string, unknown> = {
    groupSearch: 'normal', chiefs: false, tempo: 'efficient', scoutFocus: 'mixed', engage: 'all', lowHpSwordSkills: 'opportunistic', partyOrder:'formation', recoverIn: 'field', ...p,
    breakAt: breaksAt(p), restAt: restLine(p), rest: undefined, repairAt: repairLine(p), spareWeapons: p.spareWeapons !== false,
  };
  if (p.monsterRules) full.monsterRules = [...p.monsterRules].sort((a, b) => a.monsterId.localeCompare(b.monsterId));
  return JSON.stringify(full, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value);
}

/** The page has a set of views in town, where one gets ready, and another in the field, where one watches and leads. */
const IN_TOWN = ['grounds', 'doctrine', 'monsters'] as const;
const IN_FIELD = ['fight', 'report', 'doctrine', 'monsters'] as const;
type View = (typeof IN_TOWN)[number] | (typeof IN_FIELD)[number];
/** which view a link to a part of the page has to open */
const homeOf = (id: string): View | undefined => (id.startsWith('doctrine-') || id === 'combat-doctrine' ? 'doctrine'
  : id.startsWith('timetable-') || id === 'monster-rules' ? 'monsters' : id.startsWith('ground-') ? 'grounds' : undefined);

export function HuntingPage() {
  const { data, mutate } = useGame(), beast = data?.around?.beast;
  const c = data?.character;
  const [places, setPlaces] = useState<HuntingAreasResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { hash, search } = useLocation();
  // a link from the party page names the ground a member is on
  const [areaId, setAreaId] = useState<string | null>(() => new URLSearchParams(search).get('area'));
  const [policy, setPolicy] = useState<HuntingPolicy | null>(c?.huntingPolicy ?? null);
  /** a lethal departure waiting for a yes: into the chosen ground, or on foot to a town */
  const [confirm, setConfirm] = useState<'hunt' | 'apply' | TownPlaceView | null>(null);
  /** what is being asked of the server, and what it refused: 'hunt', or the town one wanted to walk to */
  const [pending, setPending] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ what: string; text: string } | null>(null);
  const [applyState, setApplyState] = useState<{ busy: boolean; error: string | null; done: boolean }>({ busy: false, error: null, done: false });
  const knowledge = data?.knowledge.fragments ?? 0;
  const huntingNow = c?.activity?.type === 'hunting';
  const currentArea = huntingNow ? c.activity?.areaId : null;
  /** a walk from town to town crosses a ground without choosing it */
  const onTrip = c?.activity?.walk?.kind === 'trip';
  const floor = c?.floor, here = c?.town.id;
  const busy = pending !== null;
  const loadId = useRef(0);
  const wide = useWide();
  const navigate = useNavigate();
  const [view, setView] = useView<View>(huntingNow ? IN_FIELD : IN_TOWN, homeOf, places !== null);
  /** the one setting whose controls are open, and the one species; a link may ask for either */
  const [setting, setSetting] = useState<string | null>(null);
  const [species, setSpecies] = useState<string | null>(null);
  useEffect(() => {
    if (hash.startsWith('#doctrine-')) setSetting(hash.slice(1));
    if (hash.startsWith('#timetable-')) setSpecies(hash.slice(1));
    if (hash.startsWith('#ground-')) setAreaId(hash.slice('#ground-'.length));
  }, [hash]);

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
  const apply = async (acknowledgeRisk = false) => {
    setApplyState({ busy: true, error: null, done: false });
    const err = await mutate(() => api.updateHuntPolicy(draft, !huntingNow, acknowledgeRisk));
    setApplyState({ busy: false, error: err ? errText(err) : null, done: !err });
    if (!err) setSetting(null);
  };
  const unsaved = !huntingNow && !!c.huntingPolicy && canon(draft) !== canon(c.huntingPolicy);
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
  /** the ground as one would go there now: whoever looks for trouble finds it (A63) */
  const hunters = mates.length + 1;
  const risk = area && riskWith(area.risk, draft, hunters);
  const needsConfirm = !!risk && isRisky(risk);
  /** the danger is what one goes looking for, not the ground */
  const seeking = !!area && !isRisky(area.risk);
  /** what is about to be applied is more dangerous than what the hunt goes by */
  const riskier = !!active && !!area && goesFurther(area.risk, active, draft, hunters);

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
    // out of the gate one watches: the view that was open in town is not the one to go on with
    else {
      setSetting(null);
      setSpecies(null);
      void navigate({ search: '', hash: '' }, { replace: true });
    }
  };
  const askOrGo = (what: 'hunt' | TownPlaceView, risky: boolean) => (risky ? setConfirm(what) : void setOut(what, false));
  const disabledReason = !weapon ? ko.hunting.noWeapon : !area ? ko.hunting.area : null;
  const trip = confirm !== 'hunt' && confirm !== 'apply' ? confirm : null;

  const H = ko.hunting;
  const failed = loadError && (
    <div className="hunt-pad">
      <StatusLine tone="danger" role="alert">{loadError}</StatusLine>
      <Button size="sm" onClick={() => void load()}>{ko.common.retry}</Button>
    </div>
  );
  const applyError = applyState.error && <StatusLine tone="danger" role="alert">{applyState.error}</StatusLine>;

  const grounds = () => (
    <Plate title={H.areas(c.floor)} headingLevel="h1" meta={<FloorPicker titled />} flush className="grounds">
      {failed || (!places || !areas ? <div className="hunt-pad"><Skeleton rows={6} /></div>
        : areas.length === 0 ? <EmptyState>{H.noAreas}</EmptyState> : (
          <div className="grounds-body">
            <div className="grounds-list">
              <ul className="htown-list" aria-label={H.areas(c.floor)}>
                {places.towns.map((t) => {
                  const around = areas.filter((a) => (a.towns[0]?.id ?? places.towns[0]?.id) === t.id);
                  return (
                    <TownGrounds
                      key={t.id} town={t} count={around.length} folds={!wide && !t.here} open={around.some((a) => a.id === area?.id)} trouble={around.some((a) => a.now?.trouble)} beast={around.some((a) => a.id === beast?.area?.id) ? beast!.nameKo : undefined} busy={pending === t.id} blocked={weapon ? null : K.needWeapon}
                      error={refused?.what === t.id ? refused.text : null} onTravel={() => askOrGo(t, isRisky(t.via!.risk))}
                    >
                      {around.map((a) => (
                        <HuntingLocation key={a.id} area={a} name="hunting-area" selected={a.id === area?.id} onSelect={() => setAreaId(a.id)} aside={wide} />
                      ))}
                      {!around.length && <li className="hunt-lead faint">{K.noGrounds}</li>}
                    </TownGrounds>
                  );
                })}
              </ul>
              <div className="hunt-lead">
                <p className="faint">{K.more}</p>
                <Why label={H.how}><p>{H.lead}</p><p>{H.walk.lead}</p><p>{K.shared}</p></Why>
              </div>
            </div>
            {wide && area && (
              <section className="grounds-detail" aria-labelledby="ground-title" key={area.id}>
                <h3 id="ground-title">{area.nameKo}</h3>
                <GroundDetail area={area} />
              </section>
            )}
          </div>
        ))}
    </Plate>
  );

  const settings = () => (
    <HuntSettings
      c={c} policy={draft} active={active} onChange={edit} open={setting} onOpen={setSetting} potions={potions} crystals={crystals}
      moves={moves} all={allMoves} proficiency={weaponSlotted ? weaponSlotted.proficiency : null} basicMs={mine?.basicMs}
      weapon={weapon?.weapon?.type ?? null} role={role} hunters={hunters}
      enemies={(area?.knownMonsters ?? []).flatMap((m) => (m.intervalMs === null ? [] : [{
        id: m.id, nameKo: m.nameKo, intervalMs: m.intervalMs, windupMs: m.moves.find((x) => x.key === 'basic')?.windupMs ?? null,
      }]))}
      party={<>
        {lanes.length > 1 && <><p className="tac-label">{ko.kit.party}</p><p className="faint">{ko.kit.partyLead}</p><PartyTimeline lanes={lanes} tempo={fieldPolicy.tempo} /></>}
        {lead && <p><Link to="/party#npc-plan">{lead.name}의 사냥 지휘 · {accepted ? PARTY_ORDER_INFO[lead.order].name + ' 수락함' : '제안 보기'}</Link></p>}
        {partyLeader && !accepted && <>
          <label className="tac-label" htmlFor="party-order">조건부 파티 지휘</label>
          <p className="faint">통솔력 {(c.abilityPractice?.leadership?.value??0).toFixed(2)} · 전술 설계 {(c.abilityPractice?.tacticalPlanning?.value??0).toFixed(2)}</p>
          <select id="party-order" className="select" value={draft.partyOrder??'formation'} onChange={ev=>edit({...draft,partyOrder:ev.target.value as PartyOrder})}>
            {PARTY_ORDERS.map(o=><option key={o} value={o} disabled={!canUsePartyOrder(o,c.abilityPractice,partyLeader)}>{PARTY_ORDER_INFO[o].name}{o==='formation'?'':` (통솔 ${PARTY_ORDER_INFO[o].leadership} / 전술 ${PARTY_ORDER_INFO[o].planning})`}</option>)}
          </select>
          <p className="faint">{PARTY_ORDER_INFO[draft.partyOrder??'formation'].description} 기존 동의, 체력, 위치 및 행동 준비 제한은 유지됩니다.</p>
        </>}
      </>}
    />
  );

  const monsters = () => (<>
    {huntingNow && failed}
    {(area?.fruitKnown || area?.flowerKnown) && <Plate title={H.nepenthes.title}>
      {area.flowerKnown && <p>{H.nepenthes.flower}</p>}
      {area.fruitKnown && <>
        <p>{H.nepenthes.fruit}</p>
        <label className="fruit-order">{H.nepenthes.response}
          <select className="select" value={draft.fruitResponse ?? 'precise'} disabled={busy || applyState.busy}
            onChange={e => edit({ ...draft, fruitResponse: e.target.value as HuntingPolicy['fruitResponse'] })}>
            {(['precise', 'avoid', 'normal'] as const).map((id) => <option key={id} value={id}>{H.nepenthes.opts[id]}</option>)}
          </select>
        </label>
      </>}
    </Plate>}
    {area && weapon?.weapon ? <MonsterRules area={area} moves={moves} weapon={weapon.weapon.type} open={species} onOpen={setSpecies}
      attributes={c.attributes} practice={c.abilityPractice} positionOverride={fieldPolicy.position} role={role} weaponIntervalMs={weaponIntervalMs}
      policy={draft} onChange={edit} busy={busy || applyState.busy} />
      : <Plate title={H.rules.title} id="monster-rules"><EmptyState>{weapon ? H.rules.empty : H.noWeapon}</EmptyState></Plate>}
  </>);

  const a = huntingNow ? c.activity! : null;
  const fight = () => (
    <Plate title={H.views.fight} bare className="fight">
      {a?.stage ? (
        <HuntingStage
          outfit={equippedLook(c)} key={a.startedAt} companions={a.companions} hp={c.hp} maxHp={c.maxHp} stage={a.stage}
          areaName={a.locationNameKo ?? ''} phase={a.phase ?? 'hunting'} trip={onTrip}
        />
      ) : <Skeleton rows={6} />}
    </Plate>
  );
  const report = () => (
    <div className="report">
      <Plate title={H.report} id="hunt-report">{a?.report ? <HuntReport a={a} /> : <EmptyState>{H.reportEmpty}</EmptyState>}</Plate>
      <div className="report-side">
        <Plate title={H.party.title} id="hunt-companions"><Companions companions={a?.companions ?? []} /></Plate>
        <StoryGlance />
        <ErrandGlance />
      </div>
    </div>
  );
  const show: Record<View, () => ReactNode> = { grounds, doctrine: settings, monsters, fight, report };
  const tabs = (huntingNow ? IN_FIELD : IN_TOWN).map((id) => ({ id, label: H.views[id] }));

  const side = a ? (<>
    <div className="board-card">
      <Plate title={ko.dashboard.currentActivity} bare tone={a.risk === 'immediate' ? 'danger' : 'default'}>
        <HuntStatus c={c} a={a} />
        <dl className="facts num">
          <div><dt>{H.supplies}</dt><dd>{H.potions(potions)} · {H.crystals(crystals)}</dd></div>
          <div><dt>{H.weapon}</dt><dd>{weapon ? <>{weapon.nameKo}{weapon.weapon && <> · <Link to="/equipment">{ko.equipment.durability} {weapon.weapon.durability}/100</Link></>}</> : ko.equipment.none}</dd></div>
        </dl>
        {countRules(active) > 0 && <p><Link to="/hunting#monster-rules">{H.rules.count(countRules(active))}</Link></p>}
        <SkipTime minutes={[1, 60]} />
      </Plate>
    </div>
    <div className="board-act">
      {(dirty || applyState.error || view === 'doctrine') && (
        <div className="hunt-apply" aria-live="polite">
          {dirty && <StatusLine tone="caution">{ko.doctrine.dirty}</StatusLine>}
          {applyError}
          <div className="hunt-start-row">
            {dirty && active && <Button onClick={() => edit(active)}>{ko.doctrine.revert}</Button>}
            <Button kind="primary" busy={applyState.busy} disabledReason={dirty ? null : ko.doctrine.noChanges} onClick={() => (riskier ? setConfirm('apply') : void apply())}>{ko.doctrine.apply}</Button>
          </div>
        </div>
      )}
      {applyState.done && <StatusLine tone="success">{ko.doctrine.applied}</StatusLine>}
      <Recall a={a} />
    </div>
  </>) : (<>
    <div className="board-card">
      <Departure
        c={c} area={area ?? null} policy={draft} potions={potions} crystals={crystals} mates={mates} unslotted={!weaponSlotted}
        forecast={policy.engage === 'scout' ? null : H.packForecast(mates.length + 1, group.min, group.max)}
      />
    </div>
    <div className="board-act hunt-start">
      {area && <Target area={area} risk={risk!} />}
      <AttitudeChoice policy={draft} onChange={edit} hunters={hunters} potions={potions} disabled={busy} />
      <LimitsLine policy={draft} potions={potions} />
      {weapon?.weapon && weapon.weapon.durability <= repairLine(draft) ? <RepairFirst weapon={weapon} /> : weaponless(c) ? <BasicWeapon /> : <Button
        kind="primary" icon={<Swords aria-hidden="true" strokeWidth={1.75} />} busy={pending === 'hunt' && !confirm}
        disabledReason={disabledReason} onClick={() => askOrGo('hunt', needsConfirm)}
      >
        {H.start}
      </Button>}
      {refused?.what === 'hunt' && <StatusLine tone="danger" role="alert">{refused.text}</StatusLine>}
      {unsaved && <Button kind="quiet" size="sm" busy={applyState.busy} disabled={busy} onClick={() => void apply()}>{H.save}</Button>}
      {applyError}
      {applyState.done && <StatusLine tone="success">{H.saved}</StatusLine>}
    </div>
  </>);

  return (
    <>
      {view !== 'grounds' && <h1 className="sr-only">{ko.nav.hunting}</h1>}
      <Board className={a ? 'hunt-field' : 'hunt-town'} side={side} sideLabel={a ? ko.dashboard.currentActivity : H.prepare}>
        <ViewTabs label={H.views.label} tabs={tabs} value={view} onChange={setView} />
        <ViewPanel view={view}>{show[view]()}</ViewPanel>
      </Board>
      <ConfirmDialog
        open={confirm !== null} cancelLabel={ko.hunting.cancel} title={trip ? K.confirmTitle : confirm === 'apply' ? H.attitude.applyTitle : seeking ? H.attitude.goTitle : ko.hunting.confirmTitle}
        confirmLabel={trip ? K.confirmGo : confirm === 'apply' ? H.attitude.applyGo : ko.hunting.confirmGo}
        busy={busy || applyState.busy} onCancel={() => setConfirm(null)}
        onConfirm={() => { if (confirm === 'apply') void apply(true).then(() => setConfirm(null)); else if (confirm) void setOut(confirm, true); }}
      >
        {trip ? <p className="confirm-target"><strong>{K.goTo(trip.nameKo)}</strong> <span>{K.via(trip.via!.nameKo)}</span> <RiskBadge level={trip.via!.risk} /></p>
          : area && <p className="confirm-target"><strong>{area.nameKo}</strong> <RiskBadge level={risk!} /></p>}
        <p>{trip ? K.confirmBody : confirm === 'apply' ? H.attitude.applyBody : seeking ? H.attitude.goBody : ko.hunting.confirmBody}</p>
        <AloneAgainstGroups policy={draft} hunters={hunters} />
        <ul className="confirm-list">
          {!trip && policy.engage !== 'scout' && <li>{H.attitude.title}: {attitudeName(draft)}{draft.chiefs && ` · ${ko.doctrine.chiefs} ${ko.doctrine.chiefsOpts.on}`}</li>}
          {!trip && policy.engage !== 'scout' && <li>{ko.doctrine.groupSearch}: {ko.doctrine.searchModes[policy.groupSearch ?? 'normal']} · {ko.hunting.packForecast(mates.length + 1, group.min, group.max)}</li>}
          <li>{ko.hunting.potionAt} HP {policy.potionAt}% · {ko.hunting.potions(potions)}</li>
          <li>{ko.hunting.rest.start} {restsAt > 0 ? ko.hunting.rest.at(restsAt) : ko.hunting.rest.never} · {ko.hunting.rest.whereHint[policy.recoverIn ?? 'field']}</li>
          <li>{ko.hunting.disengageAt[policy.recoverIn ?? 'field']} HP {policy.disengageAt}%</li>
          <li>{ko.hunting.retreatAt} HP {policy.retreatAt}%</li>
          <li>{policy.engage === 'scout' ? ko.doctrine.focus[policy.scoutFocus ?? 'mixed'] : ko.tactics.confirm(ko.tactics.usageOpts[policy.swordSkills])}</li>
          {countRules(draft) > 0 && <li>{ko.hunting.rules.count(countRules(draft))}</li>}
          <li>{ko.hunting.crystalAt}: {policy.crystalAt === null ? ko.hunting.crystalOff : `HP ${policy.crystalAt}% · ${ko.hunting.crystals(crystals)}`}</li>
          <li>{H.repair.at}: {H.repair.line(repairLine(policy))}</li>
          {!trip && area && <li>{area.knownMonsters.length === 0 ? ko.hunting.noKnownMonsters : `${ko.hunting.knownMonsters}: ${area.knownMonsters.map((m) => m.nameKo).join(', ')}`}</li>}
        </ul>
        <p className="confirm-note">{ko.hunting.policyNote}</p>
      </ConfirmDialog>
    </>
  );
}
