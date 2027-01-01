import { and, eq, isNull, lt, or } from 'drizzle-orm';
import {
  BOSS_BASICS, BOSS_PATTERNS, bossPhases, fieldInterval,
  BALANCE, CHART, ENCOUNTERS, FLOORS, HUNTING_AREAS, PATTERN_NAMES, affinityBand, getMonster, habitsOf, type AttackPattern, type HuntingAreaDef, type MapTerrain, type MonsterAbility, type MonsterDef,
} from '@aincrad/game-data';
import { cellFragment, getTown, townFragment, townKnown, townsAround, type Confidence } from '@aincrad/game-engine';
import {
  ko, type AreaMapView, type ChestView, type FactCategory, type FactSlotView, type FragmentState, type KnowledgeResponse, type MapCellView,
  type MapTerrainView, type MonsterKnowledgeView,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { accounts } from '../db/schema.ts';
import { itemName } from './inventory.ts';
import { chestViews } from './chests.ts';
import { sightViews } from './sights.ts';
import { trailProgress, openFieldFloor, fieldKnowledge, seenEnemyHp, type KnownFact } from './knowledge.ts';
import { recentKnowledge } from './recentKnowledge.ts';
import { barredNow } from './barred.ts';

const k = ko.knowledge;
const v = k.value;

const TERRAIN: Record<MapTerrain, MapTerrainView> = {
  E: 'entrance', P: 'path', G: 'grass', T: 'thicket', R: 'rock', W: 'water', D: 'den', C: 'camp',
};
const SCENE_BASE: Record<HuntingAreaDef['scene'], MapTerrainView> = { meadow: 'grass', forest: 'thicket', ruins: 'rock', crag: 'rock', marsh: 'grass' };
const RANK: Record<Confidence, number> = { observed: 1, inferred: 2, verified: 3 };
const best = (a: Confidence | undefined, b: Confidence) => (!a || RANK[b] > RANK[a] ? b : a);
const bucket = (x: number, lo: number, hi: number) => (x < lo ? 'low' : x > hi ? 'high' : 'mid') as 'low' | 'mid' | 'high';
const secs = (ms: number, digits: number) => (ms / 1000).toFixed(digits);

/**
 * Map of one area. Unknown cells are sent as bare coordinates. Dens and camps look like their surroundings until
 * the cell is known well enough (inferred) to tell.
 */
export function areaMapView(area: HuntingAreaDef, known: Map<string, KnownFact>, seenAt: Date | null): AreaMapView {
  const cells: MapCellView[] = [];
  let explored = 0;
  let newCount = 0;
  let dens = 0;
  let camp = false;
  area.map.forEach((row, y) => [...row].forEach((code, x) => {
    const f = known.get(cellFragment(area.id, x, y));
    if (!f) {
      cells.push({ x, y, state: 'unknown' });
      return;
    }
    explored += 1;
    const isNew = !seenAt || f.changedAt > seenAt;
    if (isNew) newCount += 1;
    let terrain = TERRAIN[code as MapTerrain];
    const sure = RANK[f.confidence] >= RANK.inferred;
    if ((terrain === 'den' || terrain === 'camp') && !sure) terrain = SCENE_BASE[area.scene];
    if (terrain === 'den') dens += 1;
    if (terrain === 'camp') camp = true;
    cells.push({ x, y, state: f.confidence, terrain, observations: f.observations, isNew });
  }));
  const effects = [
    ...(camp ? [k.effect.camp] : []),
    ...(dens > 0 ? [k.effect.dens(dens)] : []),
  ];
  return {
    id: area.id, nameKo: area.nameKo, floor: area.floor, visited: known.has(`map:${area.id}:visited`),
    width: area.map[0]!.length, height: area.map.length, cells, explored, total: cells.length, newCount, effects,
  };
}

function slot(
  key: string, category: FactCategory, labelKo: string, f: { confidence: Confidence; observations: number; changedAt: Date } | undefined,
  value: (c: FragmentState) => string, seenAt: Date | null, effect?: (c: FragmentState) => string | null,
): FactSlotView {
  if (!f) return { key, category, labelKo, state: 'unknown', valueKo: null, observations: 0, isNew: false, effectKo: null };
  return {
    key, category, labelKo, state: f.confidence, valueKo: value(f.confidence), observations: f.observations,
    isNew: !seenAt || f.changedAt > seenAt, effectKo: effect?.(f.confidence) ?? null,
  };
}

/**
 * Encyclopedia entry for a sighted monster. The slot list is the same shape for every monster (one trailing unknown
 * ability/drop slot is always present), so its length reveals nothing undiscovered. Neither do the keys: attacks, phases
 * and drops are numbered among those this account knows, because a place in the whole list would tell how many it does not.
 */
export function monsterView(mon: MonsterDef, known: Map<string, KnownFact>, seenAt: Date | null): MonsterKnowledgeView {
  const f = (fact: string) => known.get(`monster:${mon.id}:${fact}`);
  /** An attack with a name of its own: the name, then what it does, then how it can be met. */
  const named = (key: string, category: FactCategory, labelKo: string, a: Pick<MonsterAbility, 'id' | 'nameKo' | 'factKo' | 'telegraphed' | 'unblockable' | 'manner'> & { power?: number }) => {
    const notes = [a.telegraphed ? v.telegraphed : null, a.unblockable ? v.unblockable : null, a.manner ? ko.hunting.moves.manner[a.manner].name : null].filter(Boolean).join(' · ');
    return slot(key, category, labelKo, f(`ability:${a.id}`), (c) =>
      c === 'observed' ? a.nameKo : `${a.nameKo} — ${a.factKo}${c === 'verified' && notes ? ` (${notes})` : ''}`,
    seenAt, (c) => {
      // nobody gets out of the way of a call, of playing dead or of what makes off: there is no blow (A89)
      const bonus = a.power === 0 ? 0 : BALANCE.knowledge.telegraphBonus[c];
      return a.telegraphed && bonus > 0 ? k.effect.telegraph(Math.round(bonus * 100)) : null;
    });
  };
  const slots: FactSlotView[] = [];
  const grounds = Object.values(HUNTING_AREAS).filter(a => f(`habitat:${a.id}`)), habitats = grounds.map(a => a.floor);
  const spread = BALANCE.hunting.field.levelSpread;
  const power = mon.field?.atk ?? mon.atk;
  slots.push(slot('identity', 'identity', k.slot.identity, f('sighted'), (c) =>
    c === 'observed' || !habitats.length ? v.identityObserved(mon.nameKo)
      : v.levelRange(+(mon.level * (1 - spread)).toFixed(2), +(mon.level * (1 + spread)).toFixed(2)), seenAt));

  // habitat: merged over the areas where this account saw it
  let habitat: KnownFact | undefined;
  const places: string[] = [];
  for (const a of Object.values(HUNTING_AREAS)) {
    const h = f(`habitat:${a.id}`);
    if (!h) continue;
    places.push(a.nameKo);
    habitat = habitat
      ? { ...habitat, confidence: best(habitat.confidence, h.confidence), observations: habitat.observations + h.observations, changedAt: h.changedAt > habitat.changedAt ? h.changedAt : habitat.changedAt }
      : h;
  }
  slots.push(slot('habitat', 'habitat', k.slot.habitat, habitat, () => places.join(' · '), seenAt));

  // A raid records a floor boss's ordinary swing (combat-1.9) as an attack with a name of its own. Whoever knows only what
  // fights under older rules recorded keeps that, and is not told of the swing.
  const swing = BOSS_BASICS[mon.id];
  const powerB = bucket(power / Math.max(1, ...habitats), 3, 5);
  slots.push(swing && f(`ability:${swing.id}`)
    ? named('attack', 'attack', k.slot.attack, { ...swing, telegraphed: true })
    : slot('attack', 'attack', k.slot.attack, f('attack'), (c) => {
      const p = v.pattern(PATTERN_NAMES[mon.attack.pattern]);
      return c === 'observed' ? p : c === 'inferred' ? `${p} · ${v.power(v.buckets[powerB])}` : `${p} · ${v.powerExact(power)}`;
    }, seenAt));
  const period = fieldInterval(mon);
  slots.push(slot('interval', 'interval', k.slot.interval, f('interval'), (c) =>
    c === 'observed' ? v.intervalMeasuring : c === 'inferred' ? v.intervalAbout(secs(period, 1)) : v.intervalExact(secs(period, 2)),
  seenAt, (c) => (c === 'inferred' || c === 'verified' ? k.effect.interval[c] : null)));
  const defB = bucket(mon.def, 2, 4);
  slots.push(slot('defense', 'defense', k.slot.defense, f('defense'), (c) =>
    c === 'observed' ? v.defenseObserved : c === 'inferred' ? v.defenseBucket(v.buckets[defB]) : v.defenseExact(mon.def, Math.round(mon.evasion * 100)), seenAt,
    c => BALANCE.knowledge.defenseRead[c] ? `사냥 시 방어의 틈을 노려 방어력 차감 전 위력 +${Math.round(BALANCE.knowledge.defenseRead[c] * 100)}%` : null));
  // Affinity: one slot per attack type this account has tried on the monster. Which types were tried depends only on
  // the account's own weapons, so the list reveals nothing about the monster.
  for (const pattern of Object.keys(PATTERN_NAMES) as AttackPattern[]) {
    const fa = f(`affinity:${pattern}`);
    if (!fa) continue;
    const mult = mon.affinity?.[pattern] ?? 1;
    const band = affinityBand(mult);
    slots.push(slot(`affinity-${pattern}`, 'affinity', k.slot.affinity(PATTERN_NAMES[pattern]), fa, (c) =>
      c === 'observed' ? v.affinityObserved : c === 'inferred' ? v.affinityBand[band] : `${v.affinityBand[band]} · ${v.affinityExact(Math.round(mult * 100))}`,
    seenAt, (c) => (c === 'observed' || band === 'normal' ? null : band === 'resist' ? k.effect.affinityResist : k.effect.affinityWeak)));
  }
  const purB = bucket(mon.pursuit, 0.06, 0.15);
  slots.push(slot('pursuit', 'pursuit', k.slot.pursuit, f('pursuit'), (c) =>
    c === 'observed' ? v.pursuitObserved : c === 'inferred' ? v.pursuitBucket(v.pursuitBuckets[purB]) : v.pursuitExact(Math.round(mon.pursuit * 100)), seenAt));

  // Its habits, then the patterns a boss has beside them (R1.6): a slot exists only once this account has seen the attack
  const patterns = (BOSS_PATTERNS[mon.id] ?? []).filter((p) => !mon.abilities.some((ab) => ab.id === p.id))
    .map((p) => ({ ...p, telegraphed: true, unblockable: !p.guardable }));
  [...habitsOf(mon), ...patterns].filter((a) => f(`ability:${a.id}`))
    .forEach((a, i) => slots.push(named(`ability-${i}`, 'ability', k.slot.ability, a)));
  slots.push({ key: 'ability-more', category: 'ability', labelKo: k.slot.unknownAbility, state: 'unknown', valueKo: null, observations: 0, isNew: false, effectKo: null });
  // Boss phases, in the order they come: like the attacks, a slot exists only once this account has seen the change
  bossPhases(mon).filter((ph) => f(`phase:${ph.id}`)).forEach((ph, i) => {
    const attacks = (BOSS_PATTERNS[mon.id] ?? []).filter((p) => p.phases?.includes(ph.id) && f(`ability:${p.id}`)).map((p) => p.nameKo);
    const notes = [ph.joins ? v.phaseJoins(ph.joins) : null, attacks.length ? v.phaseAttacks(attacks.join(', ')) : null].filter(Boolean).join(' · ');
    slots.push(slot(`phase-${i}`, 'phase', k.slot.phase, f(`phase:${ph.id}`), (c) =>
      c === 'observed' ? `${ph.nameKo} · ${v.phaseSeen[bucket(ph.atHp, 1 / 3, 2 / 3)]}`
        : c === 'inferred' ? `${ph.nameKo} — ${v.phaseAbout[Math.round(ph.atHp * 4)]} ${ph.factKo}`
          : `${ph.nameKo} — ${v.phaseExact(seenEnemyHp(ph.atHp) / 10)} ${ph.factKo}${notes ? ` (${notes})` : ''}`, seenAt));
  });

  if (mon.id === 'littleNepenthes') {
    for (const [key, label, text] of [
      ['fruit', '붉은 열매', '휩쓸기나 내려찍기가 열매를 터뜨리면 두 개체가 합류한다. 알고 난 뒤로는 열매를 피해 공격한다. 사냥 화면에서 우회하거나 가리지 않도록 바꿀 수 있다.'],
      ['flower', '꽃 핀 개체', '밑씨는 꽃이 핀 개체에서만 얻을 수 있다.'],
    ] as const) {
      const fact = f('ability:' + key);
      if (fact) slots.push(slot(key, 'ability', label, fact, () => text, seenAt));
    }
  }
  mon.drops.filter((d) => f(`drop:${d.itemId}`)).forEach((d, i) => {
    const chance = d.chance * BALANCE.hunting.lootScale;
    slots.push(slot(`drop-${i}`, 'drop', k.slot.drop, f(`drop:${d.itemId}`), (c) =>
      d.itemId === 'nepenthesOvule' ? itemName(d.itemId) + ' · 꽃 핀 개체 한정' : c === 'observed' ? itemName(d.itemId)
        : c === 'inferred' ? `${itemName(d.itemId)} · ${v.dropRate(v.rarity[bucket(chance, 0.08, 0.25)])}`
          : `${itemName(d.itemId)} · ${v.dropExact((chance * 100).toFixed(0))}`, seenAt));
  });
  slots.push({ key: 'drop-more', category: 'drop', labelKo: k.slot.unknownDrop, state: 'unknown', valueKo: null, observations: 0, isNew: false, effectKo: null });

  // a floor boss and its guard stand on no ground: the raid page of their floor names them to whoever has seen them (encounterView)
  const guarded = f('sighted') ? ENCOUNTERS.filter((e) => e.boss && e.enemies.some((x) => x.monsterId === mon.id)).map((e) => e.floor) : [];
  return {
    id: mon.id, nameKo: mon.nameKo, sprite: mon.art ?? mon.sprite, floors: [...new Set(habitats.length ? habitats : guarded)], places: grounds.map((a) => ({ id: a.id, nameKo: a.nameKo })), isNew: slots.some((s) => s.isNew),
    slots, known: slots.filter((s) => s.state !== 'unknown').length,
  };
}

/**
 * The slots of `monsterView` that show any of these facts, by key: what a purchase changed. Asked of the view itself, by
 * making those facts the only new ones, so that the two agree whatever slots there are. A fact without a slot is left out.
 */
export function slotsShowing(mon: MonsterDef, known: Map<string, KnownFact>, facts: string[]): string[] {
  const before = new Date(0), after = new Date(1);
  const asked = new Set(facts);
  const marked = new Map([...known].map(([id, f]) => [id, { ...f, changedAt: asked.has(id) ? after : before }]));
  return monsterView(mon, marked, before).slots.filter((s) => s.isNew).map((s) => s.key);
}

export async function knowledgeSeenAt(db: Db | Tx, accountId: string) {
  const [acc] = await db.select({ seenAt: accounts.knowledgeSeenAt }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
  return acc?.seenAt ?? null;
}

/** The places of every open floor that the account knows, and where they lie. Of the others nothing is told, not that they are there. */
function floorCharts(open: HuntingAreaDef[], known: Map<string, KnownFact>, seenAt: Date | null, floor: number, chests: (areaId: string) => ChestView[]): Pick<KnowledgeResponse, 'areas' | 'towns'> {
  const knows = (town: string) => townKnown(town, (f) => known.has(f)), ids = new Set(open.map((a) => a.id));
  const fresh = (f: KnownFact | undefined) => !!f && (!seenAt || f.changedAt > seenAt);
  return {
    areas: open.map((a) => ({
      ...areaMapView(a, known, seenAt), at: CHART[a.id]!, scene: a.scene, chests: chests(a.id), sights: sightViews(a.id, known),
      towns: townsAround(a).filter((t) => knows(t.town)).map((t) => ({ id: t.town, nameKo: getTown(t.town)!.nameKo, bouts: t.bouts })),
      ...(a.trail && ids.has(a.trail.from) && { from: a.trail.from }),
    })),
    towns: Object.values(FLOORS).filter((f) => f.floor <= floor).flatMap((f) => f.towns.filter((t) => knows(t.id)).map((t) => (
      { id: t.id, nameKo: t.nameKo, floor: f.floor, noteKo: t.noteKo, safeZone: t.safeZone, isNew: fresh(known.get(townFragment(t.id))), at: CHART[t.id]! }))),
  };
}

export async function knowledgeView(db: Db | Tx, accountId: string, now: Date): Promise<KnowledgeResponse> {
  const seenAt = await knowledgeSeenAt(db, accountId);
  const floor = await openFieldFloor(db);
  const known = await fieldKnowledge(db, accountId), barred = await barredNow(db);
  const byState: Record<FragmentState, number> = { observed: 0, inferred: 0, verified: 0 };
  for (const f of known.values()) byState[f.confidence] += 1;
  const keys = new Set(known.keys());
  const monsterIds = new Set<string>();
  for (const id of known.keys()) {
    const m = /^monster:([^:]+):sighted$/.exec(id);
    if (m) monsterIds.add(m[1]!);
  }
  const areas = Object.values(HUNTING_AREAS).filter(a => a.floor <= floor && trailProgress(a, keys, barred).open);
  const recent = recentKnowledge(known, seenAt, areas);
  const told = (kind: 'lead' | 'step' | 'ending') => [...keys].filter((id) => /^quest:[^:]+:([a-z]+)/.exec(id)?.[1] === kind).length;
  return {
    summary: { total: known.size, byState, newCount: recent.reduce((n, r) => n + r.count, 0), seenAt: seenAt?.toISOString() ?? null, asOf: now.toISOString() },
    recent,
    stories: { heard: told('lead'), steps: told('step'), endings: told('ending') },
    ...floorCharts(areas, known, seenAt, floor, await chestViews(db, accountId, known)),
    monsters: [...monsterIds].map((id) => getMonster(id)).filter((m): m is MonsterDef => Boolean(m)).map((m) => monsterView(m, known, seenAt)),
  };
}

/** What was known by then has been looked at. It only ever goes forward: an answer that was long under way takes nothing back. */
export async function markKnowledgeSeen(db: Db, accountId: string, at: Date) {
  await db.update(accounts).set({ knowledgeSeenAt: at })
    .where(and(eq(accounts.id, accountId), or(isNull(accounts.knowledgeSeenAt), lt(accounts.knowledgeSeenAt, at))));
}


