import { ko, type LearnedRange, type HuntingAreaView, type MonsterMoveView, type RiskLevel } from '@aincrad/shared';
import { fieldInterval, BALANCE, HUNTING_AREAS, PATTERN_NAMES, getMonster, monsterRole, type HuntingAreaDef, type MonsterDef, type MoveTiming } from '@aincrad/game-data';
import { atLeast, boutsToGround, cellFragment, moveConditions, fieldGrowthScale, fieldReference, fieldXpScale, fieldMonster, gateTown, getTown, mended, townsAround, type WorkStanding } from '@aincrad/game-engine';
import { trailProgress, type Facts, type KnownFact } from './knowledge.ts';
import { monsterView } from './knowledgeViews.ts';
import { reachFrom } from './towns.ts';
import type { Barred } from './barred.ts';
import { habitsOf } from '@aincrad/game-data';

/**
 * Risk shown to the player. Uses only (a) the area's public reputation and (b) what this account has actually
 * observed. Hidden monster data never influences it, so the badge cannot leak undiscovered information.
 */
export function estimateAreaRisk(area: HuntingAreaDef, known: Facts, level: number): RiskLevel {
  if (area.safeZone) return 'safeZone';
  if (!known.has(`map:${area.id}:visited`)) return area.risk === 'low' ? 'low' : area.risk === 'high' ? 'high' : 'uncertain';
  const seen = area.spawns.map((s) => getMonster(s.monsterId)!).filter((m) => known.has(`monster:${m.id}:sighted`));
  if (seen.length === 0) return area.risk === 'low' ? 'low' : 'uncertain';
  const maxSeen = Math.max(...seen.map(m => fieldMonster(area, m, 1).level));
  if (maxSeen >= level + 3) return 'high';
  if (area.risk === 'high') return maxSeen <= level - 3 ? 'uncertain' : 'high';
  if (maxSeen <= level - 1) return 'low';
  return 'uncertain';
}

/** Ground one is let onto only after saying that one knows. */
export const needsWord = (risk: RiskLevel) => risk === 'high' || risk === 'uncertain' || risk === 'immediate';

/** Rounds to the nearest 100 ms ("about 1.0 s"). */
const about = (ms: number) => Math.round(ms / 100) * 100;

// Send bucket edges, never a symmetric range around a hidden exact value.
function learned(value:number,f:KnownFact,stat=false):LearnedRange {
  const confidence=f.confidence;
  if(confidence==='verified')return {low:value,high:value,confidence};
  const width=stat ? (confidence==='observed'?5:2) : (confidence==='observed'?500:100);
  const low=stat ? Math.floor((value-1)/width)*width+1 : Math.max(0,Math.round(value/width)*width-width/2);
  return {low,high:stat?Math.min(20,low+width-1):low+width,confidence};
}

function intelligence(mon:MonsterDef,facts:Map<string,KnownFact>){
  const fact=(key:string)=>facts.get(`monster:${mon.id}:${key}`);
  const attack=fact('attack'),interval=fact('interval'),sight=fact('sighted');
  const fields=[
    ['순발력','quickness',interval],['보법','footwork',interval],
    ['정밀성','precision',attack],['기만성','deception',attack],
    ['균형','poise',sight],['압박','pressure',attack],
  ] as const;
  return {
    ...(interval && {interval:learned(fieldInterval(mon),interval)}),
    ratings:fields.flatMap(([name,key,source])=>source?[{name,band:learned(mon.stats[key],source,true)}]:[]),
  };
}

/**
 * The moves this account has seen a monster use (basic attack once its attack fact is known, abilities once their
 * fact is). Precision follows the fact's confidence; nothing is sent for a move not yet seen.
 */
export function monsterMoves(m: MonsterDef, facts: Map<string, KnownFact>): MonsterMoveView[] {
  const out: MonsterMoveView[] = [];
  const add = (key: string, fact: string, breakKey: string, nameKo: string, pattern: string | null, timing: MoveTiming, unblockable: boolean, manner?: MonsterMoveView['manner']) => {
    const f = facts.get(`monster:${m.id}:${fact}`);
    if (!f) return;
    const w = timing.windupMs;
    const band = w >= BALANCE.hunting.readMinMs ? 'long' : w >= 400 ? 'mid' : 'short';
    const precise = (ms: number) => (f.confidence === 'verified' ? ms : f.confidence === 'inferred' ? about(ms) : null);
    // The break fact records attempts (a Sword Skill landing inside this wind-up). Its result is known from inferred
    // on, exactly as the character itself uses it (engine `expectsBreak`).
    const tried = facts.get(`monster:${m.id}:break:${breakKey}`);
    const sure = tried && tried.confidence !== 'observed';
    out.push({
      key, nameKo, patternKo: pattern, state: f.confidence, band, windupMs: precise(w), recoverMs: precise(timing.recoverMs),
      moveId: breakKey, windup:learned(w,f),recovery:learned(timing.recoverMs,f),
      swordSkill:!!m.abilities.find(ab=>ab.id===breakKey)?.swordSkill,
      breakable: sure ? (timing.breakable ? 'yes' : 'no') : tried ? 'testing' : null,
      unblockable: f.confidence === 'verified' && unblockable,
      // told with what the move does (`factKo`), and that is known from the same moment on
      ...(manner && f.confidence !== 'observed' && { manner }),
    });
  };
  add('basic', 'attack', 'basic', ko.hunting.moves.basic, PATTERN_NAMES[m.attack.pattern], m.timing, false);
  // numbered by what is sent, not by the species' full list: a gap would tell of a move not yet seen. Playing dead is no move to time (A89).
  for (const ab of m.abilities) if (ab.manner !== 'feign') add(`move-${out.filter((x) => x.key !== 'basic').length}`, `ability:${ab.id}`, ab.id, ab.nameKo, ab.attack ? PATTERN_NAMES[ab.attack.pattern] : null, ab.timing, Boolean(ab.unblockable), ab.manner);
  return out;
}

const trainingHints = {
  quickness: '순발력 → 반사신경', footwork: '기동성 → 동체시력', precision: '정밀성 → 거리감',
  deception: '기만성 → 예측력', poise: '자세 안정성 → 근력', pressure: '압박감 → 침착성',
} satisfies Record<keyof MonsterDef['stats'], string>;

function practiceHint(m: MonsterDef) {
  return (Object.keys(trainingHints) as (keyof typeof trainingHints)[])
    .sort((a, b) => m.stats[b] - m.stats[a]).slice(0, 2).map(key => trainingHints[key]).join(' · ');
}

function roleHint(m: MonsterDef, facts: Map<string, KnownFact>) {
  if (m.id === 'forestWasp') return { roleHint: '수풀 매복 · 무리 탐색을 소극적으로 설정하거나 정보수집을 하면 위쪽을 살펴 기습을 줄입니다.' };
  const role = monsterRole(m.role);
  return facts.get(`monster:${m.id}:${m.hintAt ?? role.evidence}`)?.confidence === 'verified'
    ? { roleHint: `${role.nameKo} · ${m.hintKo ?? role.cueKo}` } : {};
}

/** What the ways on from a ground have come to: those found by name, and how far the next one is off. */
function trailHint(from: HuntingAreaDef, areas: HuntingAreaDef[], known: Facts, barred: Barred): string | undefined {
  const ways = areas.filter((a) => a.trail?.from === from.id).map((a) => ({ a, cells: a.trail!.cells, ...trailProgress(a, known, barred) }));
  const found = ways.filter((w) => w.open), next = ways.filter((w) => !w.open && !barred.has(w.a.id)).sort((x, y) => x.cells - y.cells)[0];
  return [
    ...(found.length ? [ko.hunting.trail.open(found.map((w) => w.a.nameKo).join(', '))] : []),
    ...(next ? [ko.hunting.trail.next(Math.min(next.count, next.cells), next.cells)] : []),
  ].join(' · ') || undefined;
}

/** The more dangerous the ground, the sooner something finds whoever rests there (balance.ts, `hunting.rest.found`). */
const restRaids = (risk: RiskLevel): HuntingAreaView['rest']['raids'] =>
  ({ safeZone: 'rare', low: 'rare', uncertain: 'some', high: 'often', immediate: 'often' } as const)[risk];
/** A camp spot or water on this ground that the map shows well enough to use, as the hunt itself judges it. */
const hasPlace = (a: HuntingAreaDef, kind: 'C' | 'W', facts: Map<string, KnownFact>) =>
  a.map.some((row, y) => [...row].some((cell, x) => cell === kind && atLeast(facts.get(cellFragment(a.id, x, y))?.confidence, 'inferred')));

/**
 * The hunting grounds of one floor that the character knows the way to, seen from the town it stands in. `facts` is what it
 * can act on; `told` names the companion for what it has only been told (A44).
 */
export function areaViews(
  facts: Map<string, KnownFact>, level: number, floor: number, seenAt: Date | null, barred: Barred, here = gateTown(floor), told: Map<string, string> = new Map(), works: readonly WorkStanding[] = [],
): HuntingAreaView[] {
  const known = new Set(facts.keys());
  const { knows, open, routes } = reachFrom(floor, here, facts, barred, works);
  const own = { has: (id: string) => facts.has(id) && !told.has(id) };
  const areas = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor).map((a) => mended(a, works));
  /** the companion without whose map this ground would not be found */
  const guide = (a: HuntingAreaDef) => (trailProgress(a, own, barred).open ? undefined
    : told.get(`map:${a.id}:visited`) ?? [...told].find(([id]) => id.startsWith(`map:${a.trail!.from}:`))?.[1]);
  return areas.filter((a) => open(a.id)).map((a) => ({
    ...(trailHint(a, areas, known, barred) && { trailHint: trailHint(a, areas, known, barred) }),
    ...(guide(a) && { toldBy: guide(a) }),
    ...(a.spawns.some(s => s.monsterId === 'littleNepenthes') && {
      ...(known.has('monster:littleNepenthes:ability:fruit') && { fruitKnown: true }),
      ...(known.has('monster:littleNepenthes:ability:flower') && { flowerKnown: true }),
    }),
    id: a.id, floor: a.floor, referenceLevel: fieldReference(a.floor),
    xpRate: Math.round(fieldXpScale(a.floor, level) * 1000) / 10,
    growthRate: Math.round(fieldGrowthScale(a.floor, level) * 1000) / 10,
    nameKo: a.nameKo,
    publicNoteKo: a.publicNoteKo,
    risk: estimateAreaRisk(a, known, level),
    visited: own.has(`map:${a.id}:visited`),
    // Only monsters, abilities and drops this account has observed are sent to the client.
    knownMonsters: a.spawns
      .map((s) => getMonster(s.monsterId)!)
      .filter((m) => known.has(`monster:${m.id}:sighted`))
      .map((m) => ({
        id: m.id,
        nameKo: m.nameKo,
        ...(told.has(`monster:${m.id}:sighted`) && { toldBy: told.get(`monster:${m.id}:sighted`) }),
        ...(facts.get(`monster:${m.id}:attack`)?.confidence === 'verified' ? { practiceHint: practiceHint(m) } : {}),
        moves: monsterMoves(m, facts),
        conditions: moveConditions(m, key => facts.get(key)?.confidence),
        ...intelligence(m,facts),
        ...roleHint(m, facts),
        intervalMs: (() => {
          const f = facts.get(`monster:${m.id}:interval`);
          return !f || f.confidence === 'observed' ? null : f.confidence === 'verified' ? fieldInterval(m) : about(fieldInterval(m));
        })(),
        facts: monsterView(m, facts, seenAt).slots.filter((s) =>
          s.state !== 'unknown' && ['interval', 'attack', 'affinity', 'pursuit', 'ability', 'defense'].includes(s.category)),
        // what it does is told from a guess on, as the encyclopedia does: whoever has only seen it has its name
        abilities: habitsOf(m).filter((ab) => known.has(`monster:${m.id}:ability:${ab.id}`))
          .map((ab) => ({ id: ab.id, nameKo: ab.nameKo, ...(atLeast(facts.get(`monster:${m.id}:ability:${ab.id}`)?.confidence, 'inferred') && { factKo: ab.factKo }) })),
        drops: m.drops.filter((d) => known.has(`monster:${m.id}:drop:${d.itemId}`)).map((d) => d.itemId),
      })),
    crystalAllowed: a.crystalAllowed,
    rest: { raids: restRaids(a.risk), camp: hasPlace(a, 'C', facts), water: hasPlace(a, 'W', facts) },
    approachBouts: boutsToGround(a, here, routes),
    towns: townsAround(a).filter((t) => knows(t.town)).map((t) => ({ id: t.town, nameKo: getTown(t.town)!.nameKo, bouts: t.bouts })),
  }));
}
