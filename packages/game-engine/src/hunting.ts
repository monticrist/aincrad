import { monsterDefense, sidestep } from './monsterDefense.ts';
import { repairLine, weaponImpact } from './weapon.ts';
import {
  CHAIN_BASIC, CHAIN_MAX, CHAIN_WAIT, FEATURES, effectivePartyOrder, type Attributes, type HuntingPolicy, type PositionId, type RoleId, type SwitchMode, type SwordSkillUsage, type WeaponType, type FeatureId,
} from '@aincrad/shared';
import {
  BARE_HANDS, getItem, lifeGrowth, lifePercent, type LifeId, type Recipe, BALANCE, SWORD_SKILLS, fieldPackRange, basicAttack, affinityBand, getMonster, playerAttack, positionFor, styleFor, weaponSkillFor, type AttackPattern, type HuntingAreaDef,
  type MonsterAbility, type MonsterDef, type MoveTiming, type NpcAdventurerDef, type PositionDef, type StyleDef, type SwordSkillDef,
  fieldInterval, type SwordSkillEffect, type WeaponStats,
} from '@aincrad/game-data';
import { deriveSeed, Rng } from './rng.ts';
import { executionDelay, planRelay, selectSpeciesTable, swingMs } from './timing.ts';
import { speciesTables, subject, TABLE_SLOTS, withParticle, type MoveCondition, type TableSlot, type SpeciesTimetable } from '@aincrad/shared';
import { moveConditions, readingChance } from './moveConditions.ts';
import { applyImpact, bodyImpactFactor, freshPoise, phaseFactor, poiseProfile, skillImpactOf, weaponImpactOf } from './impact.ts';
import { GUARD_RULES_VERSION, guardContribution, guardWeight } from './guardClash.ts';
import { parryWindowMs, weaponParry } from './parryRules.ts';
import {
  freshWays, grownBy, hasWay, noteWay, wayBlow, wayDefence, wayFaced, wayHurt, wayImpact, wayInterval, wayLinks, wayPost, wayStruck, wayTaken,
  type Learning, type WayBlow, type WayReport,
} from './ways.ts';
import { allyAttention } from './coordination.ts';
import { bodyRadius, ringPlaces } from './occupancy.ts';
import { adventurer } from './adventurers.ts';
import type { NpcCareer } from './npcCareer.ts';
import { featureDefersUnsafeCadence, featurePreference } from './features.ts';
import { chooseSituationalTechnique, holdsForOpening, observationHoldMs, preferPartyCandidate, wantsReactiveCounter } from './featureDecision.ts';
import { evolveFeatures } from './featureEvolution.ts';
import { hitRating, parryRating, evadeRating, guardActionRating, escapeRating, awarenessRating, selfCareMultiplier, handlingMultiplier } from './statusRules.ts';
import { isToMeet, type MomentId, type NpcPlan, type WayId } from '@aincrad/shared';
import { FIST_EVERY_MS, followingBlow, handsOf } from './martial.ts';
import { atLeast, cellFragment, confidenceFor, factKind, sightFragment, surer, townFragment, type Confidence } from './knowledge.ts';
import { boutsTo, gateTown, headFor, homeBouts, nearestTown, townKnown, townsAround, walkOn, type Walk } from './roads.ts';
import { proficiencyStat, statsAtFloor } from './opponent.ts';
import { applyFloorXp, killXpMultiplier } from './xp.ts';
import { challengeFor, fieldGrowthScale, fieldLimits, fieldXpScale, FieldPractice } from './practice.ts';
import { maxHpFor } from './character.ts';
import { abilityBonus, advanceAbility, analysisBonus, openingMargin, potionCommitmentMs, shouldRestrain } from './abilityPractice.ts';
import { planTelegraphResponse, responseLatency } from './telegraphResponse.ts';
import { emptyInterruptReport, perceiveCue, tallyCue, type CueStage, type InterruptReport } from './perception.ts';
import { decideIntervention, emptyPartyPsycheReport, leaderCoordination, rallyShakenMs, type PartyPsycheReport } from './partyPsyche.ts';
import { abilityRating } from './abilityPractice.ts';
import { CAMP_FOOD, campDish, campFishing, canMake, carriedMeal, emptyCampReport, getRecipe, mealRelief, recipeBouts, type CampReason, type CampReport, type CampState } from './camp.ts';
import { breaksAt, calmLine, restHp, restsBelow, sharedWatch, strainPercent, weakened } from './restRules.ts';
import { closestMoment } from './closest.ts';
import { addStress, RECENT_SHOCKS, emptyPsycheReport, judgeShock, lethalRiskSeen, shockSeverity, shockStress, stressOf, worse, type PsycheReport, type PsychCondition } from './psyche.ts';
import { decideDeviation, effectiveDoctrine, MAX_STEP_DELAYS, decideEmergency, emptyDecisionSummary, recordDecision, selectAutomaticAction, takeTimetableStep, type Decision, type DecisionSummary, type ReactiveAssessment, type TechniqueJudgment } from './decision.ts';
import { attackBonus, learnAttack, learnRegeneration, regenerationEffect, swordSkillEffect, type AttackFamiliarity, type FamiliarityStat } from './familiarity.ts';
import { gainFieldProficiency, nextSwordSkill, unlockedSwordSkills, type RecentUse } from './proficiency.ts';
import type { SwordSkillUnlock } from './activity.ts';

/* ------------------------------------------------------------------ types */

export type { HuntingPolicy, SwordSkillUsage };

const USAGE_ORDER: readonly SwordSkillUsage[] = ['none', 'finisher', 'opportunistic', 'balanced', 'aggressive'];
/** the more cautious of two usages */
function leastOf(a: SwordSkillUsage, b: SwordSkillUsage): SwordSkillUsage {
  return USAGE_ORDER.indexOf(a) <= USAGE_ORDER.indexOf(b) ? a : b;
}

export const DEFAULT_POLICY: HuntingPolicy = {
  potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced', lowHpSwordSkills: 'opportunistic',
};
/** What a character that has never set its own policy hunts by: rested before every fight, without idling over a scratch (A48). */
export const STARTING_POLICY: HuntingPolicy = { ...DEFAULT_POLICY, restAt: 80 };
/**
 * The combat rules a hunt that starts now runs under, for `HuntState.combatRules`. The server gives them to every new hunt, and
 * whatever measures hunts has to take them from here as well: without them a hunt runs on rules nobody plays by any more.
 */
export const huntRules = (): { combatRules?: string } => (BALANCE.combat.guardClash.enabled ? { combatRules: HUNT_RULES_VERSION } : {});

/**
 * Hunts from 2026-12-28 on (A50). Everything of 'combat-1.4' (the shared foundations), and:
 * - an enemy's wind-up is an opening for whoever fights by openings or would rather wait (`BALANCE.hunting.opening`);
 * - the technique of a prepared Switch rocks the enemy again, and where the two keep time together it relieves the first hunter
 *   of the rest of the post-motion;
 * - the pair waits for each other for a short time only, in a ready stance;
 * - a clash happens only where a blow lands; the stagger of weapon styles works again.
 * Hunts already under way keep the rules they started with.
 */
const OPENING_RULES_VERSION = 'hunt-2';
/**
 * Hunts from the breaking of weapons on (A58). Everything of 'hunt-2', and:
 * - the character's weapon breaks when its durability is used up: it is gone, not just weaker;
 * - another one is drawn from the pack if there is one and the policy allows it, otherwise the character makes for a town;
 * - at a durability the policy names, the character goes home for a repair before it comes to that.
 */
const BREAKING_RULES_VERSION = 'hunt-3';
/**
 * Hunts from 2027-01-01 on (A87). Everything of 'hunt-3', and every fight is a strain of its own, however weak the opponent
 * (`BALANCE.psyche.concentration.perFight`). Camp breaks come sooner for it and calm the nerves faster. And whoever is strained is weaker in
 * everything for the length of the fight (A88, `strainPercent`), companions as well.
 */
export const HUNT_RULES_VERSION = 'hunt-4';

/** Older stored policies used 'conservative' for "finishers only". */
export function normalizePolicy(p: HuntingPolicy): HuntingPolicy {
  return (p.swordSkills as string) === 'conservative' ? { ...p, swordSkills: 'finisher' } : p;
}

/**
 * The technique rotation the policy asks for, oldest unlock first. Deterministic: weights expand into a cycle
 * (often = 3 slots, sometimes = 1), so no randomness is spent on choosing.
 */
export function swordSkillRotation<T extends { id: string }>(policy: HuntingPolicy, unlocked: readonly T[]): T[] {
  if (unlocked.length === 0) return [];
  const w = policy.swordSkillWeights;
  if (!w) {
    const chosen = policy.swordSkillId ? unlocked.find((s) => s.id === policy.swordSkillId) : undefined;
    return [chosen ?? unlocked.at(-1)!];
  }
  // A technique unlocked after the policy was saved counts as 'sometimes'.
  return unlocked.flatMap((s) => Array<T>(BALANCE.hunting.swordSkillWeight[w[s.id] ?? 'sometimes']).fill(s));
}

/**
 * What a player's character takes into a tactical battle: every technique it has learned (one set to 'never' stays
 * out) and the timeline it hunts by. Companions always brought theirs; a player used to bring only the technique the
 * hunting rotation showed first, so what practice had unlocked was missing from the raid it was practised for.
 */
export function battleTechniques<T extends { id: string }>(policy: HuntingPolicy, unlocked: readonly T[]): { skills: T[]; plan?: NpcPlan } {
  const chain = policy.chain ?? [];
  const wanted = unlocked.filter((s) => chain.includes(s.id) || policy.swordSkillWeights?.[s.id] !== 'never');
  const skills = wanted.length ? [...wanted] : [...unlocked];
  // the pinned technique, or the timeline's own, comes first
  const first = (s: T) => (chain.includes(s.id) ? chain.indexOf(s.id) : s.id === policy.swordSkillId ? 0 : CHAIN_MAX);
  skills.sort((a, b) => first(a) - first(b));
  // a step of another weapon's technique is skipped, as in the field
  const steps = chain.filter((step) => step === CHAIN_BASIC || step === CHAIN_WAIT || skills.some((s) => s.id === step));
  return { skills, ...(steps.some((step) => step !== CHAIN_WAIT) ? { plan: { steps, delayMs: 0 } } : {}) };
}

export function validatePolicy(p: HuntingPolicy): string | null {
  const pct = (v: number) => Number.isInteger(v) && v >= 0 && v <= 90;
  if (![p.potionAt, p.disengageAt, p.retreatAt].every(pct)) return 'range';
  if (p.crystalAt !== null && !pct(p.crystalAt)) return 'range';
  if (p.retreatAt > p.disengageAt) return 'retreat_above_disengage';
  // A chain names Sword Skills of any weapon (switching weapons keeps it) or a basic attack.
  if (p.chain?.some((step) => step !== CHAIN_BASIC && step !== CHAIN_WAIT && !getSwordSkillDef(step))) return 'unknown_technique';
  if (p.monsterRules?.some(rule => Object.values(speciesTables(rule)).some(plan =>
    plan?.chain.some(id => id !== CHAIN_BASIC && id !== CHAIN_WAIT && !getSwordSkillDef(id))))) return 'unknown_technique';
  return null;
}

function getSwordSkillDef(id: string): SwordSkillDef | undefined {
  return SWORD_SKILLS.find(s => s.id === id);
}

export interface HuntSkill {
  id: string;
  proficiency: number;
  recent: RecentUse;
}

export interface AllyRecovery {
  weaponDurability?: number;
  regeneration?: FamiliarityStat;
  supplies: number;
  hotMs: number;
  hotRate: number;
}

/** A weapon in hand or in the pack, as the inventory knows it. */
export interface CarriedWeapon { id: string; itemId: string }
/** One that could be drawn if the one in hand breaks (A58). */
export interface SpareWeapon extends CarriedWeapon {
  stats: WeaponStats;
  durability: number;
  /** slotted skill matching it */
  skill: HuntSkill | null;
}

export interface HuntState {
  /** ways of fighting this character has made its own (A67); absent or empty: nothing of them is in force */
  ways?: readonly WayId[];
  /** the way being trained: what the levels gained out here bring by themselves */
  learning?: Learning;
  /** the weapon in hand; `spares`: what else there is to draw, in this order (A58) */
  carried?: CarriedWeapon;
  spares?: SpareWeapon[];
  /** nothing in hand: `weapon` then holds what bare hands can do, its type plays no part */
  bare?: boolean;
  /** weapon skills laid aside with a weapon of another type during this pass, as they stood */
  laidAside?: Record<string, HuntSkill>;
  life?: Partial<Record<LifeId, number>>;
  features?: readonly FeatureId[];
  weaponDurability?: number;
  allyRecovery?: Record<string, AllyRecovery>;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  attributes: Attributes;
  familiarity: AttackFamiliarity;
  weapon: WeaponStats;
  armorDef: number;
  /**
   * R1.6b Phase D: the shared combat foundations this hunt runs under (set when the hunt starts; absent for hunts
   * started earlier, which keep their own rules to the end). 'combat-1.4': impact and poise, Switch without a stagger,
   * engagement room from bodies and weapons, cooperative defensive clashes. 'hunt-2' to 'hunt-4': HUNT_RULES_VERSION.
   */
  combatRules?: string;
  /** slotted skill matching the equipped weapon (null → no growth, no Sword Skills) */
  weaponSkill: HuntSkill | null;
  searching: HuntSkill | null;
  hiding: HuntSkill | null;
  /** martial arts in a slot (A69); absent: bare hands are only good for getting away */
  martialArts?: HuntSkill;
  potions: number;
  crystals: number;
  /** walking out to the ground, hunting there, or walking to a town */
  phase: 'approach' | 'hunting' | 'returning';
  /** bouts left on the way to a town */
  returnLeft: number;
  /** where on the roads the character is while walking (A44); absent on the ground, and in walks home begun before it existed */
  walk?: Walk;
  /** potion heal-over-time remaining (ms) and rate (HP per ms) */
  hotMs: number;
  hotRate: number;
  /** account knowledge relevant to this area (fragment id → confidence); improves judgment */
  knowledge?: Record<string, Confidence>;
  /** Exact counts when settling persisted hunts. Discoveries affect the next bout. */
  knowledgeCounts?: Record<string, number>;
  /**
   * What anybody else in the party knows and has told (A44): one of them knowing is enough, whether or not they came along.
   * It works like the character's own knowledge, but stays theirs: only what the character sees for itself is recorded.
   */
  told?: Record<string, Confidence>;
  formation?: { roster: string[]; slots: number[] };
  /** XP multiplier on a floor whose boss has fallen (A26: late-comers catch up) */
  xpMult?: number;
  /** hunting together (A30): this character's party role and the companions in the same area */
  party?: HuntParty;
  /** the named monsters of this ground the character has set out after (A47), as long as they stand */
  quarry?: string[];
  /** creatures of this ground the character has decided not to harm, for a story (A46): it only ever watches them */
  spare?: string[];
  /** the chests of this ground the character has not opened yet (A68); `seek`: a sealed one it has set out to open */
  chests?: HuntChest[];
  /** the places of this ground the account has not stood at yet (A77) */
  sights?: HuntSight[];
  /** recovering at a camp spot or in hiding (A48); absent while hunting */
  camp?: CampState;
  /** food carried along: ingredients a camp can cook and meals (A48). Drops join it as the hunt goes on. */
  pantry?: Record<string, number>;
}

/** How many come when the alarm of a sealed chest goes off. */
export const alarmCalls = (floor: number, hunters: number): number => hunters + H.chest.extra[floor - 1]!;
export interface HuntChest {
  id: string; x: number; y: number; sealed?: true; seek?: true;
  /** the things in it, by item: what one drinks, eats or breaks is at hand once it is open, not from the next settlement on */
  brings?: Readonly<Record<string, number>>;
}
/** A place on the map and what one knows from having stood there: the cells around it, some facts as a guess, the way to a town. */
export interface HuntSight { id: string; x: number; y: number; view?: true; teaches?: readonly string[]; town?: string }
/** `seen`: its cell was drawn, and it is sealed. `lost`: the alarm went off and the ring was not beaten; it is still shut. */
export interface ChestFound { id: string; how: 'seen' | 'opened' | 'lost' }

/** What one bout came to, for whoever keeps count of it beyond the hunt: quests (A46), errands (A49). Not an outcome. */
export interface HuntDeed {
  bout: number;
  /** spent on the ground itself, not on its roads */
  ground?: true;
  kills?: Record<string, number>;
  /** what went into the pack, one's own share of it */
  drops?: Record<string, number>;
  /** cells of the map this account had never seen drawn */
  cells?: number;
}

/** A companion's technique, timing already adjusted for its practice. */
export interface HuntAllySkill {
  id: string;
  power: number;
  hits: number;
  startupMs: number;
  postMotionDelayMs: number;
  effect: SwordSkillEffect;
}

/**
 * A party companion in the field: a hired NPC, or another player's character hunting the same area. Another player's
 * real HP and fate are decided only in that player's own simulation; here it is their stand-in.
 */
export interface HuntAlly {
  /** Only autonomous NPC defaults; explicit plans retain their existing behavior. */
  features?: readonly FeatureId[];
  /** another player's ways of fighting (A67); hired companions have none */
  ways?: readonly WayId[];
  /** another player's martial arts, by proficiency (A69) */
  martial?: number;
  weaponDurability?: number;
  key: string;
  nameKo: string;
  kind: 'npc' | 'player';
  /** what it keeps of the Col from every kill, in %, if that was agreed on when they set out (A84) */
  share?: number;
  role: RoleId;
  weapon: WeaponType;
  level: number;
  maxHp: number;
  regeneration?: FamiliarityStat;
  /** HP carried over from the last settlement (omitted = full) */
  hp?: number;
  /** raw damage of a basic hit before the monster's defence */
  atk: number;
  def: number;
  intervalMs: number;
  evade: number;
  guard: number;
  parry: number;
  /** chance to read a long wind-up */
  read: number;
  skills: HuntAllySkill[];
  /** the companion's timeline: skill ids, 'basic' or 'wait', cycling — run as a timetable like the character's */
  chain: string[];
  delayMs?: number;
  accuracy?: number;
  agility?: number;
  switch: SwitchMode;
  /** support: potions to throw */
  supplies: number;
  /** weapon style and party opening slot (A32) */
  style: string;
  position: PositionId;
  /**
   * Phase 13: the companion's own mind, projected from its real build (never invented): composure and judgment
   * attributes, persistent stress at departure, and its personality features (independent of an explicit plan).
   * Absent on older stand-ins: such a companion never shocks and always protects as before.
   */
  mind?: { composure: number; judgment: number; stress: number; features?: readonly FeatureId[] };
}

export interface HuntParty {
  /** the orders of a hired captain everybody follows; while there are any, the character leads nobody */
  command?: import('@aincrad/shared').FieldSuggestion;
  /** The character is the party's leader. Server-derived authority; a client policy cannot set this. */
  leader?: boolean;
  role: RoleId;
  allies: HuntAlly[];
}

interface Aim { base: number; evade: number; roll: number; read: number }

interface AllyRun {
  a: HuntAlly;
  hp: number;
  down: boolean;
  next: number;
  stiff: number;
  pending: { skill: HuntAllySkill; sw?: boolean; landAt: number; shot: Aim; mult: number; crush: boolean } | null;
  step: number;
  aidAt: number;
  supplies: number;
  waitUntil: number;
}

export type HuntOutcome = 'continue' | 'withdrawn' | 'escaped' | 'dead';

/**
 * Compact record of what happened in one bout, for the visual playback. Times are fight-simulation ms.
 * `h` = character HP after the event, `m` = monster HP fraction (0–1) after the event.
 */
export type TraceEvent =
  | { t: number; k: 'clash'; i: number; durability: number }
  /** the character's weapon broke; item ids of it and of the one drawn in its place (A58) */
  | { t: number; k: 'broke'; weapon: string | null; next: string | null }
  /** `others`: who waits behind the front enemy, in order, when a group is of more than one species (A45) */
  | { t: number; k: 'enc'; variant?: 'flower' | 'fruit'; mon: string; amb: boolean; scout?: boolean; pack?: number; continuing?: boolean; level?: number; others?: string[]; /** the leader of its kind (A63) */ chief?: 1; /** a great beast of the field (A76) */ great?: 1; /** its HP fraction as it steps up, when it was hurt before */ m?: number }
  | { t: number; k: 'flank'; side: number; dmg: number; h: number; tgt?: number; ah?: number }
  /**
   * `aff`: +1 / −1 when the hit landed on a pattern this account already knows the monster to be weak / strong against;
   * `fx`: the technique's side effect took hold; `sw`: stepped in with it on a Switch
   */
  | { t: number; k: 'hit'; /** the way of fighting whose moment this blow was (A67) */ way?: MomentId; /** met a covered front or quills (A86) */ shut?: 1; /** what was thrown, come back at the thrower (A86) */ back?: 1; swarm?: number; dmg: number; pattern?: AttackPattern; punish?: number; relay?: number; ss: string | null; m: number; aff?: 1 | -1; fx?: SwordSkillEffect['kind']; sw?: 1 }
  /** a blow that reached the enemy standing `side` places behind the front one, by hunter `i` (omitted = the character) */
  | { t: number; k: 'wing'; side: number; dmg: number; way: MomentId; i?: number }
  /** bleeding damage over the last second, by hunter `i` (omitted = the character) */
  | { t: number; k: 'dot'; dmg: number; m: number; i?: number }
  /** a Sword Skill broken off by a hit during its startup */
  | { t: number; k: 'cut'; ss: string; i?: number }
  /**
   * the monster winds up an attack (w ms) aimed at companion `tgt` (omitted = the character). `sprung`: what it lay in wait for has
   * come, and the blow it was winding up already falls `w` ms from now; `grown`: how often it has done this before in the fight, where
   * that makes it harder (A89)
   */
  | { t: number; k: 'wind'; ab: string | null; w: number; tgt?: number; sprung?: 1; grown?: number }
  /** a hunter starts an action: `d` = committed ms, `s` = startup of a technique; `i` = companion (omitted = character) */
  | { t: number; k: 'act'; a: 'skill' | 'basic' | 'wait'; d: number; s?: number; ss?: string; i?: number }
  /** a Sword Skill landing during a breakable wind-up cancelled it (`by` = companion index; omitted = the character) */
  | { t: number; k: 'break'; ab: string | null; by?: number }
  /** a companion's attack (dmg 0 = missed) */
  | { t: number; k: 'ally'; way?: MomentId; shut?: 1; back?: 1; swarm?: number; i: number; pattern?: AttackPattern; punish?: number; relay?: number; ss: string | null; dmg: number; m: number; fx?: SwordSkillEffect['kind']; sw?: 1 }
  | { t: number; k: 'down'; i: number }
  | { t: number; k: 'aid'; i: number; h: number; tgt?: number }
  | { t: number; k: 'strain'; i: number; h: number }
  | { t: number; k: 'regen'; i: number; h: number; gain: number; relieved: boolean; potion: boolean }
  /** Switch: `to` steps in during `from`'s post-motion (0 = the character); `cover`: in front of a hunter in danger */
  | { t: number; k: 'switch'; from: number; to: number; cover?: 1; prepared?: 1 }
  /** the monster reads hunter `who` repeating technique `ss` (stage n) */
  | { t: number; k: 'read'; who: number; ss: string; n: number }
  /** hate per hunter (index 0 = the character), sampled twice a second in party fights */
  | { t: number; k: 'hate'; v: number[] }
  | { t: number; k: 'miss'; ss: string | null }
  /** `tgt`/`ah`: aimed at companion tgt, whose HP is now ah */
  | { t: number; k: 'mon'; way?: WayId; startup?: 1; res: 'hit' | 'counter' | 'evade' | 'parry' | 'guard' | 'dodge'; dmg: number; ab: string | null; h: number; tgt?: number; ah?: number }
  | { t: number; k: 'howl' }
  | { t: number; k: 'potion'; h: number }
  | { t: number; k: 'heal'; h: number }
  | { t: number; k: 'flee'; ok: boolean }
  | { t: number; k: 'crystal'; done: boolean }
  | { t: number; k: 'kill'; h: number; effort: number; col: number; drops: string[]; xp: number }
  | { t: number; k: 'dead' }
  | { t: number; k: 'reset' }
  /** the enemy in front has made off, and left nothing behind (A89) */
  | { t: number; k: 'gone' }
  /** `ring`: slipped out of a ring of enemies before it closed (A48) */
  | { t: number; k: 'avoid'; ok: boolean; ring?: 1 }
  /** one bout of a rest (A48): why, at a known camp spot or in hiding, how many bouts of settling in are left (this one
   * included), and what was done there */
  | { t: number; k: 'camp'; why: CampReason; known: boolean; setup?: number; fish?: 1; cook?: string; ate?: string; caught?: string; over?: 1 }
  /** a chest (A68): come upon, opened, or its alarm gone off (`call`) and beaten back or not */
  | { t: number; k: 'chest'; id: string; how: ChestFound['how'] | 'call' }
  | { t: number; k: 'sight'; id: string };

export interface TraceBout {
  slots?: number[];
  /** bout index within this pass */
  i: number;
  phase: 'approach' | 'hunting' | 'returning';
  /** simulated fight duration (ms); 0 when nothing happened */
  dur: number;
  /** HP at the start of the bout */
  h0: number;
  maxHp: number;
  ev: TraceEvent[];
  /** companions in this bout (index i in events = party[i − 1]) */
  party?: { key?: string; nameKo: string; weapon?: WeaponType; role: RoleId; kind: 'npc' | 'player'; maxHp: number; hp: number; style: string; position: PositionId }[];
  /** the character's style and position in this bout */
  me?: { style: string; position: PositionId };
}

/** What each kind of attack actually achieved in a pass: the evidence for or against a technique. */
export interface AttackStat {
  /** times started */
  uses: number;
  /** times it connected */
  landed: number;
  /** Sword Skills: broken off by a hit during startup */
  cut: number;
  /** Uses exposed to at least one hit during startup or recovery, excluding cancelled uses. */
  countered: number;
  /** damage dealt */
  dmg: number;
  /** damage taken while locked in this technique */
  dmgTaken: number;
  /** simulated ms the character was committed (startup + post-motion; basic attacks: one swing interval) */
  ms: number;
}
/** key '' = basic attacks, otherwise the Sword Skill id */
export type AttackStats = Record<string, AttackStat>;

export function addAttackStats(a: AttackStats | undefined, b: AttackStats): AttackStats {
  const out: AttackStats = structuredClone(a ?? {});
  for (const [id, s] of Object.entries(b)) {
    const o = out[id] ?? { uses: 0, landed: 0, cut: 0, countered: 0, dmg: 0, dmgTaken: 0, ms: 0 };
    out[id] = {
      uses: o.uses + s.uses, landed: o.landed + s.landed, cut: o.cut + s.cut, countered: o.countered + s.countered,
      dmg: o.dmg + s.dmg, dmgTaken: o.dmgTaken + s.dmgTaken, ms: o.ms + s.ms,
    };
  }
  return out;
}

export interface DeathCause {
  /** Exact fight time since the beginning of the lethal bout, including chained encounters. */
  combatMs?: number;
  monsterId: string;
  abilityId: string | null;
  damage: number;
  hpBefore: number;
}

export interface HuntResult {
  /** R1.6b Phase D (combat-1.4 hunts): blows met together in a defensive clash, members in them, damage mitigated,
   * poise breaks, and attacks held back because the monster had no free place */
  guardClashes?: number;
  guardMembers?: number;
  guardMitigated?: number;
  poiseBreaks?: number;
  roomWaits?: number;
  /** Execution rolls for non-wait steps that actually started, excluding external interruptions. */
  timetableAttempts?: number;
  tableUses?: Record<string, number>;
  tableReads?: Record<string, number>;
  timetableLate?: number;
  state: HuntState;
  outcome: HuntOutcome;
  /** why the character left the field (disengage threshold, potions exhausted, fled, at its stress limit, crystal,
   * weapon worn down to the policy's line, no weapon left) */
  stopReason: 'worn' | 'unarmed' | 'disengage' | 'exhausted' | 'fled' | 'limit' | 'crystal' | 'death' | null;
  /** the town reached, when the outcome is 'withdrawn' or 'escaped' */
  arrivedAt?: string;
  /** towns whose place this pass brought to light: by the map, on the road, or by walking in on a companion's word */
  townsFound: { id: string; by: 'map' | 'road' | 'arrival' | 'sight'; /** the walk now leads there */ turned?: true }[];
  boutsUsed: number;
  xpGained: number;
  levelsGained: number[];
  col: number;
  /** of that Col what the hired companions keep, in hundredths so that it does not matter how often a hunt is settled (A84); absent when they keep none */
  shares?: number;
  drops: Record<string, number>;
  kills: Record<string, number>;
  /** leaders of their kind among them (A63); absent when there were none */
  chiefs?: Record<string, number>;
  /** great beasts of the field stood up to, in order (A76); absent when there were none */
  met?: { id: string; bout: number; won: boolean }[];
  /** chests come upon and opened, in order (A68); absent when there were none */
  chests?: ChestFound[];
  /** places come upon, in order (A77); absent when there were none */
  sights?: string[];
  /** how often the character's ways of fighting had their moment (A67); absent when none had */
  ways?: WayReport;
  /** weapons that broke, in order, and what was drawn in their place (A58) */
  broken: { weapon: CarriedWeapon; next: CarriedWeapon | null }[];
  potionsUsed: number;
  crystalsUsed: number;
  damageTaken: number;
  allyDamageTaken: number;
  regeneration: number;
  allyRegeneration: number;
  /** Evades where prior familiarity made the difference on the original roll. */
  predictedEvades: number;
  /** per attack kind: uses, connections, interruptions, counter-hits, damage */
  attackStats: AttackStats;
  /** monster wind-ups broken off by a Sword Skill */
  breaks: number;
  /** Sword Skills that missed only because the monster had read the repeated technique */
  readMisses: number;
  /** party hunting: Switches made, damage dealt by companions, potions thrown, attacks aimed [at me, at companions] */
  switches: number;
  linkedHits: number;
  windowHits: number;
  packs: number;
  largestPack: number;
  allyDmg: number;
  aids: number;
  aimed: [number, number];
  /** companions' HP after this pass, by ally key (carried to the next settlement) */
  allyHp: Record<string, number>;
  minHpFraction: number;
  /** knowledge fragment ids observed this pass (account-level, survive death) */
  fragments: string[];
  /** how many times each fragment was observed this pass (drives observed → inferred → verified) */
  observations: Record<string, number>;
  unlocks: SwordSkillUnlock[];
  log: string[];
  deathCause: DeathCause | null;
  /** Phase 10: how often each decision source produced each action, and the reasons it used. Not an outcome. */
  decisions: DecisionSummary;
  /** Phase 12: shocks, panic flights vs rational withdrawals, stress change */
  psyche: PsycheReport;
  /** Phase 13: protective interventions taken and declined, companions' shocks and panic */
  partyPsyche: PartyPsycheReport;
  /** Phase 13: each companion's stress after the pass, by ally key. Exact: a rounded one would make a hunt depend on how often it is settled. */
  allyStress: Record<string, number>;
  /** hired companions who went home on their own during this pass, by ally key: worn out, and given no break (see `partWays`) */
  left: string[];
  /** camp breaks: how often, how long, and what was cooked, eaten, caught and used up (A48) */
  camp: CampReport;
  /** Phase 14: enemy Sword Skill wind-ups the character could answer, by the furthest stage reached. Not an outcome. */
  interrupts: InterruptReport;
  /** the last `decisionLog` decisions, oldest first (only when requested; never sent to clients as-is) */
  decisionLog?: Decision[];
  /** every bout that came to something, in order (only when requested) */
  deeds?: HuntDeed[];
  /** the last `traceBouts` bouts actually played, oldest first (empty when tracing is off) */
  trace: TraceBout[];
  /** the bout of this pass that came nearest to a death (only when requested, and only if anybody was hurt); `weapon`: in hand as it began */
  closest?: { bout: TraceBout; peril: number; weapon: WeaponType | null };
  /** Local combat clock within the lethal bout, including earlier fights. */
  deathMs?: number;
  rngState: number;
}

/* ------------------------------------------------------------- helpers */

const H = BALANCE.hunting;
const P = H.party;
const PSY = BALANCE.psyche;
const CAMP = PSY.camp;
const PP = BALANCE.partyPsyche;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const d8 = (v: number) => v - BALANCE.creation.baseAttribute;
const WAYS_AT = BALANCE.ways, NO_SHIFT = { evade: 0, known: 0, guard: 0 }, NO_WAY: WayBlow = { mult: 1, extra: 0, by: null };

/** A uniform roll inside the species' weighted interval also determines the individual variant. */
export function fieldMonster(area: HuntingAreaDef, base: MonsterDef, percentile: number): MonsterDef {
  const ratio = 1 + (2 * clamp(percentile, 0, 1) - 1) * H.field.levelSpread;
  return { ...base, stats: statsAtFloor(base.stats, area.floor), level: base.level * ratio, hp: Math.round((base.field?.hp ?? base.hp) * ratio), atk: (base.field?.atk ?? base.atk) * ratio };
}

/** The leader of its kind for so many hunters (A63): stronger the more of them there are, and worth it to each. */
export function chiefOf(area: HuntingAreaDef, base: MonsterDef, hunters: number): MonsterDef {
  const C = H.chief, m = fieldMonster(area, base, 1), worth = C.reward * hunters;
  return {
    ...m, chief: true, level: m.level + C.levels, hp: Math.round(m.hp * C.hp * (1 + C.hpPerHunter * (hunters - 1))), atk: m.atk * C.atk,
    xp: m.xp * worth, col: [m.col[0] * worth, m.col[1] * worth], drops: m.drops.map((d) => ({ ...d, chance: d.chance * C.drops })),
  };
}

function pickSpawn(area: HuntingAreaDef, rng: Rng): MonsterDef {
  const total = area.spawns.reduce((s, x) => s + x.weight, 0);
  let roll = rng.next() * total;
  for (const s of area.spawns) {
    roll -= s.weight;
    if (roll <= 0) return fieldMonster(area, getMonster(s.monsterId)!, 1 + roll / s.weight);
  }
  return fieldMonster(area, getMonster(area.spawns[area.spawns.length - 1]!.monsterId)!, 0.5);
}

/** Exposed for the UI's "what this policy means" preview and for tests. */
export function attackIntervalMs(weapon: WeaponStats, attrs: Attributes): number {
  return swingMs(weapon.intervalMs, attrs.agility) * handlingMultiplier(attrs, weapon.strengthScale);
}

export function baseDamage(weapon: WeaponStats, _attrs: Attributes, proficiency = 0): number {
  const { masteryDamage, masteryScale, advancedMasteryStart, advancedMasteryDamage } = BALANCE.practice;
  // Above the introductory range the original exponential is nearly flat.
  const advanced = clamp((proficiency - advancedMasteryStart) / (BALANCE.proficiency.max - advancedMasteryStart), 0, 1);
  const mastery = 1 + masteryDamage * -Math.expm1(-proficiency / masteryScale) + advancedMasteryDamage * advanced;
  return (weapon.atk + H.baseAtk) * mastery;
}

/* ---------------------------------------------------------- simulation */

class Pass {
  s: HuntState;
  rng: Rng;
  r: Omit<HuntResult, 'state' | 'rngState' | 'outcome' | 'boutsUsed'> = {
    stopReason: null, xpGained: 0, levelsGained: [], col: 0, drops: {}, kills: {}, broken: [], potionsUsed: 0, crystalsUsed: 0,
    damageTaken: 0, allyDamageTaken: 0, regeneration: 0, allyRegeneration: 0, predictedEvades: 0, attackStats: {}, breaks: 0, readMisses: 0, switches: 0, linkedHits: 0, windowHits: 0, packs: 0, largestPack: 0, allyDmg: 0, aids: 0, aimed: [0, 0], allyHp: {},
    minHpFraction: 1, fragments: [], observations: {}, unlocks: [], log: [], deathCause: null, trace: [], townsFound: [],
    decisions: emptyDecisionSummary(), psyche: emptyPsycheReport(), partyPsyche: emptyPartyPsycheReport(), allyStress: {}, left: [], interrupts: emptyInterruptReport(),
    camp: emptyCampReport(),
  };
  /** how many recent decisions to keep in `r.decisionLog` (0 = counters only) */
  keepDecisions = 0;
  /** R1.6b Phase D: this hunt runs on the shared combat foundations (see HuntState.combatRules) */
  shared = false;
  /** this hunt also counts the enemy's wind-up as an opening (see HUNT_RULES_VERSION) */
  hunt2 = false;
  /** weapons break in this hunt (see HUNT_RULES_VERSION) */
  breakable = false;
  /** what a fight costs in nerves and how fast a camp calms them, by the rules this hunt began with (see HUNT_RULES_VERSION) */
  nerves: { readonly perFight: number; readonly perSecond: number; readonly campRestBout: number; readonly hiddenRestBout: number } = PSY.beforeHunt4;
  /** stress makes weaker in this hunt (A88, see HUNT_RULES_VERSION) */
  strained = false;
  /** whether this technique, begun now, should land in the enemy's wind-up and be heavy enough to stop the blow; null where that is no opening */
  strikesFirst: ((skill: SwordSkillDef, startupMs: number) => boolean) | null = null;
  /** Record a decision. Pure bookkeeping: never reads or spends RNG, never changes state. */
  decide(d: Omit<Decision, 't'> & { t?: number }) {
    const rec: Decision = { ...d, t: this.tBase + (d.t ?? this.now) };
    recordDecision(this.r.decisions, rec);
    if (this.keepDecisions > 0) {
      const log = this.r.decisionLog ??= [];
      log.push({ ...rec, bout: this.bout });
      if (log.length > this.keepDecisions) log.shift();
    }
  }
  /** trace of the bout being simulated, when it falls inside the recorded window */
  cur: TraceBout | null = null;
  /** fight clock, so events can be stamped from helper methods */
  now = 0;
  practice?: FieldPractice;
  private featureEvidence=new Set<FeatureId>();
  private lastFeatureHit?:string;
  ev(e: TraceEvent) {
    if(this.practice&&this.s.features?.length){
      if(e.k==='mon'&&!e.tgt){
        if(e.res==='parry')this.featureEvidence.add('deflector');
        if(e.res==='evade'||e.res==='dodge')this.featureEvidence.add('dancer');
        if(e.res==='guard')this.featureEvidence.add('ironWall');
        if(e.dmg>0&&e.h>0&&e.h/this.s.maxHp<=.2)this.featureEvidence.add('survivalist');
      }else if(e.k==='break'&&!e.by)this.featureEvidence.add('counterattacker');
      else if(e.k==='hit'&&e.dmg>0){
        if(e.punish)this.featureEvidence.add('opportunist');
        if(e.ss&&this.lastFeatureHit&&e.ss!==this.lastFeatureHit)this.featureEvidence.add('unorthodox');
        if(e.ss)this.lastFeatureHit=e.ss;
      }else if(e.k==='switch'){
        if(!e.from||!e.to)this.featureEvidence.add('switchLover');
        if(e.cover&&e.to===0)this.featureEvidence.add('protector');
        if(this.leads&&(e.prepared||e.cover))this.featureEvidence.add('commander');
      }else if(e.k==='flee'&&e.ok)this.featureEvidence.add('cautious');
    }
    // Record the resolved action even in offline passes with no trace. Companions earn no credit for the hunter.
    if (e.k === 'switch' && this.s.formation) {
      const slots = this.s.formation.slots;
      [slots[e.from], slots[e.to]] = [slots[e.to]!, slots[e.from]!];
    }
    const p = this.practice;
    if (p) {
      if (e.k === 'hit') {
        p.hit(e.ss);
        if (e.aff === 1) p.add('adaptability', 0.6);
        if (e.punish && e.dmg > 0) p.addAbility('openingRecognition', 0.75);
      } else if (e.k === 'mon' && !e.tgt) {
        const attack = e.ab ? p.monster.abilities.find((ab) => ab.id === e.ab)?.attack : p.monster.attack;
        p.defend(attack?.pattern, e.res, e.dmg);
      } else if (e.k === 'switch') {
        if (!e.from || !e.to) p.add('cooperation');
        if (this.leads) {
          p.addAbility('leadership');
          if (e.prepared || e.cover) p.addAbility('tacticalPlanning');
        }
      }
      else if (e.k === 'break' && !e.by) {
        p.add('judgment');
        p.addAbility('openingRecognition');
      } else if (e.k === 'potion') p.addAbility('resourceManagement');
      else if (e.k === 'flee' || e.k === 'avoid') {
        if (e.ok) p.add('concealment');
        p.addAbility('disengagement', e.ok ? 1 : 0.25);
      }
    }
    if (this.cur) this.cur.ev.push(this.tBase ? { ...e, t: e.t + this.tBase } : e);
  }
  /** start of the current fight within the bout (a bout can hold more than one fight) */
  tBase = 0;
  private frag = new Set<string>();
  /** cells mapped so far in this pass that the account did not have */
  newCells = 0;
  bout = 0;

  readonly policy: HuntingPolicy;
  constructor(state: HuntState, readonly area: HuntingAreaDef, policy: HuntingPolicy, rngState: number) {
    this.policy = normalizePolicy(policy);
    this.s = structuredClone(state);
    // Older saves may still contain a finite outdoor recovery budget. It no longer limits healing.
    if (this.s.bare) this.s.weaponSkill = null;
    if (this.s.weaponSkill && this.s.weaponSkill.id !== weaponSkillFor(this.s.weapon.type)) {
      this.s.weaponSkill = null;
    }
    this.rng = new Rng(rngState);
    const newest = state.combatRules === HUNT_RULES_VERSION;
    if (newest) this.nerves = { ...PSY.concentration, ...PSY.relief };
    this.strained = newest && PSY.enabled;
    this.breakable = newest || state.combatRules === BREAKING_RULES_VERSION;
    this.hunt2 = this.breakable || state.combatRules === OPENING_RULES_VERSION;
    this.shared = this.hunt2 || state.combatRules === GUARD_RULES_VERSION;
    this.r.minHpFraction = this.s.hp / this.s.maxHp;
    this.r.psyche.peakStress = stressOf(this.s.familiarity.psyche);
    const allies = this.s.party?.allies ?? [];
    this.lineUp();
    this.allyHp = allies.map((al) => al.hp ?? al.maxHp);
    this.allyStress = allies.map((al) => al.mind?.stress ?? 0);
    const carried = this.s.allyRecovery ??= {};
    this.allyRecovery = allies.map(al => carried[al.key] ??= {
      weaponDurability: al.weaponDurability, regeneration: al.regeneration, supplies: al.supplies, hotMs: 0, hotRate: 0,
    });
  }
  /** Everyone's place in the formation, kept for as long as the same people hunt together. */
  private lineUp() {
    const roster = ['self', ...(this.s.party?.allies ?? []).map((a) => a.key)];
    if (this.s.formation?.roster.join('|') !== roster.join('|')) {
      this.s.formation = { roster, slots: roster.map((_, i) => [0,3,1,4,2,5,6][i] ?? i) };
    }
  }
  /** the character gives the orders in the field: it is the party's leader, and no captain is */
  get leads(): boolean {
    return !!this.s.party?.leader && !this.s.party.command;
  }
  allyHp: number[];
  allyRecovery: AllyRecovery[];
  /** Phase 13: companions' persistent stress during this pass */
  allyStress: number[] = [];
  /** Phase 13: companions' acute state in this encounter (by ally index), and pending onsets for the fight loop */
  allyPsy: { cond: PsychCondition; until: number; gained: number; lowHp: boolean }[] = [];
  allyOnset: (PsychCondition | null)[] = [];
  /** the allies of the current encounter (for psyche bookkeeping in shared methods) */
  runs: AllyRun[] = [];
  /** how strongly the character, as composed party leader, coordinates this encounter (0..1) */
  coordination = 0;
  elapsed = 0;
  /** simulated length of the last fight (ms) */
  lastFightMs = 0;

  log(line: string) {
    this.r.log.push(`${this.bout + 1}회차 · ${line}`);
    if (this.r.log.length > 40) this.r.log.shift();
  }

  private discovered = new Set<string>();
  commitDiscoveries() {
    const counts = this.s.knowledgeCounts;
    if (!counts) return;
    const known = this.s.knowledge ??= {};
    for (const id of this.discovered) known[id] = confidenceFor(id, counts[id]!);
    const mapped = [...this.discovered].some((id) => id.startsWith('map:'));
    this.discovered.clear();
    if (mapped) this.readRoads();
  }
  /** Enough of the map put together shows where its roads lead (A44). */
  readRoads() {
    const hidden = this.area.roads.filter((r) => r.cells > 0 && !this.own(townFragment(r.town)));
    if (!hidden.length) return;
    const cells = this.area.map.reduce((n, row, y) => n + [...row].filter((_, x) => this.known(cellFragment(this.area.id, x, y))).length, 0);
    for (const r of hidden) if (cells >= r.cells) this.findTown(r.town, 'map');
  }
  findTown(id: string, by: 'map' | 'road' | 'arrival' | 'sight', turned = false) {
    this.addFragment(townFragment(id));
    this.r.townsFound.push({ id, by, ...(turned && { turned }) });
    // Known from here on, not only from the next pass: a retreat may need it in the very next bout.
    (this.s.knowledge ??= {})[townFragment(id)] = 'verified';
  }
  knowsTown = (id: string) => townKnown(id, (f) => this.known(f));
  addFragment(id: string) {
    // Only a witnessed, previously observed but not verified combat fact counts.
    const confidence = this.own(id);
    if (this.practice && (confidence === 'observed' || confidence === 'inferred') &&
        /^monster:[^:]+:(?:attack|interval|ability:[^:]+)$/.test(id)) {
      this.practice.addAbility('analysis', 0.5);
    }
    const counts = this.s.knowledgeCounts;
    if (counts) {
      counts[id] = (counts[id] ?? 0) + 1;
      this.discovered.add(id);
    }
    if (!this.frag.has(id)) {
      this.frag.add(id);
      this.r.fragments.push(id);
      if (!confidence && factKind(id) === 'cell') this.newCells++;
    }
    this.r.observations[id] = (this.r.observations[id] ?? 0) + 1;
  }
  /** Knows a fact as well as `n` observations of it would tell, without having made them: nothing is practised by it. */
  learn(id: string, n: number) {
    const counts = this.s.knowledgeCounts ??= {}, more = n - (counts[id] ?? 0);
    if (more <= 0) return;
    counts[id] = n;
    this.discovered.add(id);
    if (!this.frag.has(id)) {
      this.frag.add(id);
      this.r.fragments.push(id);
      if (!this.own(id) && factKind(id) === 'cell') this.newCells++;
    }
    this.r.observations[id] = (this.r.observations[id] ?? 0) + more;
  }
  /** what works as information here: the character's own, or what anyone in the party has told */
  known(id: string): Confidence | undefined {
    const own = this.own(id), told = this.s.told?.[id];
    return told ? surer(own, told) : own;
  }
  /** the character's own knowledge: what practising and recording go by */
  own(id: string): Confidence | undefined {
    return this.s.knowledge?.[id];
  }

  /** the attributes as they work right now: stress takes its share of every one of them (A88) */
  get a(): Attributes {
    return weakened(this.s.attributes, this.weariness());
  }
  /** percent the character, or companion j, is short of in everything; nothing in hunts of older rules */
  weariness(j?: number): number {
    return this.strained ? strainPercent(j === undefined ? stressOf(this.s.familiarity.psyche) : this.allyStress[j]!) : 0;
  }
  get hpFrac() {
    return this.s.hp / this.s.maxHp;
  }
  skillBonus(sk: HuntSkill | null) {
    return sk ? 5 * -Math.expm1(-sk.proficiency / 500) : 0;
  }
  /* ---- Phase 12: stress, shock and composure (no RNG; inert when BALANCE.psyche.enabled is false) */
  /** this encounter's acute state; times are encounter-local (`now`) */
  psy = { cond: 'composed' as PsychCondition, until: 0, lowHp: false, nearDeath: false, largest: 0, gained: 0, alliesDown: 0, largestSeen: 0 };
  /** a shock began this tick: the fight loop applies the hesitation */
  psyOnset: PsychCondition | null = null;
  condition(): PsychCondition {
    return this.now < this.psy.until ? this.psy.cond : 'composed';
  }
  /** judgment as it works right now: a shaken character recognizes and decides more slowly */
  judgmentNow(): number {
    return this.a.judgment - (this.condition() === 'shaken' ? PSY.shakenJudgment : 0);
  }
  lifeBonus(id: LifeId) {
    return lifePercent(id, this.s.life?.[id]) / 100;
  }

  /** Change persistent stress. Gains inside an encounter are capped per encounter. */
  stress(amount: number, encounter = true) {
    if (!PSY.enabled || !amount) return;
    let delta = amount;
    if (encounter && delta > 0) {
      delta = Math.min(delta, Math.max(0, PSY.gain.encounterCap - this.psy.gained));
      this.psy.gained += delta;
    }
    if (!delta) return;
    const before = stressOf(this.s.familiarity.psyche);
    const psyche = addStress(this.s.familiarity.psyche, delta);
    this.s.familiarity = { ...this.s.familiarity, psyche };
    const change = psyche.stress - before;
    if (change > 0) this.r.psyche.stressGained += change;
    else this.r.psyche.stressRelieved -= change;
    this.r.psyche.peakStress = Math.max(this.r.psyche.peakStress, psyche.stress);
  }
  /**
   * A danger event: judged once, when it happens. Severity uses only what the character experienced or knows
   * (the blow, its HP, its knowledge of the move, allies it saw fall), never hidden monster data.
   */
  shock(damage: number, fact: string | null, anticipated: boolean, cause: 'blow' | 'lowHp' | 'allyDown') {
    const { severity, factors } = shockSeverity({
      damage, maxHp: this.s.maxHp, hp: this.s.hp, knowledge: fact ? this.known(fact) : undefined, anticipated,
      stress: stressOf(this.s.familiarity.psyche), alliesDown: this.psy.alliesDown,
      escapeOption: this.s.crystals > 0 && !!this.area.crystalAllowed,
    });
    const { condition, tolerance } = judgeShock(severity, this.a.composure);
    this.stress(shockStress(severity) * (1 - this.lifeBonus('tailoring')));
    this.r.psyche.shocks[condition]++;
    const round = (x: number) => Math.round(x * 10) / 10;
    this.r.psyche.recent.push({
      t: this.now, bout: this.bout, condition, severity: round(severity), tolerance: round(tolerance), cause,
      factors: Object.fromEntries(Object.entries(factors).map(([k, v]) => [k, round(v)])) as unknown as typeof factors,
    });
    if (this.r.psyche.recent.length > RECENT_SHOCKS) this.r.psyche.recent.shift();
    // Holding together under a real shock is how composure is practised.
    this.practice?.add('composure', condition === 'composed' ? 0.5 : 0.25);
    if (condition === 'composed') return;
    const active = this.now < this.psy.until;
    const next = worse(active ? this.psy.cond : 'composed', condition);
    this.psy.cond = next;
    this.psy.until = Math.max(active ? this.psy.until : 0, this.now + (next === 'panicked' ? PSY.panicMs : PSY.shakenMs));
    this.psyOnset = next;
    this.log(next === 'panicked' ? '공황 — 작전을 버리고 달아나려 함' : '동요 — 판단이 늦어지고 방어적으로 움직임');
  }
  /** after HP was taken from the character */
  dangerEvent(dmg: number, fact: string, anticipated: boolean) {
    if (!PSY.enabled || this.s.hp <= 0) return;
    this.psy.largest = Math.max(this.psy.largest, dmg);
    this.psy.largestSeen = Math.max(this.psy.largestSeen, dmg);
    const max = this.s.maxHp;
    const lowNow = !this.psy.lowHp && this.s.hp < max * PSY.shock.triggerHp;
    if (lowNow) this.psy.lowHp = true;
    if (!this.psy.nearDeath && this.s.hp < max * PSY.gain.nearDeathHp) {
      this.psy.nearDeath = true;
      this.stress(PSY.gain.nearDeath);
    }
    const heavy = dmg >= max * PSY.shock.triggerHit;
    if (lowNow || heavy) this.shock(dmg, fact, anticipated, heavy ? 'blow' : 'lowHp');
  }
  /** a party member was knocked out in front of the others (`fallen`: its hunter index) */
  allyFell(fallen: number) {
    if (!PSY.enabled) return;
    this.psy.alliesDown++;
    if (this.s.hp > 0) {
      this.stress(PSY.gain.allyDown);
      this.shock(0, null, true, 'allyDown');
    }
    if (PP.enabled) this.runs.forEach((al, j) => {
      if (j + 1 === fallen || al.down) return;
      this.allyStress[j] = Math.min(PSY.max, this.allyStress[j]! + PSY.gain.allyDown);
      this.allyShock(j, 0, true);
    });
  }
  /** a companion's condition now */
  allyCondition(j: number): PsychCondition {
    const p = this.allyPsy[j];
    return p && this.now < p.until ? p.cond : 'composed';
  }
  /** hunter i's condition now (0 = the character) */
  conditionOf(i: number): PsychCondition {
    return i === 0 ? this.condition() : this.allyCondition(i - 1);
  }
  /** after HP was taken from companion j (ally index): a danger event for it, judged once */
  allyDanger(j: number, dmg: number, anticipated: boolean) {
    if (!PSY.enabled || !PP.enabled || dmg <= 0) return;
    const al = this.runs[j];
    if (!al || al.hp <= 0) return;
    this.psy.largestSeen = Math.max(this.psy.largestSeen, dmg);
    const p = this.allyPsy[j]!;
    const max = al.a.maxHp;
    const lowNow = !p.lowHp && al.hp < max * PSY.shock.triggerHp;
    if (lowNow) p.lowHp = true;
    if (lowNow || dmg >= max * PSY.shock.triggerHit) this.allyShock(j, dmg, anticipated);
  }
  /** A companion's shock: its own composure and stress, nothing it could not know. Older stand-ins without a mind are unaffected. */
  allyShock(j: number, damage: number, anticipated: boolean) {
    const al = this.runs[j];
    const mind = al?.a.mind;
    if (!al || !mind) return;
    const { severity } = shockSeverity({
      damage, maxHp: al.a.maxHp, hp: al.hp, knowledge: undefined, anticipated,
      stress: this.allyStress[j]!, alliesDown: this.psy.alliesDown, escapeOption: false,
    });
    const { condition } = judgeShock(severity, mind.composure);
    const p = this.allyPsy[j]!;
    const gain = Math.min(shockStress(severity) * (1 - this.lifeBonus('tailoring')), Math.max(0, PSY.gain.encounterCap - p.gained));
    p.gained += gain;
    this.allyStress[j] = Math.min(PSY.max, this.allyStress[j]! + gain);
    this.r.partyPsyche.allyShocks++;
    if (condition === 'composed') return;
    const active = this.now < p.until;
    const next = worse(active ? p.cond : 'composed', condition);
    // A composed leader steadies a shaken member sooner; panic is not shortened.
    const lead = this.condition() === 'composed' ? this.coordination : 0;
    const shakenMs = rallyShakenMs(PSY.shakenMs, lead);
    if (next === 'shaken' && lead > 0) this.r.partyPsyche.rallied++;
    p.cond = next;
    p.until = Math.max(active ? p.until : 0, this.now + (next === 'panicked' ? PSY.panicMs : shakenMs));
    this.allyOnset[j] = next;
  }

  /** chance per tick to act on a crossed threshold (decision latency) */
  react(emergency = false) {
    if (emergency) this.practice?.addAbility('emergencyResponse', 0.5);
    return this.rng.next() < clamp(H.reactBase + H.perPointJudgment * d8(this.judgmentNow())
      + (emergency ? abilityBonus(this.s.familiarity.abilityPractice, 'emergencyResponse') : 0), 0.15, 0.95);
  }
  /** HP % at or under which the character rests before the next fight (A48). */
  restBelow(): number {
    return restsBelow(this.policy, this.s.potions);
  }
  /** A camp spot on this area's map known well enough to rest at. */
  knowsCamp(): boolean {
    return this.knowsPlace('C');
  }
  knowsPlace(kind: 'C' | 'W'): boolean {
    return this.area.map.some((row, y) => [...row].some((c, x) => c === kind && atLeast(this.known(cellFragment(this.area.id, x, y)), 'inferred')));
  }

  /* ---- A48: concentration, the camp and the limit */
  /** What a fight cost in concentration: that it was one, how long, how the opponent compares, how many at once, shared among the fighters. */
  strain(mon: MonsterDef, ms: number, enemies: number, hunters: number, level: number): number {
    const C = PSY.concentration;
    const load = clamp(2 ** ((mon.level - level) / C.levelsToDouble), C.min, C.max);
    return (this.nerves.perFight + this.nerves.perSecond * ms / 1000 * load * (1 + C.perExtraEnemy * Math.max(0, enemies - hunters))) / hunters;
  }
  /** A hunter with a clear head sees a ring closing before it is closed. Rolled apart, so other fights keep their rolls. */
  noticesRing(): boolean {
    const N = H.notice;
    const chance = clamp(N.base + N.perDetection * (d8(this.a.detection) + this.skillBonus(this.s.searching))
      - N.perStress * Math.max(0, stressOf(this.s.familiarity.psyche) - N.clearBelow), N.min, N.max);
    return new Rng(deriveSeed(this.rng.state, 0x51e9)).next() < chance;
  }
  /** The policy's stress line for a camp break; null: the player wants none. */
  breakLine(): number | null {
    return breaksAt(this.policy);
  }
  /** A break is due: the character has reached its line, or a hired companion is close to asking to go home. */
  overLine(): boolean {
    const line = this.breakLine();
    if (!PSY.enabled || line === null) return false;
    if (stressOf(this.s.familiarity.psyche) >= line) return true;
    const limit = PSY.npcRestAbove - CAMP.companionMargin;
    return (this.s.party?.allies ?? []).some((al, j) => al.kind === 'npc' && !!al.mind && this.allyHp[j]! > 0 && this.allyStress[j]! >= limit);
  }
  /** Rested enough to hunt on: the character below its calm line, and every companion well clear of its limit. */
  calm(): boolean {
    if (stressOf(this.s.familiarity.psyche) > calmLine(this.breakLine() ?? PSY.limit)) return false;
    const goal = PSY.npcRestAbove - CAMP.companionMargin - CAMP.companionRelief;
    return (this.s.party?.allies ?? []).every((al, j) => al.kind !== 'npc' || !al.mind || this.allyHp[j]! <= 0 || this.allyStress[j]! <= goal);
  }
  atLimit(): boolean {
    return PSY.enabled && stressOf(this.s.familiarity.psyche) >= PSY.limit;
  }
  /** What a rest is decided by: whoever fights beside the character has to be fit for the next fight too (`restHp`). */
  partyHp(): number {
    return restHp(this.hpFrac, (this.s.party?.allies ?? []).map((al, j) => this.allyHp[j]! / al.maxHp));
  }
  /** Hurt as far as the player's rest line, or so badly that nobody would look for a fight. */
  hurt(): boolean {
    return this.hpFrac <= H.field.forcedRest || this.partyHp() <= this.restBelow();
  }
  /** Between fights: is it time to rest? At the limit there is no staying. */
  takeStock() {
    if (this.s.camp) return;
    // A line raised in the middle of a hunt counts as well.
    const weapon = this.weaponCalls();
    if (weapon) this.startReturn(weapon);
    else if (this.atLimit()) this.startReturn('limit');
    else if (this.overLine()) this.pitch('stress');
    else if (this.hurt()) this.pitch('rest');
  }
  /** How each companion comes out of the pass, in the report and in the state the next pass goes on from. */
  noteCompanions() {
    this.s.party?.allies.forEach((al, j) => {
      this.r.allyHp[al.key] = al.hp = this.allyHp[j]!;
      if (al.mind) this.r.allyStress[al.key] = al.mind.stress = this.allyStress[j]!;
    });
  }
  /**
   * A hired companion past its limit needs rest. Where the party takes camp breaks it gets one along with everybody else (A48).
   * Told to hunt on without any, it goes home on its own and is not seen again on this outing (Phase 13). Looked at after every
   * bout, so that it makes no difference how often a hunt is settled.
   */
  partWays() {
    const party = this.s.party;
    if (!party || !PSY.enabled || this.s.phase !== 'hunting' || this.breakLine() !== null) return;
    const stays = party.allies.map((al, j) => al.kind !== 'npc' || !al.mind || this.allyStress[j]! <= PSY.npcRestAbove);
    if (!stays.includes(false)) return;
    this.noteCompanions();
    for (const al of party.allies.filter((_, j) => !stays[j])) {
      this.r.left.push(al.key);
      if (party.command && al.key === `npc:${party.command.npcId}`) delete party.command;
      this.log(`${subject(al.nameKo)} 지쳐 먼저 돌아감`);
    }
    const rest = <T>(of: readonly T[]) => of.filter((_, j) => stays[j]);
    party.allies = rest(party.allies);
    this.allyHp = rest(this.allyHp);
    this.allyStress = rest(this.allyStress);
    this.allyRecovery = rest(this.allyRecovery);
    if (!party.allies.length) delete this.s.party;
    this.lineUp();
  }
  /** Stop hunting and look for a place to rest. */
  pitch(reason: CampReason) {
    const s = this.s;
    const tired = stressOf(s.familiarity.psyche) >= (this.breakLine() ?? Infinity) ? undefined
      : (s.party?.allies ?? []).find((al, j) => al.kind === 'npc' && this.allyStress[j]! >= PSY.npcRestAbove - CAMP.companionMargin);
    s.camp = { reason, setup: H.rest.setup, bouts: 0 };
    if (reason === 'stress') this.r.camp.breaks++;
    else this.r.camp.rests++;
    this.log(reason === 'stress' && tired ? `${subject(tired.nameKo)} 지쳐 함께 쉴 자리를 찾음`
      : reason === 'stress' ? '긴장이 쌓여 야영할 자리를 찾음'
      : this.partyHp() < this.hpFrac * 100 ? `다친 동료와 쉴 자리를 찾음 (파티 평균 HP ${Math.round(this.partyHp())}%)`
      : `쉴 자리를 찾음 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
  }
  /** Food comes from the hunt's own pack: drops join it, what is used leaves it. Totals go to the report for the server. */
  store(itemId: string, n: number) {
    if (!CAMP_FOOD.has(itemId)) return;
    const pantry = this.s.pantry ??= {};
    pantry[itemId] = (pantry[itemId] ?? 0) + n;
  }
  private use(itemId: string, n: number) {
    this.store(itemId, -n);
    const used = this.r.camp.used;
    used[itemId] = (used[itemId] ?? 0) + n;
  }
  /** One unit of a life skill done at camp: practised like a unit in the workshop. */
  private practiseLife(r: Recipe) {
    const prof = this.s.life?.[r.skill];
    if (prof !== undefined) this.s.life = { ...this.s.life, [r.skill]: lifeGrowth(prof, r, 1) };
  }
  private relieveAll(amount: number, share: number) {
    this.stress(-amount, false);
    (this.s.party?.allies ?? []).forEach((al, j) => {
      if (this.allyHp[j]! > 0) this.allyStress[j] = Math.max(0, this.allyStress[j]! - amount * share);
    });
  }
  private eat(itemId: string) {
    const relief = mealRelief(itemId);
    this.relieveAll(relief, CAMP.companionShare);
    this.r.camp.eaten[itemId] = (this.r.camp.eaten[itemId] ?? 0) + 1;
    this.log(`${withParticle(getItem(itemId)?.nameKo ?? itemId, '을', '를')} 먹고 긴장을 풂 (스트레스 −${relief})`);
  }

  /** One bout of a rest or a camp break (A48). HP has already recovered, faster once the character has settled in. */
  campBout(): HuntOutcome {
    const s = this.s, camp = s.camp!;
    const settling = camp.setup > 0;
    camp.bouts++;
    this.r.camp[settling ? 'settled' : 'rested']++;
    // Whoever rests looks around for a better place to rest; a fisher looks for water too.
    const spots = [...(this.knowsCamp() ? [] : ['C']), ...(s.life?.fishing !== undefined && !this.knowsPlace('W') ? ['W'] : [])];
    for (const kind of spots) {
      const cells = this.area.map.flatMap((row, y) => [...row].flatMap((c, x) => (c === kind ? [cellFragment(this.area.id, x, y)] : [])));
      if (cells.length && this.rng.next() < CAMP.scout) this.addFragment(cells[this.rng.int(0, cells.length - 1)]!);
    }
    const known = this.knowsCamp();
    const ev: Extract<TraceEvent, { k: 'camp' }> = { t: 0, k: 'camp', why: camp.reason, known, ...(settling && { setup: camp.setup }) };
    const rod = this.knowsPlace('W') ? campFishing(s.life) : undefined;
    if (settling) camp.setup--;
    else {
      const pace = (camp.reason !== 'stress' ? PSY.relief.woundRestBout : known ? this.nerves.campRestBout : this.nerves.hiddenRestBout)
        * sharedWatch(this.allyHp.filter((hp) => hp > 0).length) * (this.area.shade ? CAMP.shade : 1);
      this.stress(-pace * (known || rod ? 1 + this.lifeBonus('fishing') : 1), false);
      (s.party?.allies ?? []).forEach((al, j) => {
        if (this.allyHp[j]! > 0) this.allyStress[j] = Math.max(0, this.allyStress[j]! - pace);
      });
    }
    if (camp.reason === 'stress' && !settling) {
      if (rod) {
        ev.fish = 1;
        camp.fishing = (camp.fishing ?? 0) + 1;
        if (camp.fishing >= recipeBouts(rod)) {
          camp.fishing = 0;
          this.practiseLife(rod);
          this.r.drops[rod.output] = (this.r.drops[rod.output] ?? 0) + rod.quantity;
          this.r.camp.caught[rod.output] = (this.r.camp.caught[rod.output] ?? 0) + rod.quantity;
          this.store(rod.output, rod.quantity);
          ev.caught = rod.output;
        }
      }
      this.tendFire(camp, ev);
    }
    // What the bout is about comes first, ahead of the recovery it brings.
    this.cur?.ev.unshift(ev);
    // Nobody rests unseen for certain: the more dangerous the ground, the sooner something comes along.
    const risk = this.area.encounterChance * H.rest.found[this.area.risk] * (settling ? H.rest.settling : 1) * (known ? BALANCE.knowledge.campRestFactor : 1)
      * (this.area.guarded ? BALANCE.world.work.does.guard : 1);
    if (this.rng.next() < risk) {
      this.r.camp.found++;
      const res = this.fight(pickSpawn(this.area, this.rng), false);
      if (res === 'dead') return 'dead';
      if (res === 'crystal') return this.teleport();
      // The place is known to them now. Whoever still needs rest looks for another one.
      if (camp.reason === 'stress' && res !== 'fled') camp.setup = H.rest.setup;
      else delete s.camp;
      if (res === 'fled') return this.breakOff();
      this.heedLines();
      return 'continue';
    }
    if (settling || this.partyHp() < H.rest.until) return 'continue';
    if (camp.reason === 'stress' && !this.calm() && camp.bouts < CAMP.maxBouts) return 'continue';
    delete s.camp;
    if (camp.reason === 'stress' && !this.calm() && this.overLine()) {
      // Two hours were not enough to get back under the line: this place does not let the character rest.
      this.startReturn('limit');
      return 'continue';
    }
    ev.over = 1;
    this.log(camp.reason === 'stress' ? '야영을 마치고 사냥을 이어 감' : '숨을 고르고 사냥을 이어 감');
    return 'continue';
  }
  /** The meal of a break: cooked over the fire if the character can, else what it carries. One a break. */
  private tendFire(camp: CampState, ev: Extract<TraceEvent, { k: 'camp' }>) {
    if (camp.fed) return;
    const need = stressOf(this.s.familiarity.psyche) - calmLine(this.breakLine() ?? PSY.limit);
    const pantry = this.s.pantry ??= {};
    if (camp.cooking) {
      ev.cook = camp.cooking.recipe;
      if (--camp.cooking.left > 0) return;
      const dish = getRecipe(camp.cooking.recipe)!;
      delete camp.cooking;
      if (canMake(dish, pantry)) {
        for (const [id, n] of Object.entries(dish.inputs)) this.use(id, n);
        this.practiseLife(dish);
        this.r.camp.cooked[dish.output] = (this.r.camp.cooked[dish.output] ?? 0) + dish.quantity;
        if (dish.quantity > 1) {
          this.r.drops[dish.output] = (this.r.drops[dish.output] ?? 0) + dish.quantity - 1;
          this.store(dish.output, dish.quantity - 1);
        }
        this.eat(dish.output);
        ev.ate = dish.output;
        camp.fed = true;
        return;
      }
    }
    if (need <= 0) return;
    const dish = campDish(this.s.life, pantry, need);
    const meal = carriedMeal(pantry, need);
    // Whoever brought a better meal along eats that one, instead of saving it for a worse day (A52, hunt-2).
    const enough = !this.hunt2 || !meal || mealRelief(dish?.output ?? '') >= Math.min(need, mealRelief(meal));
    if (dish && enough) {
      camp.cooking = { recipe: dish.id, left: recipeBouts(dish) };
      ev.cook = dish.id;
      return;
    }
    if (meal) {
      this.use(meal, 1);
      this.eat(meal);
      ev.ate = meal;
      camp.fed = true;
    }
  }

  /**
   * Who comes along with `front` (A45). Drawn from a stream of its own, and only where the area's table says a group can be
   * mixed, so grounds whose groups are all of one kind keep the rolls they had. One build per species and group.
   */
  company(front: MonsterDef, count: number, prepared: (m: MonsterDef) => MonsterDef): MonsterDef[] {
    if (front.named) {
      const kind = front.named.company;
      return kind && count > 0 ? Array<MonsterDef>(count).fill(prepared(fieldMonster(this.area, getMonster(kind)!, 0.5))) : [];
    }
    if (front.chief) front = prepared(fieldMonster(this.area, getMonster(front.id)!, 0.5));
    // A group with somebody in it who is to be spared is let go by; the one taken on instead has none (A46).
    const table = count > 0 ? this.area.spawns.find((s) => s.monsterId === front.id)?.with?.filter((w) => !this.s.spare?.includes(w.monsterId)) : undefined;
    if (!table) return Array<MonsterDef>(count).fill(front);
    const rng = new Rng(deriveSeed(this.rng.state, 0xc0a97));
    const kinds = new Map<string, MonsterDef>();
    return Array.from({ length: count }, () => {
      let roll = rng.next();
      const line = table.find((w) => (roll -= w.chance) < 0);
      if (!line) return front;
      if (!kinds.has(line.monsterId)) kinds.set(line.monsterId, prepared(fieldMonster(this.area, getMonster(line.monsterId)!, rng.next())));
      return kinds.get(line.monsterId)!;
    });
  }

  /** Only a sighted species can override the general doctrine. A pinned technique replaces the weighted cycle. */
  encounterPolicy(mon: MonsterDef): HuntingPolicy {
    const p = this.policy;
    if (this.s.spare?.includes(mon.id)) return { ...p, engage: 'scout', scoutFocus: 'monster' };
    const rule = p.monsterRules?.find((r) => r.monsterId === mon.id);
    if (!rule || !this.known(`monster:${mon.id}:sighted`)) return p;
    return {
      ...p,
      scoutFocus: rule.mode === 'scout' ? 'monster' : p.scoutFocus,
      engage: rule.mode ? (rule.mode === 'scout' ? 'scout' : 'all') : p.engage,
      defenseStyle: rule.mode && rule.mode !== 'scout' && rule.mode !== 'avoid' ? rule.mode : p.defenseStyle,
      swordSkills: rule.swordSkills ?? p.swordSkills,
      // The global timeline would otherwise bypass the species' technique or usage preference.
      chain: rule.swordSkillId || rule.swordSkills ? undefined : p.chain,
      ...(rule.swordSkillId ? { swordSkillId: rule.swordSkillId, swordSkillWeights: undefined } : {}),
    };
  }

  /** The engage rule, judged on the level the character can see. A species marked to be left alone always is. */
  shouldAvoid(mon: MonsterDef, policy: HuntingPolicy): boolean {
    if (policy.monsterRules?.some((r) => r.monsterId === mon.id && r.mode === 'avoid') && this.known(`monster:${mon.id}:sighted`)) return true;
    // Whoever went after it does not turn away because it is strong; out to look, one still only looks.
    if ((mon.named || mon.chief) && policy.engage !== 'scout') return false;
    switch (policy.engage ?? 'all') {
      case 'scout': return true;
      case 'all': return false;
      case 'avoidStrong': return mon.level >= this.s.level + H.strongLevelGap;
      case 'weakOnly': return mon.level > this.s.level;
    }
  }

  /** A creature to be left alone rather than looked at: slipped past where it is met. */
  unwelcome(mon: MonsterDef): boolean {
    const p = this.encounterPolicy(mon);
    return p.engage !== 'scout' && this.shouldAvoid(mon, p);
  }
  /**
   * Whether this group is seen from afar and walked around (A48). Being told to leave a species alone means as much: for
   * one the character knows by sight it does not come down to slipping past at the last moment. Rolled apart, so hunts
   * without such an order keep their rolls.
   */
  givesWideBerth(group: readonly MonsterDef[]): boolean {
    const clear = (m: MonsterDef) => !!this.s.spare?.includes(m.id) || (this.unwelcome(m) && !!this.known(`monster:${m.id}:sighted`));
    return group.some(clear) && new Rng(deriveSeed(this.rng.state, 0x71de)).next() < H.wideBerth;
  }

  /**
   * Whether to spend this attack on a Sword Skill. An "opening" is a window where the skill's startup and
   * post-motion delay would finish before the monster swings again, so the character is never exposed.
   */
  /** the Sword Skill usage in force now (the low-HP override applies under the disengage line) */
  usageNow(p: HuntingPolicy): SwordSkillUsage {
    const usage = this.usageByLine(p);
    // Shaken: defensive priority — a technique only in an opening the character judges safe.
    return this.condition() === 'shaken' ? leastOf(usage, 'opportunistic') : usage;
  }
  usageByLine(p: HuntingPolicy): SwordSkillUsage {
    return this.hpFrac * 100 <= p.disengageAt
      ? (p.lowHpSwordSkills ?? 'opportunistic') === 'same' ? p.swordSkills : p.lowHpSwordSkills === 'none' ? 'none' : leastOf(p.swordSkills, 'opportunistic')
      : p.swordSkills;
  }

  /**
   * Whether to use `skill` now. An opening: the next attack aimed at the character (`threatAt`) lands after the
   * technique's startup and post-motion, or the technique can land inside a wind-up it expects to break.
   */
  skillOpening(skill: SwordSkillDef, t: number, threatAt: number, monId: string, marginAdjMs: number,
    breaks: (startupMs: number) => boolean) {
    return this.openingKind(skill, t, threatAt, monId, marginAdjMs, breaks) !== null;
  }
  /** Which opening the character sees: clear of the next blow, or a wind-up it expects to break. */
  openingKind(skill: SwordSkillDef, t: number, threatAt: number, monId: string, marginAdjMs: number,
    breaks: (startupMs: number) => boolean): 'safeOpening' | 'expectedBreak' | 'windup' | null {
    const timing = swordSkillEffect(this.s.familiarity, skill);
    const confidence = this.known(`monster:${monId}:interval`);
    const margin = openingMargin(this.s.familiarity.abilityPractice, confidence, BALANCE.knowledge.openingMarginMs[confidence ?? 'unknown'], marginAdjMs);
    if (threatAt - t >= timing.startupMs + timing.postMotionDelayMs + margin) return 'safeOpening';
    return breaks(timing.startupMs) ? 'expectedBreak' : this.strikesFirst?.(skill, timing.startupMs) ? 'windup' : null;
  }

  wantsSwordSkill(
    skill: SwordSkillDef, attacks: number, t: number, threatAt: number, monFrac: number, monId: string, p: HuntingPolicy,
    marginAdjMs = 0, breaks: (startupMs: number) => boolean = () => false, recordPractice = true,
  ): boolean {
    return this.judgeSwordSkill(skill, attacks, t, threatAt, monFrac, monId, p, marginAdjMs, breaks, recordPractice).use;
  }

  /** The usage rule's verdict, with the reason that actually decided it. */
  judgeSwordSkill(
    skill: SwordSkillDef, attacks: number, t: number, threatAt: number, monFrac: number, monId: string, p: HuntingPolicy,
    marginAdjMs = 0, breaks: (startupMs: number) => boolean = () => false, recordPractice = true,
  ): TechniqueJudgment {
    const mode = this.usageNow(p);
    if (mode === 'none') return { use: false, reason: 'usageNone' };
    const timing = swordSkillEffect(this.s.familiarity, skill);
    const kind = this.openingKind(skill,t,threatAt,monId,marginAdjMs,breaks);
    const opening = kind !== null;
    const finisher = monFrac <= H.finisherAt;
    const cadenceDue = mode === 'balanced' && attacks % H.swordSkillEvery.balanced === 0;
    const threatened = Number.isFinite(threatAt) && threatAt - t < timing.startupMs + timing.postMotionDelayMs;
    const restraint = shouldRestrain(this.s.familiarity.abilityPractice, mode, this.hpFrac, opening, cadenceDue, threatened);
    const featureRestraint = mode === 'balanced' && !opening && threatened && !p.swordSkillId && !p.swordSkillWeights && featureDefersUnsafeCadence(this.s.features);
    if (recordPractice && !opening && threatened && (mode === 'opportunistic' || (mode === 'balanced' && (!cadenceDue || restraint || featureRestraint)))) {
      this.practice?.addAbility('attackRestraint', 0.5);
    }
    if (restraint || featureRestraint) return { use: false, reason: 'restraint' };
    switch (mode) {
      case 'finisher': return { use: finisher, reason: finisher ? 'finisher' : 'noOpening' };
      case 'opportunistic': return { use: opening, reason: kind ?? 'noOpening' };
      case 'balanced':
      case 'aggressive': {
        const cadence = attacks % H.swordSkillEvery[mode] === 0;
        return { use: opening || cadence, reason: kind ?? (cadence ? 'cadence' : 'noOpening') };
      }
    }
  }

  stat(id: string): AttackStat {
    return (this.r.attackStats[id] ??= { uses: 0, landed: 0, cut: 0, countered: 0, dmg: 0, dmgTaken: 0, ms: 0 });
  }

  /** Damage multiplier the monster takes from a pattern (authoritative; the character only learns it by hitting). */
  affinity(mon: MonsterDef, pattern: AttackPattern): number {
    return mon.affinity?.[pattern] ?? 1;
  }
  /** What this account has learned about the pattern: only an inferred or verified fact steers choices. */
  knownBand(mon: MonsterDef, pattern: AttackPattern): 'resist' | 'normal' | 'weak' | null {
    return atLeast(this.known(`monster:${mon.id}:affinity:${pattern}`), 'inferred') ? affinityBand(this.affinity(mon, pattern)) : null;
  }

  /**
   * Picks the technique for this attack from the rotation. Known affinity overrides the rotation order: a technique
   * the monster is known to be weak to comes first, and one it is known to resist is skipped while another remains.
   */
  chooseSwordSkill<T extends SwordSkillDef>(rotation: readonly T[], turn: number, mon: MonsterDef, read: readonly string[] = []): T | undefined {
    if (rotation.length === 0) return undefined;
    const band = (s: T) => this.knownBand(mon, playerAttack(this.s.weapon.type, s.id).pattern);
    const order = rotation.map((_, i) => rotation[(turn + i) % rotation.length]!);
    // A technique the monster has started to read is set aside for one turn when another usable one exists (A31).
    const fresh = order.filter((s) => !read.includes(s.id));
    const pool = fresh.some((s) => band(s) !== 'resist') ? fresh : order;
    return pool.find((s) => band(s) === 'weak') ?? pool.find((s) => band(s) !== 'resist') ?? pool[0];
  }

  composurePenalty() {
    return this.hpFrac < 0.5 ? Math.max(0, H.composurePenaltyMax - 0.01 * d8(this.a.composure)) : 0;
  }

  grow(which: 'weaponSkill' | 'searching' | 'hiding' | 'martialArts', base: number, challenge: number, context: string, opponent: MonsterDef) {
    const sk = this.s[which];
    if (!sk) return;
    const before = which === 'weaponSkill' ? nextSwordSkill(sk.id, sk.proficiency) : null;
    const g = gainFieldProficiency(proficiencyStat(opponent.stats, which), {
      current: sk.proficiency, base, challenge, recent: sk.recent, context,
      aptitude: 1 + 0.01 * d8(this.a.skillExecution),
    });
    sk.proficiency = g.proficiency;
    sk.recent = g.recent;
    if (before && sk.proficiency >= before.unlockAt) {
      this.r.unlocks.push({ skillId: sk.id, swordSkillId: before.id, atProficiency: before.unlockAt });
      this.log(`소드 스킬 「${before.nameKo}」 개방`);
    }
  }

  trainRecovery(i: number, mon: MonsterDef, damage: number, hpBefore: number) {
    if (damage <= 0) return;
    const stats = i ? this.allyRecovery[i - 1]! : this.s.familiarity;
    const level = i ? this.s.party!.allies[i - 1]!.level : this.s.level;
    stats.regeneration = learnRegeneration(stats.regeneration, damage,
      challengeFor(mon) * fieldGrowthScale(this.area.floor, level), fieldLimits(this.area.floor).familiarity, hpBefore);
  }

  damage(amount: number, mon: MonsterDef, ability: MonsterAbility | null, anticipated = true): boolean {
    const before = this.s.hp;
    const dmg = Math.max(1, Math.round(amount));
    this.s.hp = Math.max(0, this.s.hp - dmg);
    this.r.damageTaken += dmg;
    this.trainRecovery(0, mon, dmg, before / this.s.maxHp);
    this.r.minHpFraction = Math.min(this.r.minHpFraction, this.hpFrac);
    if (ability || dmg >= this.s.maxHp * 0.15) {
      this.log(`${ability ? `${mon.nameKo}의 ${ability.nameKo}` : mon.nameKo}에 ${dmg} 피해 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
    }
    if (this.s.hp <= 0) {
      this.r.deathCause = { monsterId: mon.id, abilityId: ability?.id ?? null, damage: dmg, hpBefore: before };
      this.log(`HP 0 — 사망`);
      return true;
    }
    this.dangerEvent(dmg, ability ? `monster:${mon.id}:ability:${ability.id}` : `monster:${mon.id}:attack`, anticipated);
    return false;
  }

  observe(mon: MonsterDef, ability?: MonsterAbility, scouting = false, tracking = false) {
    const chance = H.observeBase + H.perPointObservation * d8(this.a.observation) + this.skillBonus(this.s.searching) * 0.02
      + (scouting ? H.scouting.observationBonus : 0) + (tracking ? H.scouting.trackingBonus + abilityBonus(this.s.familiarity.abilityPractice, 'tracking') : 0);
    const observationChance = (id: string) => chance + analysisBonus(this.s.familiarity.abilityPractice, this.own(id));
    if (!ability) {
      this.addFragment(`monster:${mon.id}:sighted`);
      this.addFragment(`monster:${mon.id}:habitat:${this.area.id}`);
      // Watching from cover reveals behaviour, never untested damage affinities or drops.
      if (scouting) {
        if (this.rng.next() < observationChance(`monster:${mon.id}:attack`)) this.addFragment(`monster:${mon.id}:attack`);
        if (this.rng.next() < observationChance(`monster:${mon.id}:interval`)) this.addFragment(`monster:${mon.id}:interval`);
        const seen = mon.abilities.find((ab) => this.rng.next() < ab.chance);
        if (seen) this.observe(mon, seen, true, tracking);
        for (const habit of [mon.front, mon.keen]) {
          if (habit && this.rng.next() < habit.chance) this.addFragment(`monster:${mon.id}:ability:${habit.id}`);
        }
      }
      return;
    }
    if (this.rng.next() < observationChance(`monster:${mon.id}:ability:${ability.id}`)) this.addFragment(`monster:${mon.id}:ability:${ability.id}`);
  }

  /** scales and stochastically rounds (deterministic RNG) so small per-kill values still add up correctly */
  scaled(v: number, scale: number): number {
    const x = v * scale;
    const whole = Math.floor(x);
    return whole + (this.rng.next() < x - whole ? 1 : 0);
  }

  gainXp(xp: number) {
    if (xp <= 0) return 0;
    const r = applyFloorXp(this.area.floor, this.s.level, this.s.xp, xp);
    this.r.xpGained += r.credited;
    this.s.xp = r.xp;
    if (r.levelsGained.length) {
      this.s.level = r.level;
      // The way being trained shows with the level itself, however long it is until somebody looks (A67).
      Object.assign(this.s.attributes, grownBy(this.s.attributes, r.levelsGained, this.s.learning));
      this.s.maxHp = maxHpFor(r.level, this.s.attributes);
      this.r.levelsGained.push(...r.levelsGained);
      this.log(`레벨 ${r.level} 도달`);
    }
    return r.credited;
  }

  // Potion regeneration runs independently of targeting and natural recovery mastery.
  regenerate(i: number, hp: number, ms: number, rate = 0, relieved = false, at?: number) {
    const vitals = i ? this.allyRecovery[i - 1]! : this.s;
    const max = i ? this.s.party!.allies[i - 1]!.maxHp : this.s.maxHp;
    const step = Math.min(ms, vitals.hotMs);
    const boosted = step > 0;
    const potion = step * vitals.hotRate;
    vitals.hotMs -= step;
    if (!vitals.hotMs) vitals.hotRate = 0;
    if (hp <= 0 || hp >= max) return hp;
    const base = max * rate * ms / 1000;
    const after = Math.min(max, hp + base + potion);
    const gain = Math.round(after) - Math.round(hp);
    if (i) this.r.allyRegeneration += gain;
    else this.r.regeneration += gain;
    if (gain && at !== undefined && this.cur) this.ev({ t: at, k: 'regen', i, h: Math.round(after), gain, relieved, potion: boosted });
    return after;
  }

  finishBout(outcome: HuntOutcome) {
    // Only leftover travel time. Combat ticks already advanced each active boost.
    const travel = outcome === 'dead' ? 0 : Math.max(0, H.boutSeconds * 1000 - this.elapsed);
    this.tBase = 0;
    const finish = (i: number, hp: number) => {
      const remaining = Math.min(travel, (i ? this.allyRecovery[i - 1]! : this.s).hotMs);
      for (let dt = 0; dt < remaining; dt += 1000) {
        const step = Math.min(1000, remaining - dt);
        hp = this.regenerate(i, hp, step, 0, false, this.elapsed + dt + step);
      }
      return hp > 0 ? Math.max(1, Math.round(hp)) : 0;
    };
    this.s.hp = finish(0, this.s.hp);
    this.allyHp = this.allyHp.map((hp, j) => finish(j + 1, hp));
    // Regeneration is renewable. Consumables still run out.
  }

  drinkPotion() {
    this.s.potions -= 1;
    this.r.potionsUsed += 1;
    this.s.hotMs = H.potion.durationMs;
    this.s.hotRate = (this.s.maxHp * H.potion.healFraction) / H.potion.durationMs;
    this.ev({ t: this.now, k: 'potion', h: Math.round(this.s.hp) });
    this.log(`회복 포션 사용 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
  }

  /** `failed`: flights already failed in this encounter. Every step away counts, so the next one starts further off (A48). */
  fleeChance(mon: MonsterDef, failed = 0) {
    return clamp(
      H.fleeBase + H.fleeGain * failed + 0.04 * d8(escapeRating(this.a)) + 0.02 * this.skillBonus(this.s.hiding) - mon.pursuit
        + abilityBonus(this.s.familiarity.abilityPractice, 'disengagement'),
      0.05, 0.9,
    );
  }

  /**
   * One encounter, simulated in fixed ticks. Returns how it ended.
   * `returning`: the character is walking home and tries to flee first.
   *
   * Hunters: index 0 is the character, 1..n its party companions, and all of them follow the same rules (A32): each runs
   * its own timeline as a timetable from the moment its position opens, with its weapon style and its techniques' side
   * effects. Hunting alone is a party of one. The monster winds up each attack aimed at the hunter it hates most at
   * that moment (A30); a Sword Skill landing during a breakable wind-up cancels it (A29). When a technique lands, the
   * next partner in the rotation whose own next step is a technique due within the Switch window steps in now: it takes
   * over the blow aimed at the caller, the caller sheds hate and the monster's read of the technique resets (A31).
   */
  fight(first: MonsterDef, returning: boolean): 'won' | 'fled' | 'crystal' | 'dead' | 'reset' | 'avoided' {
    // As strained as it comes into the fight it fights to the end of it (A88).
    const a = this.a, might = 1 - this.weariness() / 100, plate = this.s.armorDef * might;
    const prepared = (m: MonsterDef) => this.shared ? { ...m, intervalMs: fieldInterval(m) } : m;
    /** the enemy in front; what depends on its species is read again when another one takes its place (`face`) */
    let mon = prepared(first);
    let defense = monsterDefense(getMonster(mon.id)!, this.area.floor);
    this.featureEvidence.clear();
    this.lastFeatureHit=undefined;
    this.psy = { cond: 'composed', until: 0, lowHp: false, nearDeath: false, largest: 0, gained: 0, alliesDown: 0, largestSeen: 0 };
    this.psyOnset = null;
    // One special head per encounter. Ordinary pack members and reinforcements never chain summons.
    const grove = this.area.id === 'f1-nepent-grove';
    const morph = mon.id === 'littleNepenthes' ? new Rng(deriveSeed(this.rng.state, 0xf107)).next() : 1;
    let variant: 'flower' | 'fruit' | undefined = morph < (grove ? 0.10 : 0.04) ? 'flower'
      : morph < (grove ? 0.26 : 0.09) ? 'fruit' : undefined;
    /** called in by a howl: they step up once the group is beaten */
    const called: MonsterDef[] = [];
    let policy = this.encounterPolicy(mon);
    let speciesRule = policy.engage !== 'scout' && this.known(`monster:${mon.id}:sighted`)
      ? policy.monsterRules?.find(r => r.monsterId === mon.id) : undefined;
    const entered = { engage: policy.engage, scoutFocus: policy.scoutFocus };
    const scouting = !returning && policy.engage === 'scout';
    const survey = scouting && policy.scoutFocus === 'area';
    const tracking = scouting && policy.scoutFocus === 'monster';
    // Whoever knows what a burst fruit brings aims past it, unless told otherwise (A48): that is what kills a lone hunter there.
    const response = variant === 'fruit' && this.known('monster:littleNepenthes:ability:fruit')
      ? policy.fruitResponse ?? 'precise' : undefined;
    if (variant) {
      this.addFragment('monster:littleNepenthes:ability:' + variant);
      this.log(variant === 'flower' ? '꽃 핀 개체 발견 · 밑씨 채집 가능'
        : response === 'precise' ? '붉은 열매를 피해 몸통을 조준' : '붉은 열매 발견 · 휩쓸기와 내려찍기 주의');
    }
    const evadeBias = featurePreference(this.s.features, 'evade');
    const guardBias = featurePreference(this.s.features, 'guard');
    const defenseStyleOf = (p: HuntingPolicy) => scouting ? 'evade' : p.defenseStyle ?? (evadeBias > guardBias && evadeBias > 0 ? 'evade' : guardBias > 0 ? 'guard' : 'balanced');
    let styleId = defenseStyleOf(policy);
    this.practice = new FieldPractice(mon, styleId);
    if (!survey) this.observe(mon, undefined, scouting, tracking);
    const hunters = 1 + (this.s.party?.allies.length ?? 0);
    let pack = 1;
    /** a ring of enemies seen in time (A48): the encounter ends before it starts */
    let slipped = false;
    // a leader has as many around it as have come for it (A63); a lone hunter waits until it stands alone
    if (this.alarm) pack = alarmCalls(this.area.floor, hunters);
    else if (mon.chief) pack = hunters;
    else if (!returning && !scouting && this.area.surroundChance) {
      const ambushRoll = this.rng.next();
      const { min, max } = fieldPackRange(hunters, policy.groupSearch);
      pack = min === max ? min : this.rng.int(min, max);
      const cautious = policy.groupSearch === 'cautious';
      if (cautious) this.practice.addAbility('riskAssessment');
      // A lone hunter looks for stragglers, not for groups, unless it is told to seek them out (A48).
      const surroundChance = this.area.surroundChance * (cautious || (hunters === 1 && policy.groupSearch !== 'packs') ? 0.4 * (1 - abilityBonus(this.s.familiarity.abilityPractice, 'riskAssessment')) : 1);
      if (ambushRoll < surroundChance) {
        pack = Math.max(3, pack);
        // More of them than there are hunters is a ring to stay out of. Whoever was told to look for groups has found one.
        slipped = pack > hunters && policy.groupSearch !== 'packs' && this.noticesRing();
      }
    }
    // Stagger first attacks over the same span as the original three-enemy ambush.
    // A wing keeps its opponent and attack clock as the front enemy falls.
    const firstFlank = pack > 1 && hunters > 1 ? this.rng.int(0, hunters - 1) : 0;
    const flankTimers: { due: number; target: number; mon: MonsterDef; seen?: boolean; /** what it has taken standing behind (A67) */ hurt?: number; /** still on its way until then */ from?: number }[] =
      this.company(mon, pack - 1, prepared).map((other, j) => ({
        due: other.intervalMs * (0.55 + 0.4 * j / Math.max(1, pack - 2)),
        target: (firstFlank + j) % hunters,
        mon: other, seen: other !== mon,
      }));
    // Everyone in the group is in plain sight from the start, whoever stands in front.
    for (const wing of flankTimers) if (wing.seen) this.observe(wing.mon);
    const around = !returning && !slipped && !this.alarm && this.givesWideBerth([mon, ...flankTimers.map((f) => f.mon)]);
    /** who waits behind the front enemy, for the playback; nothing to say when they are all alike */
    const behind = () => (mon.chief && flankTimers.length) || flankTimers.some((f) => f.mon.id !== mon.id) ? { others: flankTimers.map((f) => f.mon.id) } : {};
    const growth = fieldGrowthScale(this.area.floor, this.s.level);
    this.log(scouting ? `${mon.nameKo} 정보수집` : `${withParticle(mon.nameKo, '과', '와')} 교전${returning ? ' (귀환 중 습격)' : ''}`);

    // A lookout recognises the rustle above the trail after seeing this species.
    const canopy = mon.id === 'forestWasp' ? (this.known('monster:forestWasp:sighted')
      && (policy.groupSearch === 'cautious' || scouting) ? -0.12 : 0.12) : 0;
    const ambush = clamp(0.25 + canopy - 0.02 * (d8(a.detection) + this.skillBonus(this.s.searching))
      - abilityBonus(this.s.familiarity.abilityPractice, 'intuition'), 0.02, 0.5);
    let stance = H.defenseStyle[styleId];
    const familiarityLimit = fieldLimits(this.area.floor).familiarity;
    if (scouting) {
      this.practice.add(survey ? 'spatialAwareness' : 'observation', tracking ? 2 : 1.5);
      this.practice.add('detection');
      if (tracking) this.practice.addAbility('tracking');
    }
    if (!returning && (scouting || policy.groupSearch === 'cautious')) this.practice.addAbility('intuition');
    const settlePractice = () => {
      const own = this.s.attributes, endurance = own.endurance;
      this.practice!.apply(own, this.s.familiarity, this.area.floor, this.s.level);
      if (endurance !== own.endurance) this.s.maxHp = maxHpFor(this.s.level, own);
      this.practice = undefined;
    };
    let t = 0;
    const ambushed = this.rng.next() < ambush && !around;
    if (ambushed) this.stress(PSY.gain.ambushed);
    let monNext = ambushed ? 0 : mon.intervalMs * H.field.openingRatio;
    /** When the character expects the next attack to start: what it saw plus the monster's average recovery.
     * The actual time (`monNext`) includes a random recovery draw the character cannot know. */
    let monSeen = monNext;
    this.now = 0;
    // Companions stay out of a reconnaissance; they walk home with the character.
    const allies = scouting ? [] : this.allyRuns();
    const party = allies.length > 0;
    const captain = party && !returning && !scouting ? this.s.party?.command : undefined;
    const underCaptain = (p: HuntingPolicy): HuntingPolicy => captain ? { ...p, position: captain.position, tempo: captain.tempo, switch: 'mutual' } : p;
    policy = underCaptain(policy);
    if (this.cur?.me) this.cur.me.position = this.myPosition(policy).id;
    let tables = speciesTables(speciesRule);
    let selectedTable = speciesRule && selectSpeciesTable(tables, {
      ambushed, party, pack, hpFraction: this.hpFrac,
    });
    let timetable = selectedTable?.plan;
    if (timetable) policy = { ...policy, chain: timetable.chain, doctrine: 'timetable' };
    let tableUsed = false;
    this.runs = allies;
    this.allyPsy = allies.map(() => ({ cond: 'composed' as PsychCondition, until: 0, gained: 0, lowHp: false }));
    this.allyOnset = allies.map(() => null);
    // The character as party leader coordinates while it stays composed; its practised leadership sets how well.
    this.coordination = PP.enabled && PSY.enabled && party && this.leads && !scouting
      ? leaderCoordination(abilityRating(this.s.familiarity.abilityPractice?.leadership), 'composed') : 0;
    if (captain && PP.enabled && PSY.enabled) this.coordination = leaderCoordination(captain.leadership, 'composed');
    const n = allies.length + 1;
    this.ev({ t: 0, k: 'enc', ...(variant && { variant }), ...(mon.chief && { chief: 1 }), ...(mon.named?.great && { great: 1 }), mon: mon.id, level: mon.level, pack: flankTimers.length + 1, amb: ambushed, ...behind(), ...(scouting && { scout: true }) });
    // Keep the same maximum throughout a pack. Rewards and post-kill exertion use the species' base HP.
    const packBonus = this.shared && pack > 1 && n > 2 && !returning && !scouting
      ? Math.min(H.field.packHpBonusCap, (n - 2) * H.field.packHpPerHunterOverTwo) : 0;
    const sturdy = (m: MonsterDef) => packBonus ? Math.round(m.hp * (1 + packBonus)) : m.hp;
    let maxMonHp = sturdy(mon);
    let monHp = maxMonHp;
    /** the share of its HP the front enemy still had when it stepped up: what was cut from it before took no effort of its own (A67) */
    let whole = 1;
    /** which of the group stands in front, counted from the first */
    let facing = 0;
    let firstAlly = 0;
    const frac = () => monHp <= 0 ? 0 : Math.max(0.01, Math.round((monHp / maxMonHp) * 100) / 100);
    // Only connected direct hits can rupture fruit, including an ally's hit or the killing blow.
    let webDisabled = false;
    let pocketPicked = false;
    // ---- the manner of its moves, and its front (A86): nothing of this happens, and no roll is made, for a creature without either
    /** the front one's covered front has been met, so there is no need to be told of it again */
    let frontMet = false;
    /** how often a move that is done only so often was done in this fight */
    const done = new Map<string, number>();
    /** what is being settled was thrown: caught on a weapon, it flies back */
    let flying = false;
    /** the move being settled, when it is one that runs on past whoever is not there (A89) */
    let passing: string | null = null;
    /** the front one has been seen to see through a technique */
    let keenMet = false;
    /** the front one has played dead already, and lies there until then (0: it does not) */
    let shammed = false, lying = 0;
    /** a leader, one with a name and what an alarm has called neither run nor play dead: somebody came for them */
    const stays = () => !!mon.chief || !!mon.named || !!this.alarm;
    /** whether a move is open to it now: not one too often, and no flight before it is badly hurt */
    const ready = (ab: MonsterAbility) => !(ab.limit && (done.get(ab.id) ?? 0) >= ab.limit) && ab.manner !== 'feign'
      && (ab.manner !== 'flight' || (!stays() && monHp <= maxMonHp * H.manner.flightBelow));
    /** it lies in wait for hunter `i` to be bound by a technique */
    const stalks = (i: number) => cast?.ability?.manner === 'lurk' && !cast.sprung && cast.tgt === i;
    /** the character knows that, and what it waits for */
    const wary = () => stalks(0) && knowsMove(cast!.ability!.id);
    const comingAs = () => (cast && t < cast.landAt ? cast.ability?.manner : undefined);
    const aloft = () => comingAs() === 'aloft';
    /** out of reach, or behind its quills: whoever knows the move holds its blow until it is over */
    const shielded = () => aloft() || comingAs() === 'bristle';
    /** a blow of hunter `i` would meet its front or its quills now */
    const turnedTo = (i: number) => comingAs() === 'bristle' || (!!mon.front && !cast && t >= monStunUntil && top() === i);
    /** a burst fruit has called in more than there are hunters: they make off before the others are there (A48) */
    let swarmed = false;
    const knowsMove = (id: string) => atLeast(this.known(`monster:${mon.id}:ability:${id}`), 'inferred');
    const directHit = (power: number, pattern: AttackPattern, by = 0) => {
      let swarm = 0;
      const careful = variant === 'fruit' && response === 'precise';
      const shut = power > 0 && turnedTo(by);
      const damage = (careful && power > 0 ? Math.max(1, power * 0.85) : power) * (shut ? H.manner.covered : 1);
      monHp -= damage;
      if (shut && mon.front && !frontMet && !cast) {
        frontMet = true;
        this.addFragment(`monster:${mon.id}:ability:${mon.front.id}`);
      }
      if (damage > 0 && pattern === 'thrust' && mon.abilities.some(a => a.fieldEffect === 'web' && knowsMove(a.id))) {
        webDisabled = true;
      }
      if (variant === 'fruit' && !careful && damage > 0 && (pattern === 'sweep' || pattern === 'slam')) {
        variant = undefined;
        if (!flankTimers.length) this.r.packs++;
        swarm = 2;
        for (let j = 0; j < swarm; j++) flankTimers.push({ due: t + 1600 + 400 * j, from: t + 1600 + 400 * j, target: j % n, mon });
        this.r.largestPack = Math.max(this.r.largestPack, flankTimers.length + 1);
        // Told to strike regardless, or to look for groups, it stands its ground.
        swarmed = flankTimers.length + 1 > n && policy.fruitResponse !== 'normal' && policy.groupSearch !== 'packs' && this.noticesRing();
        this.log(`붉은 열매 파열 · 냄새를 맡은 네펜데스 두 마리가 합류${swarmed ? ' · 에워싸이기 전에 물러난다' : ''}`);
      }
      return { damage, swarm, shut: shut ? { shut: 1 as const } : {} };
    };
    const end = (res: 'won' | 'fled' | 'crystal' | 'dead' | 'reset' | 'avoided') => {
      if (res !== 'dead' && t > 0) {
        this.stress(this.strain(mon, t, pack, hunters, this.s.level) * (1 - this.lifeBonus('cooking')));
        allies.forEach((al, j) => {
          if (al.a.kind === 'npc' && !al.down) this.allyStress[j] = Math.min(PSY.max, this.allyStress[j]! + this.strain(mon, t, pack, hunters, al.a.level));
        });
      }
      settlePractice();
      for (const c of cues) tallyCue(this.r.interrupts, c.stage!);
      if(res!=='dead'&&res!=='reset'&&this.s.hp>0&&this.s.features?.length&&this.featureEvidence.size){
        const evolved=evolveFeatures(this.s.features,this.s.familiarity.featureHistory,this.featureEvidence,Math.min(1,challengeFor(mon)*growth));
        if(evolved.history)this.s.familiarity.featureHistory=evolved.history;
        this.s.features=evolved.features;
        if(evolved.gained)this.log('후천적 특성 획득: '+FEATURES[evolved.gained].name+(evolved.replaced?' (기존 후천적 성향 변화)':''));
      }
      if (res === 'dead') this.r.deathMs = this.elapsed + t;
      if (this.cur) this.cur.dur += t;
      this.saveAllies(allies);
      this.elapsed += t;
      this.lastFightMs = t;
      return res;
    };

    // ---- every hunter's style and position (A32)
    const role0 = this.s.party?.role ?? 'striker';
    const styles: StyleDef[] = [this.myStyle(policy), ...allies.map((al) => styleFor(al.a.weapon, al.a.style, al.a.role))];
    const positions: PositionDef[] = [this.myPosition(policy), ...allies.map((al) => positionFor(al.a.position, al.a.role))];
    /** per hunter: has attacked / used a technique this fight, steps in on a Switch, riposte ready, timed buffs */
    const hs = Array.from({ length: n }, () => ({
      acted: false, skilled: false, switchIn: false, riposte: false, evadeUntil: 0, evadePct: 0, counterUntil: 0, counterMult: 1,
    }));
    const alive = (i: number) => i === 0 || !allies[i - 1]!.down;
    const alone = (i: number) => {
      for (let j = 0; j < n; j++) if (j !== i && alive(j)) return false;
      return true;
    };
    const hpOf = (i: number) => (i === 0 ? this.hpFrac : allies[i - 1]!.hp / allies[i - 1]!.a.maxHp);
    // ---- ways of fighting (A67): nothing here happens, and no roll is made, for a hunter without any
    const waysOf = (i: number) => i ? allies[i - 1]!.a.ways : this.s.ways;
    const wayed = hs.map((_, i) => !!waysOf(i)?.length), anyWays = wayed.includes(true);
    const wr = hs.map(() => freshWays());
    /** blows still to come outside the usual order; `way`: null for what was thrown and comes back (A86); `wing`: at one who stands behind */
    let echoes: { at: number; i: number; power: number; way: MomentId | null; wing?: (typeof flankTimers)[number] }[] = [];
    /** proficiency of martial arts (A69), and when each may follow a technique with fist or foot again */
    const fistsOf = (i: number) => i ? allies[i - 1]!.a.martial : this.s.martialArts?.proficiency;
    const fistAt = hs.map(() => 0);
    const wayNote = (i: number, id: MomentId, dmg = 0) => { if (!i) noteWay(this.r.ways ??= {}, id, dmg); };
    const ivMult = (i: number) => (1 + (styles[i]!.base.interval ?? 0)) * (alone(i) ? 1 + (styles[i]!.alone?.interval ?? 0) : 1)
      * (wayed[i] ? wayInterval(waysOf(i), wr[i]!, monHp / maxMonHp) : 1);
    let interval0 = attackIntervalMs(this.s.weapon, a) * stance.interval;
    /** An ordinary blow of the character: with the weapon in hand, or with bare hands. */
    const ownSwing = (): { weapon: WeaponType | null; pattern: AttackPattern } => this.s.bare ? { weapon: null, pattern: 'strike' } : swing(this.s.weapon.type, 0);
    /** The weapon in hand has met a blow (its share of the exchange is settled): it may break (A58). */
    const afterClash = () => {
      if (!this.breakable || this.s.bare || this.s.weaponDurability! > 0) return;
      this.breakWeapon(t);
      emptyUntil = t + BALANCE.weapon.drawMs;
      styles[0] = this.myStyle(policy);
      interval0 = attackIntervalMs(this.s.weapon, a) * stance.interval;
      if (!this.s.bare) busyUntil = Math.max(busyUntil, emptyUntil);
    };
    const iv = () => interval0 * ivMult(0);
    // Each hunter's first move comes when its position opens (a hired companion may hold a little longer).
    let charNext = positions[0]!.openMs;
    for (let j = 0; j < allies.length; j++) allies[j]!.next = positions[j + 1]!.openMs + (allies[j]!.a.delayMs ?? 0);

    let busyUntil = 0;
    let stiffUntil = 0;
    /** its weapon has just broken: until then there is nothing in its hand to follow up with */
    let emptyUntil = 0;
    /** the character holds (timeline wait step) until then: ready stance, better evasion */
    let waitUntil = 0;
    let castEnd: number | null = null;
    // ---- R1.6b Phase D adapter: the shared primitives on this bout timeline (hunts started under combat-1.4)
    const shared = this.shared, hunt2 = this.hunt2;
    let prof = poiseProfile(mon.id, false);
    let poise = freshPoise();
    let monStunUntil = 0;
    /** hunters whose technique waits in the bind for the coming blow (held ms), and those who met it together */
    const bind = new Map<number, number>();
    const groupMet = new Set<number>();
    /** how many hunters can engage this monster at once: its body, a sword's reach and swing room (abstract space) */
    const roomAround = () => shared ? ringPlaces(bodyRadius({ monsterId: mon.id, side: 'enemy' }), 1.6, BALANCE.combat.occupancy.swing.oneHandedSword ?? 1.1) : Infinity;
    let room = roomAround();
    let attacks = 0;
    let ssTurn = 0;
    let lastStartedSkill: string | undefined;
    let chainIdx = 0;
    let monSwings = 0;
    let scoutRetryAt = 0;
    // the Sword Skill in its startup (lands at landAt) and the technique the character is locked in
    let pending: { ss: SwordSkillDef; landAt: number; shot: Aim; roll: number; pattern: AttackPattern; mult: number; crush: boolean; sw: boolean; cue?: Cast } | null = null;
    let lockId: string | null = null;
    let lockHit = false;
    const recordExposure = (damage: number) => {
      if (!lockId) return;
      const stat = this.stat(lockId);
      stat.dmgTaken += damage;
      if (!lockHit) stat.countered++;
      lockHit = true;
    };
    const relayUntil = Array<number>(n).fill(-1);
    /** set by a Switch: the character's next action is a Sword Skill */
    let forceSkill = false;
    // Use an independent deterministic draw so a new pattern never redraws the hit/evade roll.
    const swing = (weapon: WeaponType, i: number) =>
      basicAttack(weapon, new Rng(deriveSeed(this.rng.state, t, i, 0xb451c)).next());
    // ---- the monster's lowered defence and bleeding (technique side effects)
    let armor = { until: 0, pct: 0 };
    let bleeds: { until: number; rate: number; by: number; skill: string }[] = [];
    const bleedAcc = Array<number>(n).fill(0);
    let bleedShownAt = 0;
    const monDef = (pierce = 0) => mon.def * (1 - (t < armor.until ? armor.pct : 0)) * (1 - pierce);
    /** total damage of `hits` equal hits; each hit is reduced by the monster's defence separately */
    let foeRecovery = 0;
    /** the visible start of the monster's Sword Skill post-motion, and what the character would recall about it */
    let foeRecoveryCue: { from: number; fact: string } | null = null;
    // The impact tick is a clash, not a window to punish preparation.
    const exposedFoe = () => cast && (shared ? t < cast.landAt : t <= cast.landAt) && cast.ability?.kind !== 'packHowl' && !shielded()
      ? cast.ability?.swordSkill ? H.punish.swordWindup : H.punish.windup
      : t < foeRecovery ? H.counterHitMult : 1;
    const punish = () => cast && exposedFoe() > 1 ? { punish: exposedFoe() } : {};
    // A studied guard reveals openings only against the identified species in field combat.
    const readDefense = () => 1 + BALANCE.knowledge.defenseRead[this.known(`monster:${mon.id}:defense`) ?? 'unknown'];
    let opening = readDefense();
    // Evaluated only after contact. A handover to someone who has not started a
    // technique yet still changes hate, but earns no prepared relay bonus.
    const opportunity = (i: number, switched: boolean, clash: boolean) => {
      const linked = switched && t <= relayUntil[i]! && !clash;
      const window = shared && !clash && !!cast && exposedFoe() > 1;
      if (!i && window) this.r.windowHits++;
      const base = window ? (cast?.ability?.swordSkill ? H.punish.interrupt : H.punish.technique) : exposedFoe();
      const power = shared && linked ? Math.min(H.punish.combinedCap, base * H.switch.relayPower) : base;
      return { power, event: { ...(window ? { punish: base } : punish()), ...(shared && linked && { relay: power }) }, linked };
    };
    const strike = (power: number, hits: number, pattern: AttackPattern, roll: number, mult = 1, pierce = 0, exposure = exposedFoe()) =>
      hits * Math.max(1, (baseDamage(this.s.weapon, a, this.s.weaponSkill?.proficiency) * might * roll * power * stance.damage * this.affinity(mon, pattern)
        * mult * opening * exposure * (scouting ? H.scouting.damageFactor : 1)) / hits - monDef(pierce));
    // Hitting with a pattern shows how the monster takes it: one observation per pattern per fight.
    const tried = new Set<string>();
    const learnAffinity = (pattern: AttackPattern) => {
      const id = `monster:${mon.id}:affinity:${pattern}`;
      if (!tried.has(id)) {
        tried.add(id);
        this.addFragment(id);
      }
    };
    const affFlag = (pattern: AttackPattern): { aff?: 1 | -1 } => {
      const band = this.knownBand(mon, pattern);
      return band === 'weak' ? { aff: 1 } : band === 'resist' ? { aff: -1 } : {};
    };

    // ---- hate (only meaningful with companions; solo, the character is always the target)
    const roleOf = (i: number): RoleId => (i === 0 ? role0 : allies[i - 1]!.a.role);
    const hate = party
      ? Array.from({ length: n }, (_, i) => (positions[i]!.startHate ?? 0) + (roleOf(i) === 'tank' ? H.hate.swordSkill : 0))
      : [1];
    const addHate = (i: number, v: number) => {
      if (party) hate[i] = hate[i]! + v * H.hate.roleMult[roleOf(i)] * (styles[i]!.base.hate ?? 1) * (positions[i]!.hate ?? 1);
    };
    let anchor = -1, focusUntil = 0;
    const relievedUntil = Array<number>(n).fill(0);
    const top = () => {
      if (t < focusUntil && alive(anchor)) return anchor;
      let best = 0;
      for (let i = 1; i < hate.length; i++) if (alive(i) && hate[i]! > hate[best]!) best = i;
      return best;
    };
    let hateShownAt = -1;

    // ---- the monster's current attack: wind-up until landAt, aimed at tgt (`cover`: a partner stepped in front)
    type Cast = { ability: MonsterAbility | null; timing: MoveTiming; startedAt: number; landAt: number; tgt: number; cover?: number;
      /** what it lay in wait for has come (A89) */ sprung?: true;
      /** of several blows, which one this is, whom it has hold of, and whose guard is up already (A86) */ nth?: number; held?: number; braced?: number; responseChecked?: boolean; featureHeld?: boolean; planHeld?: boolean; stage?: CueStage; errMs?: number };
    let cast = null as Cast | null;
    let failedFlights = 0;
    let recoveryUntil = 0;
    // Freeze the attacker's roll. The target's commitment is evaluated at impact.
    const aim = (base: number, pattern: AttackPattern, agility: number | undefined, roll: number, read: number): Aim =>
      ({ base, evade: defense ? sidestep(defense, pattern, agility) : mon.evasion, roll, read });
    const resolveAim = (shot: Aim, punishable = false) => {
      if (aloft()) return false;
      // what lies there as if dead gets out of nobody's way (A89)
      if (lying) return true;
      const locked = defense && (cast || t < recoveryUntil || t < monStunUntil);
      const chance = clamp(shot.base - (locked ? 0 : shot.evade), 0.3, 0.98);
      const accuracy = punishable ? Math.min(0.98, chance + H.punish.accuracy) : chance;
      const hit = shot.roll < accuracy - shot.read;
      if (!hit && shot.roll < chance) this.r.readMisses++;
      return hit;
    };
    // Phase 14: perception rolls come from their own stream, derived without consuming the combat stream.
    const perc = new Rng(deriveSeed(this.rng.state, 0x14bea7));
    const cues: Cast[] = [];
    /** the reactive assessment behind the action being chosen now (to recognise an attempt) */
    let lastAssessed = null as { cue: Cast; skill: SwordSkillDef } | null;
    const targeted = (i: number) => (cast?.tgt ?? top()) === i || flankTimers.some(f => f.target === i);
    const handOver = (from: number, to: number) => {
      if (!targeted(from)) return;
      const front = (cast?.tgt ?? top()) === from;
      if (front) {
        anchor = to;
        focusUntil = t + H.regen.focusMs;
        if (cast) { cast.tgt = to; cast.cover = to; }
        hate[to] = Math.max(...hate) + 1;
      }
      for (const wing of flankTimers) if (wing.target === from) wing.target = to;
      relievedUntil[from] = t + H.regen.reliefMs;
      relievedUntil[to] = 0;
    };
    const moveKey = (ab: MonsterAbility | null) => ab?.id ?? 'basic';
    const tryBreak = (by: number, crush = false) => {
      if (!cast || t > cast.landAt) return false;
      this.addFragment(`monster:${mon.id}:break:${moveKey(cast.ability)}`);
      if (!cast.timing.breakable && !crush) return false;
      this.r.breaks += 1;
      this.ev({ t, k: 'break', ab: cast.ability?.id ?? null, ...(by ? { by } : {}) });
      this.log(`${mon.nameKo}의 ${withParticle(cast.ability?.nameKo ?? '공격', '을', '를')} 소드 스킬로 끊음`);
      recoveryUntil = monNext = monSeen = t + cast.timing.recoverMs;
      // what had grown with every time it was done begins anew (A89)
      if (cast.ability?.manner === 'grow') done.delete(cast.ability.id);
      cast = null;
      addHate(by, H.hate.breakBonus);
      return true;
    };
    /** pushes the monster's next blow back (mid-wind-up: the blow itself) */
    const staggerMon = (ms: number) => {
      if (cast && t < cast.landAt) cast.landAt += ms;
      else {
        monNext = Math.max(monNext, t) + ms;
        monSeen = Math.max(monSeen, t) + ms;
      }
    };
    /** whether the character expects this wind-up to break (known breakable; aggressive also tries the untested) */
    const expectsBreak = () => {
      if (!cast) return false;
      const c = this.known(`monster:${mon.id}:break:${moveKey(cast.ability)}`);
      if (atLeast(c, 'inferred')) return cast.timing.breakable;
      return styleId === 'aggressive';
    };
    const weaponOf = (i: number) => (i ? allies[i - 1]!.a.weapon : this.s.bare ? 'bareHands' : this.s.weapon.type);
    /**
     * Phase D: a connected blow carries impact (weapon × technique × body × what the monster is doing) into its poise.
     * Only a broken poise staggers it, or breaks a breakable wind-up (a crushing technique breaks any). Damage plays no part.
     */
    const impactHit = (i: number, skillId: string | null, crush: boolean, linked = false): 'broke' | 'stagger' | null => {
      const sk = skillId ? SWORD_SKILLS.find((x) => x.id === skillId) ?? null : null;
      const winding = !!cast && t <= cast.landAt;
      if (winding && sk) this.addFragment(`monster:${mon.id}:break:${moveKey(cast!.ability)}`);
      const breakable = winding && (cast!.timing.breakable || crush);
      const value = weaponImpactOf(weaponOf(i)) * skillImpactOf(sk) * bodyImpactFactor(i ? undefined : a) * wayImpact(waysOf(i))
        * phaseFactor(winding ? { phase: 'prep', breakable } : { phase: 'idle' });
      // hunt-2: the prepared second technique of a Switch finds the enemy still off balance from the first, so it rocks it again.
      const chained = hunt2 && linked && t <= relayUntil[i]!;
      if (chained) poise.refractoryUntil = Math.min(poise.refractoryUntil, t);
      if (!applyImpact(poise, prof, t, value, chained || t >= monStunUntil).breaks) return null;
      this.r.poiseBreaks = (this.r.poiseBreaks ?? 0) + 1;
      if (hasWay(waysOf(i), 'heavy')) wayNote(i, 'heavy');
      // hunt-2: a style that strengthens staggers makes those of its staggering techniques last longer
      const stagger = prof.staggerMs * (hunt2 && sk?.effect.kind === 'stagger' ? 1 + (styles[i]!.boost?.stagger ?? 0) : 1);
      monStunUntil = t + stagger;
      if (breakable && tryBreak(i, true)) return 'broke';
      staggerMon(stagger);
      return 'stagger';
    };

    /** who stands behind the front enemy and can be reached */
    const wingsNow = () => flankTimers.filter((f) => !(f.from && t < f.from));
    /** what the ways of hunter `i` make of the blow it lands now */
    const blowOf = (i: number, skill: boolean): WayBlow => wayed[i]
      ? wayBlow(waysOf(i), wr[i]!, { skill, foe: monHp / maxMonHp, open: exposedFoe() > 1 || t < recoveryUntil || t < monStunUntil, beside: wingsNow().length > 0, target: String(facing) }) : NO_WAY;
    const surely = (i: number) => wr[i]!.sure && hasWay(waysOf(i), 'slip') && !aloft();
    const wayTag = (w: WayBlow) => w.by ? { way: w.by } : {};
    const woundWing = (wing: (typeof flankTimers)[number], i: number, dmg: number, way: MomentId) => {
      const d = Math.min(dmg, sturdy(wing.mon) * (1 - WAYS_AT.sweep.leaves) - (wing.hurt ?? 0));
      if (d < 1) return;
      wing.hurt = (wing.hurt ?? 0) + d;
      if (i) this.r.allyDmg += d; else this.stat('').dmg += d;
      addHate(i, d * H.hate.perDamage);
      wayNote(i, way, d);
      this.ev({ t, k: 'wing', side: flankTimers.indexOf(wing) + 1, dmg: Math.round(d), way, ...(i && { i }) });
    };
    /** a blow of hunter `i` has found its mark and done `dmg`: what its ways, and those of the others, make follow from it */
    const landed = (i: number, skill: boolean, dmg: number, w: WayBlow) => {
      const fists = skill ? fistsOf(i) : undefined;
      if (fists !== undefined && t >= fistAt[i]!) {
        fistAt[i] = t + FIST_EVERY_MS;
        echoes.push({ at: t + 3 * H.tickMs, i, power: followingBlow(fists), way: 'martialArts' });
      }
      if (!anyWays) return;
      if (wayed[i]) {
        if (w.by) wayNote(i, w.by, dmg * w.extra);
        if (w.by === 'lead' && monHp > 0) staggerMon(WAYS_AT.lead.staggerMs);
        wayStruck(wr[i]!, String(facing));
        if (hasWay(waysOf(i), 'sweep')) {
          for (const beside of wingsNow().slice(0, WAYS_AT.sweep.wings)) woundWing(beside, i, dmg * WAYS_AT.sweep.share, 'sweep');
        }
        if (!skill && hasWay(waysOf(i), 'again')) echoes.push({ at: t + 3 * H.tickMs, i, power: WAYS_AT.again.power, way: 'again' });
      }
      if (skill) for (let j = 0; j < n; j++) {
        if (alive(j) && (j === i || freeNow(j)) && wayLinks(waysOf(j), wr[j]!, t)) echoes.push({ at: t + 3 * H.tickMs, i: j, power: WAYS_AT.link.power, way: 'link' });
      }
    };
    /** hunter `i` came out of a blow: it met it with its weapon, or was not there */
    const cameThrough = (i: number, res: 'guard' | 'parry' | 'evade' | 'dodge', wing?: (typeof flankTimers)[number]) => {
      const met = res === 'guard' || res === 'parry';
      if (!wing && met && flying) echoes.push({ at: t + 2 * H.tickMs, i, power: H.manner.returned, way: null });
      // It has closed on nothing: there is nobody for the rest of it. And a guard that is up stays up for the rest of a flurry.
      if (!wing && !met && cast?.ability?.manner === 'grip') cast = null;
      if (!wing && met && cast?.ability?.manner === 'flurry') cast.braced = i;
      // It has run on past, and until it has turned round its side is open (A89).
      if (!wing && !met && passing) {
        foeRecovery = recoveryUntil;
        foeRecoveryCue = { from: t, fact: `monster:${mon.id}:ability:${passing}` };
      }
      if (!wayed[i]) return;
      if (met) {
        if (hasWay(waysOf(i), 'riposte')) echoes.push({ at: t + 2 * H.tickMs, i, power: WAYS_AT.riposte.power, way: 'riposte', ...(wing && { wing }) });
      } else wr[i]!.sure = true;
    };
    const strikeEchoes = () => {
      const due = echoes.filter((e) => t >= e.at);
      echoes = echoes.filter((e) => t < e.at);
      for (const e of due) {
        if (!alive(e.i) || monHp <= 0 || aloft()) continue;
        const pattern = !e.way ? 'strike' : e.i ? swing(allies[e.i - 1]!.a.weapon, e.i).pattern : ownSwing().pattern;
        const power = Math.max(1, e.i ? this.allyStrike(allies[e.i - 1]!, mon, e.power, 1, pattern, 1, monDef())
          : weaponImpact(this.s, false) * strike(e.power, 1, pattern, 1));
        if (e.way && e.wing && flankTimers.includes(e.wing)) { woundWing(e.wing, e.i, power, e.way); continue; }
        const { damage: dmg, swarm, shut } = directHit(power, pattern, e.i);
        // a second cut is too light to rock anybody
        if (shared && e.way !== 'again') impactHit(e.i, null, false);
        if (e.i) this.r.allyDmg += dmg; else this.stat('').dmg += dmg;
        addHate(e.i, dmg * H.hate.perDamage);
        if (e.way) wayNote(e.i, e.way, dmg);
        else this.log(`${e.i ? `${subject(allies[e.i - 1]!.a.nameKo)} ` : ''}날아온 것을 쳐서 ${mon.nameKo}에게 돌려보냄`);
        const from = { ...(e.way ? { way: e.way } : { back: 1 as const }), ...shut };
        if (!e.i && e.way === 'martialArts') this.grow('martialArts', H.profPerSwordSkill, challengeFor(mon) * fieldGrowthScale(this.area.floor, this.s.level), `fist:${mon.id}`, mon);
        this.ev(e.i ? { t, k: 'ally', ...from, ...(swarm && { swarm }), i: e.i, pattern, ss: null, dmg: Math.round(dmg), m: frac() }
          : { t, k: 'hit', ...from, ...(swarm && { swarm }), pattern, dmg: Math.round(dmg), ss: null, m: frac(), ...affFlag(pattern) });
      }
    };

    /** damage multiplier of an attack hunter `i` starts now (style, position, opener, Switch, riposte) */
    const dmgMult = (i: number, effect: SwordSkillEffect | null) => {
      const sd = styles[i]!;
      const pd = positions[i]!;
      const h = hs[i]!;
      let m = 1 + (sd.base.dmg ?? 0);
      if (party && !targeted(i)) m += (sd.notTargeted?.dmg ?? 0) + (pd.notTargeted?.dmg ?? 0);
      if (!h.acted) m += (sd.opener ?? 0) + (effect?.kind === 'opener' ? effect.pct : 0);
      if (effect && !h.skilled) m += pd.firstSkill ?? 0;
      if (effect && h.switchIn) m += (sd.switchIn?.dmg ?? 0) + (pd.switchInDmg ?? 0);
      if (effect && h.riposte) m += sd.riposte ?? 0;
      return m;
    };
    const hitBonus = (i: number) => (styles[i]!.base.hit ?? 0) + (party && !targeted(i) ? positions[i]!.notTargeted?.hit ?? 0 : 0);
    /** startup of a technique begun now (a Switch entry can be quicker) */
    const startupOf = (i: number, ms: number) => ms * (hs[i]!.switchIn ? 1 + (styles[i]!.switchIn?.startup ?? 0) : 1);
    /** marks an attack begun: consumes the one-shot bonuses */
    const began = (i: number, skill: boolean) => {
      const h = hs[i]!;
      h.acted = true;
      if (skill) {
        h.skilled = true;
        h.switchIn = false;
        h.riposte = false;
      }
    };
    /** a technique's side effect when it connects */
    const sideEffect = (i: number, effect: SwordSkillEffect, dmg: number, skillId: string, stanceEnd: number) => {
      const boost = styles[i]!.boost;
      switch (effect.kind) {
        // Phase D: a technique rocks the monster through its impact (impactHit), not by a fixed stagger
        case 'stagger': if (!shared) staggerMon(effect.ms * (1 + (boost?.stagger ?? 0))); break;
        case 'armorBreak': armor = { until: t + effect.ms, pct: Math.min(0.9, effect.pct * (1 + (boost?.armorBreak ?? 0))) }; break;
        case 'bleed': bleeds.push({ until: t + effect.ms, rate: (dmg * effect.pct * (1 + (boost?.bleed ?? 0))) / effect.ms, by: i, skill: skillId }); break;
        case 'evade': hs[i]!.evadeUntil = t + effect.ms; hs[i]!.evadePct = effect.pct; break;
        case 'taunt': addHate(i, effect.hate); break;
        case 'vanish': if (party) hate[i] = hate[i]! * (1 - effect.pct); break;
        case 'guardStance': hs[i]!.counterUntil = stanceEnd; hs[i]!.counterMult = 1 - effect.pct; break;
        default: break;
      }
    };

    // ---- monster learning: the same hunter repeating the same technique is read
    let learnKey: string | null = null;
    let learnStack = 0;
    let learnAt = 0;
    const readSkill = (who: number, id: string) => {
      const key = `${who}:${id}`;
      const faded = Math.floor((t - learnAt) / H.learn.fadeMs);
      learnAt = t;
      if (key === learnKey) learnStack = Math.min(H.learn.maxStacks, Math.max(0, learnStack - faded) + 1);
      else {
        learnKey = key;
        learnStack = 0;
      }
      if (learnStack > 0) this.ev({ t, k: 'read', who, ss: id, n: learnStack });
      return learnStack;
    };
    /** the technique the character has used most of those it can use now: a keen eye has long known it (A89) */
    const wonted = () => {
      const uses = (id: string) => this.s.familiarity.swordSkills?.[id]?.seen ?? 0;
      const most = unlockedNow().reduce<SwordSkillDef | null>((best, s) => (uses(s.id) > (best ? uses(best.id) : 0) ? s : best), null);
      return most?.id ?? null;
    };
    /** what a technique begun now loses because the monster has met it before */
    const seenThrough = (who: number, id: string) => {
      if (who || !mon.keen || id !== wonted()) return readSkill(who, id) * H.learn.perStack;
      if (!keenMet) {
        keenMet = true;
        this.addFragment(`monster:${mon.id}:ability:${mon.keen.id}`);
      }
      this.ev({ t, k: 'read', who, ss: id, n: H.learn.maxStacks });
      return H.manner.keen;
    };

    // ---- Switch: overlap preparations, or hand over to the next eligible partner.
    const switchMode = (i: number): SwitchMode => policy.switch === 'off' ? 'off'
      : i === 0 ? policy.switch ?? 'mutual' : allies[i - 1]!.a.switch;
    const rotation = Array.from({ length: n }, (_, i) => i).sort((x, y) => positions[x]!.order - positions[y]!.order || x - y);
    const unlockedNow = () => (this.s.weaponSkill ? unlockedSwordSkills(this.s.weaponSkill.id, this.s.weaponSkill.proficiency) : []);
    // Return ambushes grant no scouting bonus, but still respect a no-engagement order.
    const allowSkills = policy.engage !== 'scout';
    /** How the policy in force for the front species works out: timetable, cues to read, room to improvise. */
    const orders = () => {
      // Phase 11: autonomous ignores a saved timetable; hybrid follows it with authorized deviations.
      const doctrine = effectiveDoctrine(policy);
      const chainMode = allowSkills && !!policy.chain?.length && doctrine !== 'autonomous';
      const automaticFeatures = allowSkills && !chainMode && !policy.swordSkillId && !policy.swordSkillWeights && !!this.s.features?.length;
      // Disciplined relay timing is an explicit timetable, not an autonomous decision.
      const contextualFeatures = automaticFeatures && !(party && policy.tempo==='disciplined');
      return {
        chainMode, contextualFeatures,
        readRules: !returning && Object.values(tables).some(p => p?.when?.startsWith('cue:'))
          ? moveConditions(mon, key => this.known(key)).flatMap(condition => {
            const slot = TABLE_SLOTS.find(id => tables[id]?.when === condition.key);
            return slot ? [{ condition, slot, plan: tables[slot]! }] : [];
          }) : [],
        basePlan: { policy, selectedTable, chainMode },
        deviations: new Set(chainMode && doctrine === 'hybrid' ? policy.deviations ?? [] : []),
        reactiveEnabled: policy.interrupt ?? (contextualFeatures && wantsReactiveCounter(this.s.features,undefined)),
      };
    };
    let { chainMode, contextualFeatures, readRules, basePlan, deviations, reactiveEnabled } = orders();
    const readRng = new Rng(deriveSeed(this.rng.state, 0x637565));
    // ---- hunt-2: the enemy's wind-up is an opening too. A blow that reaches it there strikes harder and surer, and may break it off.
    const O = H.opening, onTick = (ms: number) => Math.ceil(ms / H.tickMs) * H.tickMs;
    // Knowing how often it strikes is not knowing when: one guess for each blow, closer for whoever watches well.
    const guessRng = new Rng(deriveSeed(this.rng.state, 0x67756573));
    const guessSpread = Math.max(O.guessMinMs, O.guessMs - O.guessPerPoint * (d8(a.observation) + d8(a.combination)) / 2);
    let guessFor = -1, guessErr = 0;
    /** the wind-up of the next blow, as the character sees it or, knowing the rhythm, expects it; null: nothing to go by */
    const nextWindup = (): { from: number; to: number } | null => {
      // An enemy Sword Skill is for whoever has chosen to counter those (`interrupt`).
      if (cast) return cast.landAt > t && cast.stage !== 'unnoticed' && !cast.ability?.swordSkill && !wary() ? { from: t, to: cast.landAt } : null;
      if (!this.known(`monster:${mon.id}:interval`)) return null;
      if (guessFor !== monSeen) { guessFor = monSeen; guessErr = (guessRng.next() * 2 - 1) * guessSpread; }
      const from = Math.max(t, monSeen + guessErr);
      return { from: from + O.leadMs, to: from + mon.timing.windupMs };
    };
    const intoWindup = (startupMs: number) => {
      const w = nextWindup(), at = onTick(t + startupMs);
      return !!w && at >= w.from && at + O.marginMs <= w.to;
    };
    /**
     * Only a blow that rocks the enemy stops its attack; after a lighter one the attack finds the character in post-motion. Judged by
     * the weight of the technique, the blows the enemy has just taken, and what is known of this wind-up (unknown: it should give).
     */
    const rocks = (skill: SwordSkillDef, at: number) => {
      const known = atLeast(this.known(`monster:${mon.id}:break:${moveKey(cast?.ability ?? null)}`), 'inferred');
      const weight = weaponImpactOf(this.s.weapon.type) * skillImpactOf(skill) * bodyImpactFactor(a)
        * phaseFactor({ phase: 'prep', breakable: !known || (cast?.timing ?? mon.timing).breakable });
      return at >= poise.refractoryUntil && Math.max(0, poise.gauge - prof.regenPerSec * (at - poise.at) / 1000) + weight >= prof.max;
    };
    const waitsForOpening = () => contextualFeatures && holdsForOpening(this.s.features);
    // In trouble or shaken, only an opening that lasts through the post-motion will do: a miss here is answered at once.
    const calm = () => this.hpFrac * 100 > policy.disengageAt && this.condition() !== 'shaken';
    this.strikesFirst = hunt2 ? (skill, startupMs) => calm() && (policy.swordSkills === 'opportunistic' || waitsForOpening()) && intoWindup(startupMs) && rocks(skill, t + startupMs) : null;
    /** how long to hold an already-free action so that the technique meets the coming wind-up; 0 = act now */
    const holdForWindup = (skill: SwordSkillDef) => {
      const w = cast ? null : nextWindup(), { startupMs } = swordSkillEffect(this.s.familiarity, skill);
      if (!w || !rocks(skill, w.from)) return 0;
      const start = onTick(w.from) - onTick(startupMs);
      return start > t && start - t <= O.holdMaxMs && start - t < iv() && start + onTick(startupMs) + O.marginMs <= w.to ? start - t : 0;
    };
    let resume: { index: number; used: boolean; lag: number } | undefined;
    // A separate deterministic stream keeps the execution roll independent of hit and loot rolls.
    const precisionRoll = new Rng(deriveSeed(this.rng.state, 0x74494d));
    let scheduledLag = 0;
    const rollLag = (id: string) => {
      if (id === CHAIN_WAIT) return 0;
      const skill = id === CHAIN_BASIC || this.usageNow(policy) === 'none' ? undefined : unlockedNow().find(s => s.id === id);
      return executionDelay(a, skill && swordSkillEffect(this.s.familiarity, skill).rating, precisionRoll.next());
    };
    const stepLag = () => {
      if (!timetable) return 0;
      if (resume && chainIdx === timetable.chain.length) {
        // A response is one pass. The displaced action was already due, so do not repeat its idle gap.
        ({ policy, selectedTable, chainMode } = basePlan);
        timetable = selectedTable?.plan;
        chainIdx = resume.index;
        tableUsed = resume.used;
        scheduledLag = resume.lag;
        resume = undefined;
        return 0;
      }
      const index = chainIdx % timetable.chain.length;
      const gap = index ? timetable.gapsMs?.[index - 1] ?? 0 : 0;
      const id = timetable.chain[index]!;
      if (id === CHAIN_WAIT) return gap;
      scheduledLag = rollLag(id);
      return scheduledLag + gap;
    };
    if (timetable) charNext = Math.max(H.tickMs, charNext) + timetable.offsetMs + stepLag();
    /** delays of the current timetable step, and whether the plan was left since the last step ran */
    let stepDelays = 0;
    let deviated = false;
    const featureFor = (i:number) => i===0 ? this.s.features : allies[i-1]!.a.features;
    // Phase 13: a member asked to protect decides for itself; a refusal is not asked again for a moment.
    const declinedUntil = Array<number>(n).fill(0);
    const willing = (to: number, victim: number, uncertain: boolean): boolean => {
      const mind = to === 0 ? undefined : allies[to - 1]!.a.mind;
      if (!PP.enabled || !PSY.enabled || (to !== 0 && !mind)) return true;
      if (t < declinedUntil[to]!) return false;
      const standing = Array.from({ length: n }, (_, i) => i).filter(alive).length;
      const d = decideIntervention({
        features: to === 0 ? this.s.features : mind!.features, condition: this.conditionOf(to),
        hp: to === 0 ? this.s.hp : allies[to - 1]!.hp, hpFrac: hpOf(to), victimHpFrac: hpOf(victim),
        largestBlowSeen: this.psy.largestSeen, uncertain, isolatedIfLost: standing <= 2,
        victimIsLeader: victim === 0 && this.leads,
        coordination: this.condition() === 'composed' ? this.coordination : 0,
      });
      if (d.protect) {
        this.r.partyPsyche.protections++;
        return true;
      }
      declinedUntil[to] = t + PP.reconsiderMs;
      const why = d.reasons.includes('panicked') ? 'panicked' : d.reasons.includes('excessiveRisk') ? 'excessiveRisk' : 'unwilling';
      this.r.partyPsyche.declined[why]++;
      this.decide({ actor: to, action: 'decline', source: 'party', target: victim, reasons: [why === 'panicked' ? 'panic' : why] });
      return false;
    };
    const command = captain?.order ?? effectivePartyOrder(policy.partyOrder,this.s.familiarity.abilityPractice,this.leads && party && !returning && !scouting);
    const nextIsTechnique = (i: number) => {
      if (i === 0) {
        const unlocked = unlockedNow();
        if (!allowSkills || this.usageNow(policy) === 'none' || unlocked.length === 0) return false;
        return !chainMode || unlocked.some((s) => s.id === policy.chain![chainIdx % policy.chain!.length]);
      }
      const al = allies[i - 1]!;
      return al.a.skills.some((s) => s.id === al.a.chain[al.step % al.a.chain.length]);
    };
    const freeNow = (i: number) => (i === 0
      ? !pending && t >= stiffUntil && t >= busyUntil && castEnd === null
      : !allies[i - 1]!.pending && t >= allies[i - 1]!.stiff);
    const dueAt = (i: number) => (i === 0 ? Math.max(charNext, busyUntil, stiffUntil) : Math.max(allies[i - 1]!.next, allies[i - 1]!.stiff));
    /** shortens hunter i's post-motion by `ms` (a clean hand-over) */
    const shortenStiff = (i: number, ms: number) => {
      if (ms <= 0) return;
      if (i === 0) {
        const cut = Math.min(ms, Math.max(0, stiffUntil - t));
        stiffUntil -= cut;
        charNext -= cut;
      } else {
        const al = allies[i - 1]!;
        const cut = Math.min(ms, Math.max(0, al.stiff - t));
        al.stiff -= cut;
        al.next -= cut;
      }
    };
    let reservedUntil = 0;
    let reservedPair: ReturnType<typeof planRelay> = null;
    type Reading = { condition: MoveCondition; slot: TableSlot; plan: SpeciesTimetable;
      source: Cast; ready: number; expires: number; lag: number };
    let reading: Reading | undefined;
    const countRead = (outcome: 'missed' | 'wrong' | 'late' | 'used') => {
      const counts = this.r.tableReads ??= {};
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    };
    const assessTable = (source: Cast, recovery: boolean) => {
      if (!readRules.length || resume) return;
      const key = moveKey(source.ability);
      const phase = recovery ? 'recover' : source.tgt ? 'ally' : 'self';
      const rule = readRules.find(r => r.condition.move === key && r.condition.phase === phase)
        ?? (!recovery ? readRules.find(r => r.condition.move === key && r.condition.phase === 'prepare') : undefined);
      if (!rule) return;
      const { condition, plan } = rule;
      const practice = this.s.familiarity.abilityPractice;
      // Existing interrupt perception and a timetable must agree on the same telegraph.
      const seen = !recovery && source.stage !== undefined
        ? { noticed: source.stage !== 'unnoticed', errorMs: source.errMs ?? 0 }
        : perceiveCue(readRng, a, condition.confidence, practice, this.condition() === 'shaken');
      if (!seen.noticed) return countRead('missed');
      if (readRng.next() >= readingChance(condition, a, mon)) return countRead('wrong');
      const latency = responseLatency(a.reaction, this.judgmentNow(), condition.confidence, practice);
      const lag = rollLag(plan.chain[0]!);
      const ready = t + Math.ceil(latency.totalMs / H.tickMs) * H.tickMs + plan.offsetMs + lag;
      const until = recovery ? t + source.timing.recoverMs : source.landAt;
      const expires = Math.min(until, until + seen.errorMs);
      if (ready >= expires) return countRead('late');
      reading = { ...rule, source, ready, expires, lag };
    };
    const tryTable = () => {
      if (!reading) return;
      const { source, condition, ready, expires, slot, plan, lag } = reading;
      const valid = condition.phase === 'recover' ? !cast : cast === source
        && (condition.phase === 'prepare' || (condition.phase === 'self') === (source.tgt === 0));
      if (!valid || t >= expires) {
        reading = undefined;
        return countRead('late');
      }
      if (t < ready || t <= reservedUntil || t < charNext || !freeNow(0) || monHp <= 0 || (shared && crowded(0))) return;
      resume = { index: chainIdx, used: tableUsed, lag: scheduledLag };
      policy = { ...basePlan.policy, doctrine: 'timetable', chain: plan.chain };
      selectedTable = { slot, plan };
      timetable = plan;
      scheduledLag = lag;
      chainMode = true;
      chainIdx = 0;
      tableUsed = false;
      reading = undefined;
      countRead('used');
    };
    const nextStartup = (i: number) => {
      if (i) {
        const al = allies[i - 1]!;
        return al.a.skills.find(s => s.id === al.a.chain[al.step % al.a.chain.length])?.startupMs;
      }
      const unlocked = unlockedNow();
      const skill = chainMode ? unlocked.find(s => s.id === policy.chain![chainIdx % policy.chain!.length])
        : this.chooseSwordSkill(swordSkillRotation(policy, unlocked), ssTurn, mon);
      return skill && swordSkillEffect(this.s.familiarity, skill).startupMs;
    };
    const coordinate = () => {
      if (!party || policy.tempo !== 'disciplined' || t <= reservedUntil || returning || castEnd !== null) return;
      // Never spend the opening for a counter on waiting, or override a safety / finisher rule.
      if (reactiveEnabled && cast?.ability?.swordSkill === true) return;
      const pair = planRelay(t, rotation, i => {
        if (!alive(i) || !nextIsTechnique(i) || (i ? allies[i - 1]!.pending : pending)) return null;
        if (!i && !chainMode && (this.usageNow(policy) === 'finisher' || this.hpFrac * 100 <= policy.disengageAt)) return null;
        const startup = nextStartup(i);
        return startup ? { due: dueAt(i), startup, mode: switchMode(i), window: positions[i]!.windowMs ?? 0 } : null;
      });
      if (!pair) return;
      const idle = Math.max(pair.first - onTick(Math.max(t, dueAt(pair.from))), pair.second - onTick(Math.max(t, dueAt(pair.to))));
      if (hunt2 && idle > H.switch.relayIdleMs) return;
      // Do not expose both hunters to a blow that will arrive before the first impact.
      if (cast && (cast.tgt === pair.from || cast.tgt === pair.to)) {
        const impact = pair.first + Math.ceil(nextStartup(pair.from)! / H.tickMs) * H.tickMs;
        const pause = Math.ceil((cast.landAt - t) / H.tickMs) * H.tickMs + H.tickMs;
        const threatened = cast.landAt <= impact || (cast.ability && !cast.ability.swordSkill);
        if (threatened && pause > H.switch.windowMs + (positions[cast.tgt]!.windowMs ?? 0)) return;
        if (threatened && pause > 0) {
          pair.first += pause;
          pair.second += pause;
          pair.until += pause;
        }
      }
      reservedPair = pair;
      reservedUntil = pair.until;
      for (const [i, at] of [[pair.from, pair.first], [pair.to, pair.second]] as const) {
        const start = Math.max(t, Math.ceil(dueAt(i) / H.tickMs) * H.tickMs);
        if (at > start) {
          this.ev({ t: start, k: 'act', a: 'wait', d: at - start, ...(i ? { i } : {}) });
          this.decide({ t: start, actor: i, action: 'wait', source: 'relay', reasons: ['timetableStep'], target: i === pair.from ? pair.to : pair.from });
        }
        if (i) allies[i - 1]!.next = at;
        else { charNext = at; forceSkill = true; }
        // hunt-2: waiting for each other is a ready stance, like the wait step of a timeline
        if (hunt2 && at > start) {
          if (i) allies[i - 1]!.waitUntil = at;
          else waitUntil = at;
        }
      }
    };
    const callSwitch = (from: number, effect: SwordSkillEffect, chained: boolean) => {
      if (chained && t <= relayUntil[from]!) this.r.linkedHits++;
      relayUntil[from] = -1;
      if (monHp <= 0) return;
      // The second connected hit protects the leading hunter through recovery.
      // A miss or a cancelled skill does not extend the opening.
      const stun = H.switch.staggerMs + (chained ? H.switch.relayGapMs : 0);
      // Phase D: a Switch hands over without stunning the monster (chains do not depend on a stagger)
      if (shared) { /* no automatic stun */ } else if (!cast) {
        monNext = Math.max(monNext, t + stun);
        monSeen = Math.max(monSeen, t + stun);
      }
      else if (chained && t < cast.landAt) cast.landAt = Math.max(cast.landAt, t + stun);
      if (!party || switchMode(from) === 'off') return;
      const k0 = rotation.indexOf(from);
      const candidates = rotation.slice(k0 + 1).concat(rotation.slice(0, k0));
      const prepared = (i: number) => i === 0 ? pending : allies[i - 1]!.pending;
      const priority = (i: number) => reservedPair?.from === from && t <= reservedUntil && reservedPair.to === i ? 2 : prepared(i) ? 1 : 0;
      // Reservations and real preparations remain first. A qualified conditional order only breaks ties.
      const ready=(i:number)=>prepared(i)?.landAt??dueAt(i);
      const commanded=(command==='relayReady'||command==='adaptive')&&targeted(from);
      for (const to of preferPartyCandidate(candidates,featureFor,'switch').sort((i, j) => priority(j) - priority(i) || (commanded?ready(i)-ready(j):0))) {
        if (!alive(to) || switchMode(to) !== 'mutual' || (targeted(from) && hpOf(to) + H.regen.gap < hpOf(from))) continue;
        const incoming = prepared(to);
        if (incoming) {
          if (incoming.sw || incoming.landAt <= t || incoming.landAt - t > H.switch.staggerMs) continue;
        } else if (!freeNow(to) || !nextIsTechnique(to) || dueAt(to) - t > H.switch.windowMs + (positions[to]!.windowMs ?? 0)) continue;
        this.r.switches += 1;
        handOver(from, to);
        const teamwork = from === 0 || to === 0 ? clamp(d8(a.cooperation) * 0.02, 0, 0.2) : 0;
        hate[from] = hate[from]! * (1 - (H.switch.hateDrop + teamwork) * (1 - (positions[from]!.keepHate ?? 0)));
        learnKey = null;
        learnStack = 0;
        // On an actual handover, protect the wind-up until the second impact.
        // The opponent still acts if the follow-up misses or the wind-up is cut.
        if (!shared && incoming && cast && t < cast.landAt) cast.landAt = Math.max(cast.landAt, t + H.switch.staggerMs);
        if (!shared && !cast) {
          monNext = Math.max(monNext, t) + H.switch.staggerMs;
          monSeen = Math.max(monSeen, t) + H.switch.staggerMs;
        }
        // A handed-over target stays with the incoming hunter through the next wind-up.
        // Preserve the real cooldown. A missed or interrupted follow-up leaves the caller exposed.
        if (incoming) {
          relayUntil[to] = t + H.switch.staggerMs;
          incoming.sw = true;
          incoming.crush ||= !!styles[to]!.switchIn?.crush;
          incoming.mult += (styles[to]!.switchIn?.dmg ?? 0) + (positions[to]!.switchInDmg ?? 0);
        } else {
          hs[to]!.switchIn = true;
          if (to === 0) forceSkill = true;
        }
        // the caller's hand-over: a cleaner exit by style and technique
        const out = styles[from]!.switchOut;
        const stiffLeft = from === 0 ? stiffUntil - t : allies[from - 1]!.stiff - t;
        // Relieved of all of it only where the two keep time together: six who each act for themselves would all be back
        // at the enemy at once, and died twice as often in the labyrinth.
        shortenStiff(from, (shared && incoming ? (hunt2 && policy.tempo === 'disciplined' ? Infinity : H.switch.relayCutMs) : 0) +
          (effect.kind === 'quickSwitch' ? effect.ms : 0) + Math.max(0, stiffLeft) * -(out?.post ?? 0));
        // 'combat-1.4' lost this along with the general stun of a Switch, though four styles are made for it: hunt-2 has it back.
        if (out?.stagger && (!shared || hunt2)) staggerMon(out.stagger);
        if (out?.counter) {
          hs[from]!.counterUntil = from === 0 ? stiffUntil : allies[from - 1]!.stiff;
          hs[from]!.counterMult = 1 + out.counter;
        }
        this.decide({ actor: to, action: 'switch', source: 'party', target: from, reasons: chained ? ['chainedHit'] : [] });
        this.ev({ t, k: 'switch', from, to, ...(incoming && { prepared: 1 as const }) });
        return;
      }
    };
    // A normal hit causes a brief recoil. An enemy Sword Skill also cancels preparation.
    // A delayed startup carries its full recovery forward and cannot release a phantom hit.
    const flinch = (i: number, cancel: boolean) => {
      const ms = H.hitStaggerMs;
      const al = i ? allies[i - 1]! : null;
      // Show flinch time on the same lane as the original action, including interrupted casts.
      if (this.cur && (al ? al.pending : pending)) {
        const events = this.cur.ev;
        for (let j = events.length - 1; j >= 0; j--) {
          const event = events[j]!;
          if (event.k !== 'act' || event.a !== 'skill' || (event.i ?? 0) !== i) continue;
          if (cancel) {
            event.s = this.tBase + t - event.t;
            event.d = event.s + H.cutStaggerMs;
          } else {
            event.s = (event.s ?? 0) + ms;
            event.d += ms;
          }
          break;
        }
      }
      if (al) {
        if (al.pending && cancel) {
          this.ev({ t, k: 'cut', ss: al.pending.skill.id, i });
          al.pending = null;
          al.stiff = t + H.cutStaggerMs;
        } else if (al.pending) {
          al.pending.landAt += ms;
          al.stiff += ms;
          al.next += ms;
        }
        al.next = Math.max(t + ms, al.next);
      } else if (pending && cancel) {
        const stat = this.stat(pending.ss.id);
        if (lockHit) stat.countered--;
        stat.cut++;
        if (pending.cue) pending.cue.stage = 'cut';
        this.ev({ t, k: 'cut', ss: pending.ss.id });
        pending = null;
        lockId = null;
        this.stress(PSY.gain.cut);
        stiffUntil = t + H.cutStaggerMs;
        charNext = Math.max(stiffUntil, charNext);
      } else if (pending) {
        pending.landAt += ms;
        this.stat(pending.ss.id).ms += ms;
        stiffUntil += ms;
        charNext += ms;
      } else {
        busyUntil = Math.max(busyUntil, t + ms);
        charNext = Math.max(t + ms, charNext);
      }
    };
    /** companions hit while a covering hunter (spear wall) stands take less */
    const coverCut = (i: number) => {
      let c = 0;
      for (let j = 0; j < n; j++) if (j !== i && alive(j)) c = Math.max(c, styles[j]!.cover ?? 0);
      return 1 - c;
    };
    /** the share of a blow that reaches hunter `i`, by its ways of fighting */
    const softened = (i: number) => wayed[i] ? wayTaken(waysOf(i), hpOf(i)) : 1;
    /** counts what somebody who stands its ground kept off of a blow that did `dmg` */
    const stood = (i: number, dmg: number, hp: number) => {
      if (dmg > 0 && hp < WAYS_AT.stand.below && hasWay(waysOf(i), 'stand')) wayNote(i, 'stand', dmg * (1 / wayTaken(waysOf(i), hp) - 1));
    };
    const recoverMonster = (ability: MonsterAbility | null, timing: MoveTiming) => {
      recoveryUntil = t + timing.recoverMs;
      // Down from the sky, or with its quills laid flat again, it is as open as after a technique (A86).
      if (ability?.swordSkill || ability?.manner === 'aloft' || ability?.manner === 'bristle') {
        foeRecovery = t + timing.recoverMs;
        foeRecoveryCue = { from: t, fact: `monster:${mon.id}:ability:${ability.id}` };
      }
      // Deduct the ticks spent winding up; rounding both halves up otherwise
      // stretches a fast monster's attack by as much as two simulation ticks.
      const wind = shared ? Math.ceil(timing.windupMs / H.tickMs) * H.tickMs : timing.windupMs;
      const recovery = Math.max(timing.recoverMs, mon.intervalMs - wind);
      const rolled = recovery * (0.9 + this.rng.next() * 0.2);
      monNext = t + (shared ? Math.max(timing.recoverMs, Math.round(rolled / H.tickMs) * H.tickMs) : rolled);
      monSeen = t + recovery;
    };
    // Only a connected blow consumes the reciprocal impact. Remove the cast before
    // calculating damage so it cannot be punished, interrupted or redirected twice.
    const overlaps = (i: number, impactAt: number) => cast && cast.tgt === i && t >= cast.landAt &&
      Math.abs(impactAt - cast.landAt) <= BALANCE.combat.tickMs && (!cast.ability || !!cast.ability.attack?.weapon);
    const contact = (i: number, impactAt: number) => {
      const holder = i ? this.allyRecovery[i - 1]! : this.s;
      if (groupMet.delete(i)) {
        // Phase D: this technique met the blow together with others; the blow itself is already settled
        const factor = weaponImpact(holder, true);
        return { factor, resolve: () => { this.ev({ t, k: 'clash', i, durability: holder.weaponDurability! }); if (!i) afterClash(); return false; } };
      }
      // Bare hands meet no blade: the blow they came in under is still on its way.
      if (!cast || (!i && this.s.bare) || !overlaps(i, impactAt)) {
        return { factor: weaponImpact(holder, false) };
      }
      const { ability, timing } = cast;
      cast = null;
      const factor = weaponImpact(holder, true);
      return { factor, resolve: () => {
        this.ev({ t, k: 'clash', i, durability: holder.weaponDurability! });
        recoverMonster(ability, timing);
        if (party) this.r.aimed[i ? 1 : 0]++;
        if (i) {
          const al = allies[i - 1]!;
          this.allyDefend(al, i, mon, ability, timing.windupMs, t, { clash: true, taken: coverCut(i) * softened(i) });
          if (al.down) hate[i] = 0;
          else flinch(i, false);
          return;
        }
        const attack = ability ? ability.attack : mon.attack;
        if (attack) this.s.familiarity = learnAttack(this.s.familiarity, { side: 'face', attack }, a.observation, growth, familiarityLimit, mon.sprite, mon.stats);
        const raw = mon.atk * (ability?.power ?? 1) * (0.85 + this.rng.next() * 0.3) - plate - H.baseDef;
        const dmg = Math.max(1, Math.round(raw * stance.taken * coverCut(0) * BALANCE.weapon.clashDamage * (1 - this.lifeBonus('smithing')) * softened(0)));
        const dead = this.damage(dmg, mon, ability);
        if (scouting) scoutRetryAt = t;
        this.ev({ t, k: 'mon', res: 'hit', dmg, ab: ability?.id ?? null, h: Math.round(this.s.hp) });
        afterClash();
        if (!dead) flinch(0, false);
        return dead;
      } };
    };
    /** Phase D: hunters engaging the monster right now (a technique in startup or a body still committed to one) */
    const crowded = (i: number) => {
      let busy = 0;
      for (let j = 0; j < n; j++) if (j !== i && alive(j) && (j ? !!allies[j - 1]!.pending || t < allies[j - 1]!.stiff : !!pending || t < stiffUntil)) busy++;
      return busy >= room;
    };
    const guardableCast = () => !!cast && !cast.ability?.unblockable && (!cast.ability || !!cast.ability.attack?.weapon);
    const pendingOf = (i: number) => (i ? allies[i - 1]!.pending : pending);
    /**
     * Phase D: a technique due a little before the blow (inside its timing window) may be held into the bind, if its
     * hunter notices the blow coming (attention). It then meets the blow together with whoever else lands on it.
     */
    const holdIntoBind = () => {
      if (!cast || t >= cast.landAt || !guardableCast()) return;
      for (let i = 0; i < n; i++) {
        const p = pendingOf(i);
        if (!alive(i) || !p || t < p.landAt || bind.has(i) || weaponParry({ weaponType: weaponOf(i) }) < BALANCE.combat.boss.parry.minWeapon) continue;
        const early = cast.landAt - t;
        if (early > parryWindowMs(i ? undefined : a) || this.rng.next() >= allyAttention(i ? undefined : a)) continue;
        p.landAt = cast.landAt;
        bind.set(i, -early);
      }
    };
    /**
     * Phase D: the blow lands while techniques land on it: those hunters meet it together (each judged on weapon and
     * timing; contribution from weapon, body and technique impact). Enough together deflects it; what is left falls on
     * them by contribution, never on the hunter it was aimed at unless it was one of them. Returns true if the
     * character died of its share.
     */
    const meetTogether = (): boolean => {
      if (!cast || t < cast.landAt || !guardableCast()) { bind.clear(); return false; }
      const G = BALANCE.combat.guardClash;
      const P = BALANCE.combat.boss.parry;
      const ok: { i: number; c: number }[] = [];
      for (let i = 0; i < n; i++) {
        const p = pendingOf(i);
        if (!alive(i) || !p || p.landAt > t) continue;
        const sk = SWORD_SKILLS.find((x) => x.id === (i ? allies[i - 1]!.pending!.skill.id : pending!.ss.id));
        if (!sk || weaponParry({ weaponType: weaponOf(i) }) < P.minWeapon) continue;
        const errMs = bind.get(i) ?? 0;
        const w = parryWindowMs(i ? undefined : a);
        const quality = 1 - (1 - P.edgeQuality) * Math.min(1, Math.abs(errMs) / w);
        ok.push({ i, c: guardContribution({ weaponType: weaponOf(i), ...(i ? {} : { attributes: a }) }, sk, quality) });
      }
      bind.clear();
      if (!ok.length || (ok.length === 1 && ok[0]!.i === cast.tgt)) return false; // alone and aimed at: the ordinary clash
      const sumC = ok.reduce((x, o) => x + o.c, 0);
      const coop = ok.some((o) => o.i === 0) ? (a.cooperation - BALANCE.creation.baseAttribute) / ok.length : 0;
      const synergy = 1 + clamp(G.synergyPerPartner * (ok.length - 1) + G.synergyPerCooperation * coop, 0, G.synergyMax);
      const { ability, timing } = cast;
      const need = guardWeight({ monsterId: mon.id }, ability?.power ?? 1);
      const full = sumC * synergy >= need;
      const mitigation = full ? 1 - G.residual : Math.min(G.partialCap, (sumC * synergy) / need);
      const base = Math.max(1, mon.atk * (ability?.power ?? 1) * (0.85 + this.rng.next() * 0.3));
      cast = null;
      recoverMonster(ability, timing);
      if (full) { monNext = Math.max(monNext, t + G.deflectRecoverMs); monSeen = Math.max(monSeen, t + G.deflectRecoverMs); }
      this.r.guardClashes = (this.r.guardClashes ?? 0) + 1;
      this.r.guardMembers = (this.r.guardMembers ?? 0) + ok.length;
      let died = false;
      for (const o of ok) {
        groupMet.add(o.i);
        const def = o.i ? allies[o.i - 1]!.a.def : plate;
        const dealt = Math.max(0, Math.round(base * (1 - mitigation) * (o.c / sumC) - (def + H.baseDef) * 0.5));
        this.r.guardMitigated = (this.r.guardMitigated ?? 0) + Math.max(0, Math.round(base * (o.c / sumC)) - dealt);
        if (!dealt) continue;
        if (o.i) this.allyTakes(allies[o.i - 1]!, o.i, mon, ability, t, dealt);
        else {
          died = this.damage(dealt, mon, ability) || died;
          this.ev({ t, k: 'mon', res: 'hit', dmg: dealt, ab: ability?.id ?? null, h: Math.round(this.s.hp) });
        }
      }
      return died;
    };
    /** counter-hit multiplier for hunter i now (post-motion stance or a reach hand-over) */
    const counterOf = (i: number) => H.counterHitMult * (t < hs[i]!.counterUntil ? hs[i]!.counterMult : 1);

    // Engage rule: try to slip past monsters the policy says to leave alone. Failing just means it noticed: the fight starts normally.
    if (slipped) {
      this.r.camp.ringsSlipped++;
      this.log(`${withParticle(mon.nameKo, '이', '가')} 에워싸기 전에 빠져나감`);
      this.ev({ t: 0, k: 'avoid', ok: true, ring: 1 });
      this.practice.addAbility('riskAssessment');
      return end('avoided');
    }
    if (!returning && !ambushed && !this.alarm && (around || response === 'avoid' || this.shouldAvoid(mon, policy) || flankTimers.some((f) => f.seen && this.unwelcome(f.mon)))) {
      if (!survey) this.addFragment(`monster:${mon.id}:pursuit`);
      if (around || this.rng.next() < Math.min(H.avoidMax, this.fleeChance(mon) * H.avoidFactor + (scouting ? H.scouting.slipBonus : 0))) {
        this.log(`${withParticle(mon.nameKo, '을', '를')} 피해 지나감`);
        this.ev({ t: 0, k: 'avoid', ok: true });
        return end('avoided');
      }
      this.log(`${withParticle(mon.nameKo, '을', '를')} 피하려다 들킴`);
      this.ev({ t: 0, k: 'avoid', ok: false });
    }

    /**
     * Someone of another species steps up from the group (A45). The doctrine for that species, its timetable, its body and
     * what is known about it replace the last one's. The fight goes on, so whether to engage at all is not asked again.
     */
    const face = (next: MonsterDef) => {
      const timed = !!timetable;
      mon = next;
      frontMet = keenMet = false;
      defense = monsterDefense(getMonster(mon.id)!, this.area.floor);
      policy = underCaptain({ ...this.encounterPolicy(mon), ...entered });
      speciesRule = !scouting && this.known(`monster:${mon.id}:sighted`) ? policy.monsterRules?.find(r => r.monsterId === mon.id) : undefined;
      styleId = defenseStyleOf(policy);
      stance = H.defenseStyle[styleId];
      interval0 = attackIntervalMs(this.s.weapon, a) * stance.interval;
      maxMonHp = sturdy(mon);
      prof = poiseProfile(mon.id, false);
      room = roomAround();
      opening = readDefense();
      monSwings = 0;
      tables = speciesTables(speciesRule);
      selectedTable = speciesRule && selectSpeciesTable(tables, { ambushed: false, party, pack: flankTimers.length + 1, hpFraction: this.hpFrac });
      timetable = selectedTable?.plan;
      if (timetable) policy = { ...policy, chain: timetable.chain, doctrine: 'timetable' };
      ({ chainMode, contextualFeatures, readRules, basePlan, deviations, reactiveEnabled } = orders());
      if (!timed && !timetable) return;
      // A plan of its own begins at its first step.
      resume = undefined;
      chainIdx = scheduledLag = stepDelays = 0;
      tableUsed = deviated = false;
      if (timetable) charNext = Math.max(t + H.tickMs, charNext) + timetable.offsetMs + stepLag();
    };

    if (survey) this.observe(mon);
    if (pack > 1) {
      this.r.packs++;
      this.r.largestPack = Math.max(this.r.largestPack, pack);
    }
    const finishCrystal = () => {
      this.log('전이 크리스털로 마을에 전이');
      this.ev({ t, k: 'crystal', done: true });
      return end('crystal');
    };
    /** The front enemy is gone from there: the next of the group takes its place, then whoever has been called. False: there is nobody left. */
    const stepsUp = () => {
      const next = flankTimers.shift() ?? (called.length ? { mon: called.shift()!, seen: false } : undefined);
      if (!next) return false;
      settlePractice();
      const before = mon;
      facing++;
      if (next.mon !== mon) face(next.mon);
      this.practice = new FieldPractice(mon, styleId);
      // one of another species was already seen when the group came
      if (!next.seen) this.observe(mon, undefined, scouting && !survey, tracking);
      variant = undefined;
      webDisabled = pocketPicked = frontMet = keenMet = shammed = false;
      lying = 0;
      // what the last one had made of its move is not this one's (A89)
      for (const ab of mon.abilities) if (ab.manner === 'grow') done.delete(ab.id);
      monHp = maxMonHp - Math.round(('hurt' in next && next.hurt) || 0);
      whole = monHp / maxMonHp;
      // Rotate same-tick priority without changing party indices, prep deadlines or explicit waits.
      if (shared && allies.length > 1) firstAlly = (firstAlly + 1) % allies.length;
      poise = freshPoise();
      recoveryUntil = 0;
      monStunUntil = 0;
      foeRecovery = 0;
      cast = null;
      reading = undefined;
      armor = { until: 0, pct: 0 };
      bleeds = [];
      monNext = monSeen = t + mon.intervalMs * 0.5;
      this.log(mon.id === before.id ? `${mon.nameKo} 무리가 합류` : `뒤에 있던 ${withParticle(mon.nameKo, '과', '와')} 맞섬`);
      this.ev({ t, k: 'enc', mon: mon.id, level: mon.level, pack: flankTimers.length + 1, continuing: true, amb: false, ...(monHp < maxMonHp && { m: frac() }), ...behind(), ...(scouting && { scout: true }) });
      return true;
    };
    /** The front enemy got away (A89): nothing is taken from anybody, and nothing is left of it. Like `stepsUp`, whether the fight goes on. */
    const makesOff = () => {
      this.log(`${withParticle(mon.nameKo, '이', '가')} 달아남`);
      this.ev({ t, k: 'gone' });
      return stepsUp();
    };
    const partsWith = () => {
      if (castEnd !== null) { t = castEnd; return finishCrystal(); }
      return end('reset');
    };
    /** hunter `i` has begun a technique, or has not got over it yet */
    const bound = (i: number) => i ? !!allies[i - 1]!.pending || t < allies[i - 1]!.stiff : pending !== null || (lockId !== null && t < stiffUntil);
    /**
     * The last one of its group, beaten, plays dead once (A89). Who does not know the trick lowers the weapon. Who knows it strikes once
     * more, and so do companions, who have seen such things before; what bleeds gives itself away.
     */
    const playsDead = () => {
      const trick = mon.abilities.find((ab) => ab.manner === 'feign');
      if (!trick || shammed || stays() || flankTimers.length || called.length || this.rng.next() >= trick.chance) return false;
      shammed = true;
      monHp = 1;
      cast = null;
      lying = recoveryUntil = t + trick.timing.windupMs;
      monNext = monSeen = lying + H.tickMs;
      this.observe(mon, trick, scouting && !survey, tracking);
      this.ev({ t, k: 'wind', ab: trick.id, w: trick.timing.windupMs });
      if (!knowsMove(trick.id)) charNext = Math.max(charNext, lying + H.tickMs);
      return true;
    };
    while (t < (first.chief || first.named?.great || this.alarm ? H.chief : H).maxFightMs || castEnd !== null) {
      t += H.tickMs;
      this.now = t;
      if (castEnd !== null && t >= castEnd) return finishCrystal();
      if (this.psyOnset) {
        // A shock lands between ticks; the hesitation starts from the next one.
        charNext = Math.max(charNext, t + PSY.shakenHesitationMs);
        this.psyOnset = null;
      }
      for (let j = 0; j < allies.length; j++) {
        const onset = this.allyOnset[j];
        if (!onset) continue;
        this.allyOnset[j] = null;
        const al = allies[j]!;
        if (al.down) continue;
        if (onset === 'shaken') {
          al.next = Math.max(al.next, t + PSY.shakenHesitationMs);
          continue;
        }
        // Panic: the companion abandons its place in the formation and backs off behind the others until it recovers.
        al.next = Math.max(al.next, this.allyPsy[j]!.until);
        hate[j + 1] = 0;
        this.r.partyPsyche.allyPanics++;
        this.decide({ actor: j + 1, action: 'retreat', source: 'psyche', reasons: ['panic'] });
        this.log(`${subject(al.a.nameKo)} 겁에 질려 대열에서 물러남`);
      }
      // A flank keeps its own clock, even after a switch or the loss of its target.
      for (const wing of flankTimers) if (!alive(wing.target)) wing.target = top();
      for (let i = 0; i < n; i++) {
        if (!alive(i)) continue;
        const relieved = t <= relievedUntil[i]!;
        const rates = regenerationEffect(i ? this.allyRecovery[i - 1]!.regeneration : this.s.familiarity.regeneration);
        const rate = targeted(i) ? rates.targeted : relieved ? rates.relieved : rates.free;
        const al = allies[i - 1];
        const hp = this.regenerate(i, al ? al.hp : this.s.hp, H.tickMs, rate, relieved && !targeted(i) && rate > 0, t);
        if (al) al.hp = hp;
        else this.s.hp = hp;
      }
      const free = t >= busyUntil && t >= stiffUntil;
      if (party) {
        const decay = 1 - H.hate.decayPerSec * (H.tickMs / 1000);
        for (let i = 0; i < hate.length; i++) hate[i] = hate[i]! * decay;
        if (t - hateShownAt >= 500) {
          hateShownAt = t;
          this.ev({ t, k: 'hate', v: hate.map((h, i) => (alive(i) ? Math.round(h) : 0)) });
        }
      }

      // A healthy partner can cover a wounded hunter even when neither has a technique ready.
      // No free hit, delay or invulnerability. A busy hunter cannot take over a second lane.
      if (party && policy.switch !== 'off' && !returning) {
        for (const from of rotation) {
          if (!alive(from) || !targeted(from) || switchMode(from) === 'off' || hpOf(from) >= H.regen.rotateBelow) continue;
          const to = rotation.filter(i => i !== from && alive(i) && switchMode(i) === 'mutual'
            && freeNow(i) && !targeted(i) && t >= relievedUntil[i]! && hpOf(i) >= hpOf(from) + H.regen.gap)
            .sort((x, y) => hpOf(y) - hpOf(x)).find((i) => willing(i, from, false));
          if (to === undefined) continue;
          handOver(from, to);
          hate[from] = hate[from]! * (1 - H.switch.hateDrop);
          this.r.switches++;
          this.decide({ actor: to, action: 'cover', source: 'party', target: from, reasons: ['lowHpPartner'] });
          this.ev({ t, k: 'switch', from, to, cover: 1 });
        }
      }

      // Each flank keeps attacking while the party focuses on the front enemy.
      for (let side = 0; side < flankTimers.length; side++) {
        const wing = flankTimers[side]!;
        if (t < wing.due) continue;
        const foe = wing.mon;
        wing.due = t + foe.intervalMs * H.field.flankInterval;
        const tgt = alive(wing.target) ? wing.target : (wing.target = top());
        const ally = tgt ? allies[tgt - 1]! : undefined;
        const def = ally ? ally.a.def : plate;
        const preparing = ally ? !!ally.pending : !!pending;
        const locked = ally ? t < ally.stiff : t < stiffUntil;
        const vulnerable = preparing ? H.startupHitMult : locked ? counterOf(tgt) : 1;
        const wd = wayed[tgt] ? wayDefence(waysOf(tgt), wr[tgt]!, `${foe.id}:basic`) : NO_SHIFT;
        const evade = locked ? 0 : ally ? ally.a.evade + wd.evade + wd.known : free ? H.evadeBase + stance.evade + H.perPointEvasion * d8(evadeRating(a)) + wd.evade + wd.known : 0;
        const block = locked ? 0 : ally ? ally.a.guard + wd.guard : free ? H.guardBase + stance.guard + H.perPointGuard * d8(guardActionRating(a)) + wd.guard : 0;
        const avoided = this.rng.next() < clamp(evade, 0, 0.6);
        const guarded = !avoided && this.rng.next() < clamp(block, 0, 0.7);
        const raw = foe.atk * (ally ? 1 : H.field.flankPower) * (0.85 + this.rng.next() * 0.3) - def - H.baseDef;
        const dmg = avoided ? 0 : Math.max(1, Math.round(raw * (guarded ? 1 - H.guardReduction : 1) * coverCut(tgt) * vulnerable * softened(tgt)));
        if (wayed[tgt]) {
          wayFaced(waysOf(tgt), wr[tgt]!, `${foe.id}:basic`);
          stood(tgt, dmg, hpOf(tgt));
          if (avoided || guarded) cameThrough(tgt, avoided ? 'evade' : 'guard', wing);
          else wayHurt(wr[tgt]!);
        }
        if (dmg && !guarded) flinch(tgt, false);
        if (dmg && !ally && locked) recordExposure(dmg);
        if (party) this.r.aimed[tgt ? 1 : 0] += 1;
        if (ally) {
          this.r.allyDamageTaken += dmg;
          this.trainRecovery(tgt, foe, dmg, ally.hp / ally.a.maxHp);
          ally.hp = Math.max(0, ally.hp - dmg);
          this.allyDanger(tgt - 1, dmg, false);
          if (!ally.hp) { ally.down = true; hate[tgt] = 0; this.ev({ t, k: 'down', i: tgt }); this.allyFell(tgt); }
        } else {
          if (dmg) this.damage(dmg, foe, null, false);
          this.practice!.defend(foe.attack.pattern, avoided ? 'evade' : guarded ? 'guard' : 'hit', dmg);
          this.s.familiarity = learnAttack(this.s.familiarity, { side: 'face', attack: foe.attack }, a.observation, growth, familiarityLimit, foe.sprite, foe.stats);
          if (scouting && dmg) scoutRetryAt = t;
        }
        this.addFragment(`monster:${foe.id}:attack`);
        this.ev({ t, k: 'flank', side: side + 1, dmg, h: Math.round(this.s.hp), ...(ally && { tgt, ah: Math.round(ally.hp) }) });
        if (!this.s.hp) { this.ev({ t, k: 'dead' }); return end('dead'); }
      }

      // ---- bleeding wounds keep hurting the monster
      if (bleeds.length) {
        for (const b of bleeds) {
          const d = b.rate * Math.min(H.tickMs, Math.max(0, b.until - (t - H.tickMs)));
          monHp -= d;
          bleedAcc[b.by] = bleedAcc[b.by]! + d;
          if (b.by === 0) this.stat(b.skill).dmg += d;
          else this.r.allyDmg += d;
        }
        bleeds = bleeds.filter((b) => b.until > t);
        if (t - bleedShownAt >= 1000 || !bleeds.length || monHp <= 0) {
          bleedShownAt = t;
          bleedAcc.forEach((d, i) => {
            if (d >= 0.5) this.ev({ t, k: 'dot', dmg: Math.round(d), m: frac(), ...(i ? { i } : {}) });
            bleedAcc[i] = 0;
          });
        }
      }

      if (echoes.length) strikeEchoes();

      // ---- threshold decisions (with judgment-based latency)
      const lethalRisk = PSY.enabled && !scouting && this.condition() === 'composed' && lethalRiskSeen(this.s.hp, this.psy.largest);
      const urgentCrystal = policy.crystalAt !== null && this.s.crystals > 0 && this.area.crystalAllowed &&
        (this.hpFrac <= policy.crystalAt / 100 || this.condition() === 'panicked' || lethalRisk);
      // nobody runs from what lies there beaten, whether it is or not (A89)
      if ((free || urgentCrystal) && castEnd === null && !lying) {
        const pct = this.hpFrac * 100;
        const p = policy;
        // Out of potions, the line at which it would have drunk one is where a hunter breaks away (A48).
        const retreatAt = this.s.potions === 0 && p.retreatAt > 0 ? Math.max(p.retreatAt, p.potionAt) : p.retreatAt;
        const unarmed = !!this.s.bare && !this.s.martialArts;
        const retreat = returning || swarmed || unarmed || (retreatAt > 0 && pct <= retreatAt);
        const emergency = decideEmergency({
          hpPct: pct, returning, scouting, scoutRetryDue: t >= scoutRetryAt,
          crystalAt: p.crystalAt, retreatAt, potionAt: p.potionAt, caught: failedFlights > 0, swarmed, unarmed,
          crystals: this.s.crystals, crystalAllowed: !!this.area.crystalAllowed, potions: this.s.potions, potionActive: this.s.hotMs > 0,
          panicked: this.condition() === 'panicked',
          lethalRisk,
          react: (urgent) => urgentCrystal || this.react(urgent),
        });
        const panicFlight = emergency?.source === 'psyche';
        if (emergency) {
          this.decide({ actor: 0, action: emergency.action, source: emergency.source, reasons: emergency.reasons });
          if (panicFlight) this.r.psyche.panicFlights++;
          if (emergency.reasons.includes('rationalWithdrawal')) {
            this.r.psyche.rationalWithdrawals++;
            this.log(`냉정한 판단: 다음 일격을 버틸 수 없다고 보고 후퇴 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
          }
        }
        if (emergency?.action === 'crystal') {
          if (pending) {
            this.ev({ t, k: 'cut', ss: pending.ss.id });
            if (pending.cue) pending.cue.stage = 'cut';
            pending = null;
            lockId = null;
            bind.delete(0);
          }
          this.s.crystals -= 1;
          this.r.crystalsUsed += 1;
          castEnd = t + H.crystal.castMs;
          busyUntil = castEnd;
          this.ev({ t, k: 'crystal', done: false });
          this.log(`전이 크리스털 발동 시도 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
        } else if (emergency?.action === 'retreat') {
          this.grow('hiding', H.profPerFlee, growth, `flee:${mon.id}`, mon);
          this.addFragment(`monster:${mon.id}:pursuit`);
          const ring = flankTimers.filter(f => (!f.target || !alive(f.target)) && !(f.from && t < f.from)).length;
          const chance = this.fleeChance(mon, failedFlights) * H.field.escapeFactor ** ring;
          if (this.rng.next() < chance) {
            this.log(`${mon.nameKo}에게서 이탈 성공`);
            this.ev({ t, k: 'flee', ok: true });
            if (panicFlight) this.r.psyche.panicEscapes++;
            // Slipping away during reconnaissance ends this encounter only. Critical HP still forces a return.
            return end(scouting && !retreat ? 'avoided' : 'fled');
          }
          this.ev({ t, k: 'flee', ok: false });
          failedFlights++;
          this.stress(PSY.gain.failedEscape);
          this.log(`이탈 실패 (HP ${Math.round(this.s.hp)}/${this.s.maxHp})`);
          scoutRetryAt = t + H.scouting.retryMs;
          busyUntil = t + 800;
        } else if (emergency?.action === 'potion') {
          this.drinkPotion();
          busyUntil = t + potionCommitmentMs(this.s.familiarity.abilityPractice, H.potion.drinkMs, H.tickMs);
        }
      }

      // ---- Phase D: blades held into the bind, then the blow met together (before any technique lands this tick)
      if (shared) {
        // A mark is for the blow of this very tick: whoever missed must not carry it into a later hit (hunt-2).
        if (hunt2) groupMet.clear();
        holdIntoBind();
        if (meetTogether()) { this.ev({ t, k: 'dead' }); return end('dead'); }
      }
      // ---- a Sword Skill's startup ends: the technique lands (a hit during startup breaks it off, see below)
      if (pending && t >= pending.landAt) {
        const p = pending;
        pending = null;
        const st = this.stat(p.ss.id);
        const connected = resolveAim(p.shot, !overlaps(0, p.landAt) && !!punish().punish) || surely(0);
        const stillWinding = !!p.cue && cast === p.cue;
        // Same tick as the blow: the weapons meet (contact), which is neither a break nor a miss.
        if (p.cue) p.cue.stage = !stillWinding ? 'landedFirst' : !connected ? 'missed' : overlaps(0, p.landAt) ? 'clash' : 'unbreakable';
        if (connected) {
          const fx = p.ss.effect;
          const blow = contact(0, p.landAt);
          const bonus = opportunity(0, !!p.sw, !!blow.resolve);
          const w = blowOf(0, true);
          const { damage: dmg, swarm, shut } = directHit(Math.max(1, blow.factor * strike(p.ss.power * H.swordSkillPower, p.ss.hits, p.pattern, p.roll, p.mult * w.mult, fx.kind === 'pierce' ? fx.pct : 0, bonus.power)), p.pattern);
          st.landed += 1;
          st.dmg += dmg;
          learnAffinity(p.pattern);
          addHate(0, dmg * H.hate.perDamage + H.hate.swordSkill);
          this.ev({ t, k: 'hit', ...wayTag(w), ...shut, ...(swarm && { swarm }), pattern: p.pattern, ...bonus.event, dmg: Math.round(dmg), ss: p.ss.id, m: frac(), ...affFlag(p.pattern), fx: fx.kind, ...(p.sw ? { sw: 1 as const } : {}) });
          if (blow.resolve?.()) { this.ev({ t, k: 'dead' }); return end('dead'); }
          sideEffect(0, fx, dmg, p.ss.id, stiffUntil);
          landed(0, true, dmg, w);
          if ((shared ? impactHit(0, p.ss.id, p.crush || fx.kind === 'crush', !!p.sw) === 'broke' : tryBreak(0, p.crush || fx.kind === 'crush')) && p.cue) p.cue.stage = 'broke';
          // Combination: an immediate follow-up after a connected Sword Skill.
          // Not with a weapon that has just broken.
          if (this.rng.next() < clamp(0.1 + 0.03 * d8(a.combination), 0, 0.6) && t >= emptyUntil) {
            this.practice!.add('combination');
            const attack = ownSwing();
            const basicPattern = attack.pattern;
            this.s.familiarity = learnAttack(this.s.familiarity, { side: 'use', attack }, a.observation, growth, familiarityLimit, mon.sprite, mon.stats);
            learnAffinity(basicPattern);
            const { damage: follow, swarm, shut } = directHit(Math.max(1, weaponImpact(this.s, false) * strike(0.8, 1, basicPattern, 1)), basicPattern);
            if (shared) impactHit(0, null, false);
            this.stat('').dmg += follow;
            addHate(0, follow * H.hate.perDamage);
            this.ev({ t, k: 'hit', ...shut, ...(swarm && { swarm }), pattern: basicPattern, ...punish(), dmg: Math.round(follow), ss: null, m: frac(), ...affFlag(basicPattern) });
          }
          callSwitch(0, fx, shared ? bonus.linked : p.sw);
        } else {
          this.ev({ t, k: 'miss', ss: p.ss.id });
        }
      }

      tryTable();
      if (!resume) coordinate();
      // ---- character attack
      // Whoever knows that it comes down again, or lays its quills flat, holds the blow until then (A86). Orders by the clock stand.
      if (monHp > 0 && !pending && castEnd === null && !chainMode && t >= charNext && t >= busyUntil && t >= stiffUntil && shielded() && knowsMove(cast!.ability!.id)) {
        charNext = cast!.landAt + H.tickMs;
        this.ev({ t, k: 'act', a: 'wait', d: charNext - t });
        this.practice?.addAbility('attackRestraint', 0.5);
      }
      if (shared && monHp > 0 && !pending && castEnd === null && t >= charNext && t >= busyUntil && t >= stiffUntil && crowded(0)) {
        charNext = t + H.tickMs;
        this.r.roomWaits = (this.r.roomWaits ?? 0) + 1;
      }
      if (monHp > 0 && !pending && castEnd === null && t >= charNext && t >= busyUntil && t >= stiffUntil) {
        attacks += 1;
        lastAssessed = null;
        const unlocked = unlockedNow();
        const forced = forceSkill && this.usageNow(policy) !== 'none';
        forceSkill = false;
        let ss: SwordSkillDef | undefined;
        let holding = false;
        // ---- perception shared by every doctrine (pure: no RNG, no evidence)
        // When will an attack reach the character? The monster's hate values are not visible; who it is facing is.
        const charTargeted = cast ? cast.tgt === 0 : top() === 0;
        const threatAt = (_sk: SwordSkillDef) => (wary() ? t : cast && cast.tgt === 0 ? cast.landAt
          : charTargeted ? Math.max(monSeen, t) + mon.timing.windupMs : Infinity);
        const breaks = (startup:number) => cast !== null && t + startup + H.breakMarginMs <= cast.landAt && expectsBreak();
        const rotationList = allowSkills ? swordSkillRotation(policy, unlocked) : [];
        // (closures update these; read them through a widened type)
        const key = learnKey as string | null;
        /** techniques the monster reads, as far as the character can tell: another one goes first */
        const aside = key?.startsWith('0:') && (learnStack as number) >= 2 ? [key.slice(2)] : [];
        const wont = mon.keen && knowsMove(mon.keen.id) ? wonted() : null;
        if (wont) aside.push(wont);
        // Reactive counter selection is distinct from the ordinary rotation.
        // A pinned skill or 'never' weight is still binding. With no explicit selection, all learned techniques are eligible.
        const assessReactive = (mode: SwordSkillUsage): ReactiveAssessment<SwordSkillDef> => {
          const cue = cast;
          if (!(allowSkills && cue?.ability?.swordSkill === true &&
              cue.landAt > t && mode !== 'none' && (mode !== 'finisher' || monHp/maxMonHp <= H.finisherAt))) return { status: 'none' };
          // Not noticed: nothing to answer.
          if (cue.stage === 'unnoticed') return { status: 'none' };
          // The window as the character judges it, not as it is.
          const perceived = Math.max(t + H.tickMs, Math.round((cue.landAt + (cue.errMs ?? 0)) / H.tickMs) * H.tickMs);
          const fact = `monster:${mon.id}:ability:${cue.ability.id}`;
          const breakFact = this.known(`monster:${mon.id}:break:${cue.ability.id}`);
          const confidence = this.known(fact) ?? breakFact;
          const permitted = policy.swordSkillId || policy.swordSkillWeights ? rotationList : unlocked;
          if (!permitted.length) return { status: 'none' };
          const plan = planTelegraphResponse({
            now: t, windupAt: cue.startedAt, deadline: perceived, tickMs: H.tickMs,
            reaction: a.reaction, judgment: this.judgmentNow(), confidence, practice: this.s.familiarity.abilityPractice,
            knownBreakable: atLeast(breakFact, 'inferred') ? cue.timing.breakable : null,
            candidates: [...new Set(permitted)].map(skill => ({
              skill, startupMs: startupOf(0, swordSkillEffect(this.s.familiarity, skill).startupMs),
              canBreakKnownUnbreakable: skill.effect.kind === 'crush' || (hs[0]!.switchIn && !!styles[0]!.switchIn?.crush),
            })),
          });
          const timing = { recallMs: plan.recallMs, judgmentMs: plan.judgmentMs, reactionMs: plan.reactionMs,
            readyAt: plan.readyAt, deadline: perceived, ...(plan.impactAt !== null && { startupMs: plan.impactAt - plan.startAt }) };
          const early = (st: CueStage | undefined) => st === 'noticed' || st === 'recognizing' || st === 'noFit' || st === 'fit';
          if (plan.waiting) { if (early(cue.stage)) cue.stage = 'recognizing'; return { status: 'recognizing', timing }; }
          if (t < plan.readyAt) return { status: 'none' };
          if (early(cue.stage) && (plan.skill || cue.stage !== 'fit')) {
            // No technique short enough for the window at all; recognised too slowly for the quickest one;
            // or recognised in time but the character had no free action then (busy).
            const quickest = Math.ceil(Math.min(...permitted.map(sk => startupOf(0, swordSkillEffect(this.s.familiarity, sk).startupMs))) / H.tickMs) * H.tickMs;
            cue.stage = plan.skill ? 'fit'
              : cue.startedAt + quickest >= perceived ? 'noFit'
              : plan.readyAt + quickest >= perceived ? 'recognizing' : 'noticed';
          }
          if (plan.skill) lastAssessed = { cue, skill: plan.skill };
          if (!cue.responseChecked) {
            cue.responseChecked = true;
            this.practice?.add('judgment', 0.6);
            if (confidence) this.practice?.addAbility('memory');
          }
          if (plan.skill) this.practice?.add('reaction', 0.6);
          return { status: 'assessed', skill: plan.skill, timing };
        };
        if (chainMode) {
          // The timeline is a timetable: each step runs when its turn comes, whatever the monster is doing. Only the
          // low-HP rule (a safety line) can turn a technique step into a basic attack. A hybrid doctrine may leave it
          // for one action under an authorized condition; the step itself is never skipped or consumed by that.
          const step = takeTimetableStep<SwordSkillDef>(policy.chain!, chainIdx, (id) => {
            const cand = unlocked.find((s) => s.id === id);
            return !cand ? { blocked: 'skillNotUnlocked' } : this.usageNow(policy) === 'none' ? { blocked: 'skillsDisallowed' } : { skill: cand };
          });
          let dangerSeen = false;
          const deviation = !resume && deviations.size ? decideDeviation<SwordSkillDef>({
            allowed: deviations, step, delays: stepDelays,
            reactive: () => assessReactive(this.usageNow(policy)),
            // A visible blow aimed at me that the technique cannot finish before, once I have seen and judged it.
            danger: () => {
              const cue = cast;
              if (!cue || cue.tgt !== 0 || cue.planHeld || cue.startedAt > t || cue.landAt <= t || !step.skill) return null;
              const fact = cue.ability ? `monster:${mon.id}:ability:${cue.ability.id}` : `monster:${mon.id}:attack`;
              const lat = responseLatency(a.reaction, this.judgmentNow(), this.known(fact), this.s.familiarity.abilityPractice);
              const readyAt = Math.ceil((cue.startedAt + lat.recallMs + lat.judgmentMs) / H.tickMs) * H.tickMs;
              // Not judged in time: the character commits to the step as planned.
              if (t < readyAt) return null;
              if (this.openingKind(step.skill, t, wary() ? t : cue.landAt, mon.id, stance.marginMs, breaks) !== null) return null;
              dangerSeen = true;
              return { until: Math.ceil(cue.landAt / H.tickMs) * H.tickMs + H.tickMs, reasons: ['unsafeStep', 'visibleAttack'],
                timing: { recallMs: lat.recallMs, judgmentMs: lat.judgmentMs, readyAt, deadline: cue.landAt } };
            },
            // A recognized opening: the monster's visible post-motion, or a wind-up it is known to break from.
            opening: () => {
              const mode = this.usageNow(policy);
              if (mode === 'none' || (mode === 'finisher' && monHp / maxMonHp > H.finisherAt)) return null;
              const cue = !cast && t < foeRecovery && foeRecoveryCue ? { from: foeRecoveryCue.from, fact: foeRecoveryCue.fact, reason: 'enemyRecovering' as const, deadline: foeRecovery }
                : cast && cast.startedAt <= t && t < cast.landAt && cast.timing.breakable
                  && atLeast(this.known(`monster:${mon.id}:break:${moveKey(cast.ability)}`), 'inferred')
                  ? { from: cast.startedAt, fact: cast.ability ? `monster:${mon.id}:ability:${cast.ability.id}` : `monster:${mon.id}:attack`, reason: 'knownBreakable' as const, deadline: cast.landAt }
                  : null;
              if (!cue) return null;
              const lat = responseLatency(a.reaction, this.judgmentNow(), this.known(cue.fact), this.s.familiarity.abilityPractice);
              const readyAt = Math.ceil((cue.from + lat.totalMs) / H.tickMs) * H.tickMs;
              if (t < readyAt) return null;
              // The quickest permitted technique whose impact lands inside the opening (the recovery, or before a
              // known-breakable wind-up lands). Being caught in its own post-motion is the accepted trade-off of
              // authorizing 'exploit'; a visible blow aimed at me that lands before the impact rules it out.
              const permitted = [...new Set(policy.swordSkillId || policy.swordSkillWeights ? rotationList : unlocked)];
              const fit = permitted.map(skill => ({ skill, startup: startupOf(0, swordSkillEffect(this.s.familiarity, skill).startupMs) }))
                .filter(({ startup }) => {
                  const impact = Math.ceil((t + startup) / H.tickMs) * H.tickMs;
                  if (cue.reason === 'knownBreakable') return breaks(startup);
                  return impact <= cue.deadline && !(cast && cast.tgt === 0 && cast.landAt <= impact);
                })
                .sort((x, y) => x.startup - y.startup)[0];
              if (!fit) return null;
              return { skill: fit.skill, reasons: [cue.reason], timing: { recallMs: lat.recallMs, judgmentMs: lat.judgmentMs, reactionMs: lat.reactionMs,
                startupMs: fit.startup, readyAt, deadline: cue.deadline } };
            },
          }) : null;
          if (deviation) {
            deviated = true;
            if (deviation.kind === 'hold') {
              // A pause, not a timetable wait step: no deliberate-wait dodge bonus.
              charNext = deviation.until;
              this.ev({ t, k: 'act', a: 'wait', d: deviation.until - t });
              attacks -= 1;
              holding = true;
              if (deviation.reasons.includes('deviationDelay')) {
                stepDelays += 1;
                if (cast) cast.planHeld = true;
                this.practice?.add('judgment', 0.25);
                this.practice?.addAbility('attackRestraint', 0.5);
              }
            } else ss = deviation.skill;
            this.decide({ actor: 0, action: deviation.kind === 'hold' ? 'wait' : 'swordSkill', source: 'deviation', reasons: deviation.reasons,
              step: step.step, ...(deviation.kind === 'replace' && { skillId: deviation.skill.id }), ...(deviation.timing && { timing: deviation.timing }) });
          } else {
            chainIdx = step.next;
            if (selectedTable && !tableUsed) {
              const counts = this.r.tableUses ??= {};
              counts[selectedTable.slot] = (counts[selectedTable.slot] ?? 0) + 1;
              tableUsed = true;
            }
            if (timetable && step.action !== 'wait') {
              this.r.timetableAttempts = (this.r.timetableAttempts ?? 0) + 1;
              if (scheduledLag) this.r.timetableLate = (this.r.timetableLate ?? 0) + 1;
            }
            const limited = dangerSeen && stepDelays >= MAX_STEP_DELAYS;
            stepDelays = 0;
            if (step.action === 'wait') {
              waitUntil = t + H.wait.ms;
              charNext = waitUntil + stepLag();
              this.ev({ t, k: 'act', a: 'wait', d: H.wait.ms });
              attacks -= 1;
              holding = true;
            } else if (step.skill) ss = step.skill;
            this.decide({ actor: 0, action: step.action, source: 'timetable', step: step.step,
              reasons: [...step.reasons, ...(deviated ? ['resumed' as const] : []), ...(limited ? ['delayLimit' as const] : [])],
              ...(step.entry !== CHAIN_WAIT && step.entry !== CHAIN_BASIC && { skillId: step.entry }) });
            deviated = false;
          }
        } else {
          // Switched in: the next technique comes now if there is an opening, whatever the usage rule waits for.
          const usage = forced ? { ...policy, swordSkills: 'opportunistic' as const, lowHpSwordSkills: 'same' as const } : policy;
          const wants = (sk: SwordSkillDef, evidence = !forced) => this.wantsSwordSkill(sk, attacks, t, threatAt(sk), monHp / maxMonHp, mon.id, usage, stance.marginMs, breaks, evidence);
          const safe = (sk: SwordSkillDef) => this.skillOpening(sk,t,threatAt(sk),mon.id,stance.marginMs,breaks);
          let candidate = this.chooseSwordSkill(rotationList, ssTurn, mon, aside);
          // Evaluate without training every hypothetical action. Only the actual choice earns evidence.
          const mode = this.usageNow(usage);
          let hasSafeTechnique = false;
          if (!forced && contextualFeatures && mode !== 'none') {
            const options = unlocked.map(s => {
              const affinity = this.knownBand(mon,playerAttack(this.s.weapon.type,s.id).pattern);
              return { skill:{...s,startupMs:swordSkillEffect(this.s.familiarity,s).startupMs},
                allowed:mode==='aggressive'||wants(s,false),safe:safe(s),read:aside.includes(s.id),
                affinity:affinity==='weak'?'weak' as const:affinity==='resist'?'resist' as const:affinity?'normal' as const:'unknown' as const };
            });
            hasSafeTechnique = options.some(s=>s.allowed&&s.safe);
            const preferred = chooseSituationalTechnique(options,this.s.features!,mode,candidate?.id,lastStartedSkill);
            candidate = unlocked.find(s=>s.id===preferred?.id) ?? candidate;
          }
          const cue = cast;
          const reactive: ReactiveAssessment<SwordSkillDef> = !forced && reactiveEnabled ? assessReactive(mode) : { status: 'none' };
          const choice = selectAutomaticAction({
            reactive, candidate, forced,
            judge: (sk) => this.judgeSwordSkill(sk, attacks, t, threatAt(sk), monHp / maxMonHp, mon.id, usage, stance.marginMs, breaks, !forced),
            // A visible attack can justify waiting instead of a blind basic attack. Never override an explicit sequence.
            observationHold: () => {
              if (hunt2) {
                // Whoever likes to wait holds for the moment before the next wind-up, if a swing no longer fits in between. Once it
                // has begun there is nothing to wait for: a plain blow does more there than after it.
                if (!waitsForOpening() || !candidate || (mode !== 'balanced' && mode !== 'opportunistic') || !charTargeted || forced || returning
                  || t <= reservedUntil || this.hpFrac * 100 <= policy.disengageAt) return 0;
                const delay = holdForWindup(candidate);
                if (delay) {
                  this.practice?.add('judgment', 0.25);
                  this.practice?.addAbility('attackRestraint', 0.5);
                }
                return delay;
              }
              if (!cue || !contextualFeatures || cue.stage === 'unnoticed') return 0;
              const delay = observationHoldMs({features:this.s.features,mode,now:t,deadline:cue.landAt,tickMs:H.tickMs,
                visible:cue.startedAt<=t && cue.landAt>t,targeted:cue.tgt===0,alreadyHeld:!!cue.featureHeld,
                constrained:forced||returning||t<=reservedUntil||this.hpFrac*100<=policy.disengageAt,
                safeTechnique:hasSafeTechnique});
              if (delay) {
                cue.featureHeld = true;
                this.practice?.add('judgment', 0.25);
                this.practice?.addAbility('attackRestraint', 0.5);
              }
              return delay;
            },
          });
          if (choice.action === 'wait') {
            // Recognition: hold an already-free action without the deliberate-wait dodge bonus.
            const d = choice.source === 'recognition' ? choice.until! - t : choice.ms!;
            charNext = t + d;
            this.ev({ t, k: 'act', a: 'wait', d });
            attacks -= 1;
            holding = true;
          } else if (choice.action === 'swordSkill') {
            ss = choice.skill;
            ssTurn += 1;
          }
          this.decide({ actor: 0, action: choice.action, source: choice.source, reasons: choice.reasons,
            ...(choice.action === 'swordSkill' && { skillId: choice.skill.id }), ...(choice.timing && { timing: choice.timing }) });
        }
        if (!holding) {
          const pen = this.composurePenalty();
          const { familiarity } = this.s;
          const attack = ss ? playerAttack(this.s.weapon.type, ss.id) : ownSwing();
          const bonus = attackBonus(this.s.familiarity, attack, 'use', a.anticipation);
          const adapt = this.knownBand(mon, attack.pattern) === 'weak' ? clamp(d8(a.adaptability) * 0.01, 0, 0.08) : 0;
          const base = H.hitBase + H.perPointAccuracy * d8(hitRating(a)) - pen + bonus + adapt + hitBonus(0);
          const read = ss ? seenThrough(0, ss.id) : 0;
          const shot = aim(base, attack.pattern, a.agility, this.rng.next(), read);
          this.s.familiarity = learnAttack(familiarity, { side: 'use', attack, swordSkillId: ss?.id }, a.observation, growth, familiarityLimit, mon.sprite, mon.stats);
          const roll = 0.85 + this.rng.next() * 0.3;
          const mult = dmgMult(0, ss?.effect ?? null);
          const interval = iv();
          if (ss) {
            // Committed: startup, then the technique lands, then post-motion. Nothing can be defended meanwhile.
            const timing = swordSkillEffect(familiarity, ss);
            const startup = startupOf(0, timing.startupMs);
            const sw = hs[0]!.switchIn, post = timing.postMotionDelayMs * wayPost(this.s.ways);
            stiffUntil = t + startup + post;
            this.ev({ t, k: 'act', a: 'skill', ss: ss.id, s: Math.round(startup), d: Math.round(startup + post) });
            lastStartedSkill=ss.id;
            // An answer to the wind-up the character assessed: its outcome is classified when the technique lands.
            const assessed = lastAssessed as { cue: Cast; skill: SwordSkillDef } | null;
            const answering = assessed && assessed.cue === cast && assessed.skill.id === ss.id ? assessed.cue : undefined;
            if (answering) answering.stage = 'attempted';
            pending = { ss, landAt: t + startup, shot, roll, pattern: attack.pattern, mult, crush: sw && !!styles[0]!.switchIn?.crush, sw, ...(answering && { cue: answering }) };
            lockId = ss.id;
            lockHit = false;
            const st = this.stat(ss.id);
            st.uses += 1;
            st.ms += startup + post;
            this.grow('weaponSkill', H.profPerSwordSkill, growth, `hunt:${mon.id}:ss`, mon);
          } else {
            const st = this.stat('');
            st.uses += 1;
            st.ms += interval;
            this.ev({ t, k: 'act', a: 'basic', d: Math.round(interval) });
            if (resolveAim(shot) || surely(0)) {
              const blow = contact(0, dueAt(0));
              const w = blowOf(0, false);
              const { damage: dmg, swarm, shut } = directHit(Math.max(1, blow.factor * strike(1, 1, attack.pattern, roll, mult * w.mult)), attack.pattern);
              if (shared) impactHit(0, null, false);
              st.landed += 1;
              st.dmg += dmg;
              learnAffinity(attack.pattern);
              addHate(0, dmg * H.hate.perDamage);
              this.ev({ t, k: 'hit', ...wayTag(w), ...shut, ...(swarm && { swarm }), pattern: attack.pattern, ...punish(), dmg: Math.round(dmg), ss: null, m: frac(), ...affFlag(attack.pattern) });
              if (blow.resolve?.()) { this.ev({ t, k: 'dead' }); return end('dead'); }
              landed(0, false, dmg, w);
              this.grow(this.s.bare ? 'martialArts' : 'weaponSkill', H.profPerHit, growth, `hunt:${mon.id}`, mon);
            } else {
              this.ev({ t, k: 'miss', ss: null });
            }
          }
          began(0, !!ss);
          // A Sword Skill's post-motion delay also pushes back the next swing.
          charNext = (ss ? Math.max(t + interval, stiffUntil + interval * H.swordSkillRecovery) : t + interval) + stepLag();
        }
      }

      // ---- companions act on their own timelines, under the same rules (no randomness is spent when hunting alone)
      for (let offset = 0; offset < allies.length; offset++) {
        const j = (firstAlly + offset) % allies.length;
        const al = allies[j]!;
        const i = j + 1;
        if (al.down || monHp <= 0) continue;
        if (al.pending && t >= al.pending.landAt) {
          const p = al.pending;
          al.pending = null;
          const connected = resolveAim(p.shot, !overlaps(i, p.landAt) && !!punish().punish) || surely(i);
          if (connected) {
            const fx = p.skill.effect, w = blowOf(i, true);
            const pattern = playerAttack(al.a.weapon, p.skill.id).pattern;
            const blow = contact(i, p.landAt);
            const bonus = opportunity(i, !!p.sw, !!blow.resolve);
            const { damage: dmg, swarm, shut } = directHit(Math.max(1, blow.factor * this.allyStrike(al, mon, p.skill.power, p.skill.hits, pattern, p.mult * bonus.power * w.mult, monDef(fx.kind === 'pierce' ? fx.pct : 0))), pattern, i);
            this.r.allyDmg += dmg;
            addHate(i, dmg * H.hate.perDamage + H.hate.swordSkill);
            this.ev({ t, k: 'ally', ...wayTag(w), ...shut, ...(swarm && { swarm }), i, pattern, ...bonus.event, ss: p.skill.id, dmg: Math.round(dmg), m: frac(), fx: fx.kind });
            blow.resolve?.();
            if (al.down) continue;
            sideEffect(i, fx, dmg, p.skill.id, al.stiff);
            landed(i, true, dmg, w);
            if (shared) impactHit(i, p.skill.id, p.crush || fx.kind === 'crush', !!p.sw);
            else tryBreak(i, p.crush || fx.kind === 'crush');
            callSwitch(i, fx, shared ? bonus.linked : !!p.sw);
          } else this.ev({ t, k: 'ally', i, ss: p.skill.id, dmg: 0, m: frac() });
        }
        // Support potions raise the weakest living hunter's regeneration. Do not stack boosts.
        const aidTarget = al.a.role === 'support' && al.supplies > 0 && !al.pending && t >= al.stiff && t >= al.aidAt
          ? rotation.filter(j => alive(j) && hpOf(j) < P.aidBelow && !(j ? this.allyRecovery[j - 1]! : this.s).hotMs)
            .sort((x, y) => hpOf(x) - hpOf(y))[0] : undefined;
        if (aidTarget !== undefined) {
          al.supplies -= 1;
          al.aidAt = t + P.aidCooldownMs * (1 - (positions[i]!.aidCooldown ?? 0));
          al.next = Math.max(al.next, t + al.a.intervalMs);
          const vitals = aidTarget ? this.allyRecovery[aidTarget - 1]! : this.s;
          vitals.hotMs = H.potion.durationMs;
          vitals.hotRate = (aidTarget ? allies[aidTarget - 1]!.a.maxHp : this.s.maxHp) * P.aidHeal / vitals.hotMs;
          addHate(i, H.hate.aid);
          this.r.aids += 1;
          if (aidTarget === 0) this.stress(-PSY.relief.aid, false);
          this.decide({ actor: i, action: 'aid', source: 'party', reasons: ['woundedAlly'], target: aidTarget });
          this.ev({ t, k: 'aid', i, h: Math.round(this.s.hp), tgt: aidTarget });
          continue;
        }
        if (t < al.next || al.pending || t < al.stiff) continue;
        // Whoever goes out for hire has seen such things before.
        if (shielded()) { al.next = cast!.landAt + H.tickMs; continue; }
        if (shared && crowded(i)) { al.next = t + H.tickMs; this.r.roomWaits = (this.r.roomWaits ?? 0) + 1; continue; }
        // The timeline is a timetable, exactly as for the character. But nobody who knows better binds itself before what waits for that (A89).
        const step = takeTimetableStep(al.a.chain, al.step, (id) => {
          const skill = al.a.skills.find((s) => s.id === id);
          return !skill ? { blocked: 'skillNotUnlocked' } : stalks(i) ? { blocked: 'skillsDisallowed' } : { skill };
        });
        al.step = step.next;
        this.decide({ actor: i, action: step.action, source: 'timetable', reasons: step.reasons, step: step.step,
          ...(step.entry !== CHAIN_WAIT && step.entry !== CHAIN_BASIC && { skillId: step.entry }) });
        const interval = al.a.intervalMs * ivMult(i);
        if (step.action === 'wait') {
          al.waitUntil = t + H.wait.ms;
          al.next = al.waitUntil;
          this.ev({ t, k: 'act', a: 'wait', i, d: H.wait.ms });
          continue;
        }
        const use = step.skill;
        const read = use ? seenThrough(i, use.id) : 0;
        const hitRoll = this.rng.next();
        const pattern = use ? playerAttack(al.a.weapon, use.id).pattern : swing(al.a.weapon, i).pattern;
        const base = P.hitBase + H.perPointAccuracy * d8(al.a.accuracy ?? 8) + hitBonus(i);
        const shot = aim(base, pattern, al.a.agility, hitRoll, read);
        const mult = dmgMult(i, use?.effect ?? null);
        if (use) {
          const sw = hs[i]!.switchIn;
          const startup = startupOf(i, use.startupMs);
          al.pending = { skill: use, sw, landAt: t + startup, shot, mult, crush: sw && !!styles[i]!.switchIn?.crush };
          const post = use.postMotionDelayMs * wayPost(al.a.ways);
          this.ev({ t, k: 'act', a: 'skill', i, ss: use.id, s: Math.round(startup), d: Math.round(startup + post) });
          al.stiff = t + startup + post;
          al.next = Math.max(t + interval, al.stiff + interval * H.swordSkillRecovery);
        } else {
          const impactAt = dueAt(i);
          al.next = t + interval;
          this.ev({ t, k: 'act', a: 'basic', i, d: Math.round(interval) });
          const hit = resolveAim(shot) || surely(i);
          const blow = hit ? contact(i, impactAt) : null, w = hit ? blowOf(i, false) : NO_WAY;
          const { damage: dmg, swarm, shut } = directHit(blow ? Math.max(1, blow.factor * this.allyStrike(al, mon, 1, 1, pattern, mult * exposedFoe() * w.mult, monDef())) : 0, pattern, i);
          if (shared && dmg > 0) impactHit(i, null, false);
          this.r.allyDmg += dmg;
          addHate(i, dmg * H.hate.perDamage);
          this.ev({ t, k: 'ally', ...wayTag(w), ...shut, ...(swarm && { swarm }), i, pattern, ...(hit && punish()), ss: null, dmg: Math.round(dmg), m: frac() });
          if (hit) landed(i, false, dmg, w);
          blow?.resolve?.();
        }
        began(i, !!use);
      }

      // ---- monster defeated
      if (monHp <= 0 && !playsDead()) {
        this.r.kills[mon.id] = (this.r.kills[mon.id] ?? 0) + 1;
        if (mon.named) this.s.quarry = this.s.quarry?.filter((id) => id !== mon.id);
        if (mon.chief) {
          (this.r.chiefs ??= {})[mon.id] = (this.r.chiefs[mon.id] ?? 0) + 1;
          this.log(`우두머리 ${mon.nameKo} 처치`);
        }
        this.addFragment(`monster:${mon.id}:defense`);
        // Hunting together: the kill is shared, with a party bonus (A30).
        const share = (1 + P.bonusPerMember * (n - 1)) / n;
        const col = this.scaled(this.rng.int(mon.col[0], mon.col[1]), H.lootScale * share * (pocketPicked ? 0.5 : 1));
        this.r.col += col;
        const kept = allies.reduce((sum, al) => sum + (al.a.share ?? 0), 0);
        if (kept) this.r.shares = (this.r.shares ?? 0) + col * kept;
        const got: string[] = [];
        for (const d of mon.drops) {
          const dropRoll = this.rng.next(); // Keep later encounter rolls independent of flowering.
          if (d.flowerOnly && variant !== 'flower') continue;
          if (dropRoll < d.chance * H.lootScale * share) {
            this.r.drops[d.itemId] = (this.r.drops[d.itemId] ?? 0) + 1;
            this.store(d.itemId, 1);
            this.addFragment(`monster:${mon.id}:drop:${d.itemId}`);
            got.push(d.itemId);
          }
        }
        const xp = this.scaled(mon.xp * killXpMultiplier(this.area.floor, this.s.level, mon.level), H.xpScale * (this.s.xpMult ?? 1) * share * fieldXpScale(this.area.floor, this.s.level));
        // A prolonged fight costs stamina even when a blow is evaded. Share the load among
        // active hunters. Exertion alone cannot kill a character.
        const active = 1 + allies.filter(al => !al.down).length;
        const efficiency = Math.max(0.7, 1 + 0.04 * d8(a.endurance) + Math.sqrt(this.s.weaponSkill?.proficiency ?? 0) / 14);
        const strain = whole * Math.min(0.32, mon.hp * H.field.effortPerHp) / (active * efficiency);
        const effort = Math.max(0, Math.min(Math.floor(this.s.hp - 1), Math.round(this.s.maxHp * strain)));
        this.s.hp -= effort;
        for (const al of allies) if (!al.down) {
          const cost = Math.round(whole * al.a.maxHp * Math.min(0.32, mon.hp * H.field.effortPerHp) / active);
          al.hp = Math.max(1, al.hp - cost);
          if (cost) this.ev({ t, k: 'strain', i: allies.indexOf(al) + 1, h: Math.round(al.hp) });
        }
        this.r.minHpFraction = Math.min(this.r.minHpFraction, this.hpFrac);
        this.ev({ t, k: 'kill', col, drops: got, xp: this.gainXp(xp), effort, h: Math.round(this.s.hp) });
        if (stepsUp()) continue;
        // The last enemy may fall to a companion or bleed during the two-second channel.
        if (castEnd !== null) { t = castEnd; return finishCrystal(); }
        return end('won');
      }
      // ---- it was not dead: whoever believed that stands there with the weapon lowered, and it is gone (A89)
      if (lying && t >= lying) {
        if (makesOff()) continue;
        return partsWith();
      }

      // ---- monster begins an attack: it picks the move and its target (the hunter it hates most), then winds up
      if (!cast && t >= monNext) {
        const chosen = mon.abilities.find((ab) => this.rng.next() < ab.chance && ready(ab)) ?? null;
        /** how often it has done so before, where that makes it harder (A89) */
        const grown = chosen?.manner === 'grow' ? done.get(chosen.id) ?? 0 : 0;
        if (chosen && (chosen.limit || chosen.manner === 'grow')) done.set(chosen.id, (done.get(chosen.id) ?? 0) + 1);
        const ability = chosen && grown ? { ...chosen, power: chosen.power * (1 + H.manner.grown * Math.min(grown, H.manner.grownTimes)) } : chosen;
        const timing = ability?.timing ?? mon.timing;
        cast = { ability, timing, startedAt: t, landAt: t + timing.windupMs, tgt: top() };
        // Phase 14: does the character notice that a technique is being prepared, and when does it think it lands?
        if (reactiveEnabled && ability?.swordSkill === true) {
          const seen = perceiveCue(perc, a, this.known(`monster:${mon.id}:ability:${ability.id}`) ?? this.known(`monster:${mon.id}:break:${ability.id}`),
            this.s.familiarity.abilityPractice, this.condition() === 'shaken');
          cast.stage = seen.noticed ? 'noticed' : 'unnoticed';
          cast.errMs = seen.errorMs;
          if (seen.noticed && BALANCE.statusPipeline.enabled) this.practice?.add('observation', 0.3);
          cues.push(cast);
        }
        // Two swings in one fight are enough to time the recovery window once.
        if (++monSwings === 2) this.addFragment(`monster:${mon.id}:interval`);
        if (ability) this.observe(mon, ability, scouting && !survey, tracking);
        else this.addFragment(`monster:${mon.id}:attack`);
        this.ev({ t, k: 'wind', ab: ability?.id ?? null, w: timing.windupMs, ...(cast.tgt ? { tgt: cast.tgt } : {}), ...(grown && { grown }) });
        // The rear steps in front of a hunter in danger the monster is going for.
        if (party) {
          const victim = cast.tgt;
          const eligible = switchMode(victim) === 'off' ? [] : rotation.filter((r) => r !== victim && alive(r)
            && switchMode(r) === 'mutual' && freeNow(r) && hpOf(r) > hpOf(victim) && hpOf(victim) < (positions[r]!.coverBelow ?? 0));
          const ranked=preferPartyCandidate(eligible,featureFor,'cover');
          if(command==='coverHealthy'||command==='adaptive')ranked.sort((i,j)=>hpOf(j)-hpOf(i));
          const unknownMove = !!cast.ability && !this.known(`monster:${mon.id}:ability:${cast.ability.id}`);
          const guard = ranked.find((r) => willing(r, victim, unknownMove));
          if (guard !== undefined) {
            handOver(victim, guard);
            hate[victim] = hate[victim]! * (1 - H.switch.hateDrop);
            this.r.switches += 1;
            this.decide({ actor: guard, action: 'cover', source: 'party', target: victim, reasons: ['targetedPartner', 'lowHpPartner'] });
            this.ev({ t, k: 'switch', from: victim, to: guard, cover: 1 });
          }
          // Count the final target at impact, after any handovers.
        }
        assessTable(cast, false);
      }

      // ---- what lies in wait springs as soon as whoever it is after can neither dodge nor guard (A89)
      if (cast && stalks(cast.tgt) && t + H.manner.springMs < cast.landAt && bound(cast.tgt)) {
        cast.sprung = true;
        cast.landAt = t + H.manner.springMs;
        this.ev({ t, k: 'wind', ab: cast.ability!.id, w: H.manner.springMs, ...(cast.tgt ? { tgt: cast.tgt } : {}), sprung: 1 });
      }

      // ---- the attack lands
      if (cast && t >= cast.landAt) {
        const { ability, timing, nth = 1 } = cast;
        let tgt = cast.tgt;
        if (!alive(tgt)) tgt = top();
        const covered = cast.cover === tgt, held = cast.held === tgt, braced = cast.braced === tgt;
        if (reading?.source === cast) { reading = undefined; countRead('late'); }
        assessTable(cast, true);
        cast = null;
        recoverMonster(ability, timing);
        flying = ability?.manner === 'thrown';
        passing = ability?.manner === 'past' ? ability.id : null;
        // The next of several blows is on its way before this one is settled, so whatever stops it stops the rest as well (A86).
        if (ability && nth < (ability.blows ?? 1)) {
          cast = { ability, timing, startedAt: t, landAt: t + H.manner.blowGapMs, tgt, nth: nth + 1, ...(ability.manner === 'grip' && { held: tgt }) };
          this.ev({ t, k: 'wind', ab: ability.id, w: H.manner.blowGapMs, ...(tgt ? { tgt } : {}) });
        }
        /** how long this very blow could be seen coming */
        const windupMs = nth > 1 ? H.manner.blowGapMs : timing.windupMs;
        if (webDisabled && ability?.fieldEffect === 'web') {
          this.log(`${ability.nameKo}: 먼저 찔려 던지지 못함`);
          continue;
        }
        if (ability?.kind === 'packHowl') {
          called.push(ability.calls ? prepared(getMonster(ability.calls)!) : mon);
          this.log(ability.calls ? `${mon.nameKo}의 울음소리에 무언가 다가옴` : `${withParticle(mon.nameKo, '이', '가')} 무리를 부름`);
          this.ev({ t, k: 'howl' });
          continue;
        }
        if (ability?.manner === 'flight') {
          if (makesOff()) continue;
          return partsWith();
        }
        if (party) this.r.aimed[tgt === 0 ? 0 : 1]++;
        if (tgt > 0) {
          const al = allies[tgt - 1]!;
          const sd = styles[tgt]!;
          const move = `${mon.id}:${moveKey(ability)}`, wd = wayed[tgt] ? wayDefence(waysOf(tgt), wr[tgt]!, move) : NO_SHIFT;
          if (wayed[tgt] && nth === 1) wayFaced(waysOf(tgt), wr[tgt]!, move);
          const hurt = this.allyDefend(al, tgt, mon, ability, windupMs, t, {
            held,
            evade: wd.evade + wd.known + (sd.base.evade ?? 0) + (alone(tgt) ? sd.alone?.evade ?? 0 : 0) + (t < hs[tgt]!.evadeUntil ? hs[tgt]!.evadePct : 0)
              + (t < al.waitUntil ? H.wait.evadeBonus : 0),
            guard: (sd.base.guard ?? 0) + (positions[tgt]!.guardTargeted ?? 0) + wd.guard,
            parry: sd.base.parry ?? 0,
            sure: braced ? H.manner.braced : covered && sd.switchIn?.guard ? H.guardReduction : 0,
            counter: counterOf(tgt),
            taken: coverCut(tgt) * softened(tgt),
            onParry: () => { hs[tgt]!.riposte = !!sd.riposte; },
            through: (res) => cameThrough(tgt, res),
          });
          if (hurt && wayed[tgt]) wayHurt(wr[tgt]!);
          if (hurt && !al.down) flinch(tgt, ability?.swordSkill === true);
          if (al.down) hate[tgt] = 0;
          continue;
        }
        // Read with prior experience only. Even a telegraph avoided below was witnessed.
        const attack = ability ? ability.attack : mon.attack;
        const bonus = attack ? attackBonus(this.s.familiarity, attack, 'face', a.anticipation, mon.sprite) : 0;
        if (attack && nth === 1) this.s.familiarity = learnAttack(this.s.familiarity, { side: 'face', attack }, a.observation, growth, familiarityLimit, mon.sprite, mon.stats);
        const exposed = held || t < busyUntil || t < stiffUntil;
        /** it reaches where one steps to, or comes when one has stepped already */
        const astray = ability?.manner === 'wide' || (ability?.manner === 'late' && !knowsMove(ability.id)) ? H.manner.astray : 1;
        const pen = this.composurePenalty();
        const sd = styles[0]!;
        const move = `${mon.id}:${moveKey(ability)}`, wd = wayed[0] ? wayDefence(waysOf(0), wr[0]!, move) : NO_SHIFT;
        if (wayed[0] && nth === 1) wayFaced(waysOf(0), wr[0]!, move);
        /** on guard, against a move it knows to be better met than avoided: it stands its ground (A86) */
        const stands = styleId === 'guard' && isToMeet(ability?.manner) && knowsMove(ability!.id);
        // A long wind-up can be read and dodged; the longer, the easier.
        if (windupMs >= H.readMinMs && !exposed && !stands) {
          const fact = ability ? `monster:${mon.id}:ability:${ability.id}` : `monster:${mon.id}:attack`;
          const knownBonus = BALANCE.knowledge.telegraphBonus[this.known(fact) ?? 'unknown'];
          const avoid = clamp(H.telegraphAvoidBase + stance.telegraph + knownBonus + H.perPointReaction * d8(a.reaction)
            + H.readPerSec * ((windupMs - H.readMinMs) / 1000) - pen + wd.known, 0.05, 0.85);
          // Whoever knows what takes hold, and keeps light on its feet, is out of there before it closes (A86).
          const slipsOut = styleId === 'evade' && (ability?.manner === 'grip' || ability?.manner === 'past') && knowsMove(ability.id);
          if (slipsOut || this.rng.next() < avoid * astray) {
            cameThrough(0, 'dodge');
            this.ev({ t, k: 'mon', res: 'dodge', dmg: 0, ab: ability?.id ?? null, h: Math.round(this.s.hp) });
            continue;
          }
        }
        let guarded = false;
        let dmg = mon.atk * (ability?.power ?? 1) * (0.85 + this.rng.next() * 0.3);
        dmg -= plate + H.baseDef;
        dmg *= stance.taken * coverCut(0) * softened(0);
        if (!exposed) {
          const position = attack?.pattern === 'sweep' || attack?.pattern === 'spray' ? clamp(d8(awarenessRating(a)) * 0.015, 0, 0.1) : 0;
          const evade = H.evadeBase + stance.evade + H.perPointEvasion * d8(evadeRating(a)) - pen + position
            + (scouting ? H.scouting.evadeBonus : 0) + (t < waitUntil ? H.wait.evadeBonus : 0)
            + (sd.base.evade ?? 0) + (alone(0) ? sd.alone?.evade ?? 0 : 0) + (t < hs[0]!.evadeUntil ? hs[0]!.evadePct : 0) + wd.evade;
          const scale = (ability?.unblockable ? 0.5 : 1) * astray;
          // A guard style stepping in on a Switch meets the blow on its shield.
          const sure = braced ? H.manner.braced : stands || (covered && !!sd.switchIn?.guard && !ability?.unblockable) ? H.guardReduction : 0;
          // There is nothing to parry with in bare hands.
          const parryChance = this.s.bare ? 0 : clamp(H.parryBase + stance.parry + H.perPointParry * d8(parryRating(a)) - pen + (sd.base.parry ?? 0), 0, 0.5);
          // A feature changes the order of legal responses, not their success rating.
          const parryFirst = !scouting && !policy.defenseStyle && !sure && !ability?.unblockable
            && featurePreference(this.s.features, 'parry') > Math.max(0, featurePreference(this.s.features,'evade'), featurePreference(this.s.features,'guard'));
          const recordParry = () => {
            hs[0]!.riposte = !!sd.riposte;
            cameThrough(0, 'parry');
            this.ev({ t, k: 'mon', res: 'parry', dmg: 0, ab: ability?.id ?? null, h: Math.round(this.s.hp) });
          };
          if (parryFirst && this.rng.next() < parryChance) { recordParry(); continue; }
          const roll = this.rng.next();
          if (!sure && roll < clamp(evade + bonus + wd.known, 0, 0.6) * scale) {
            const again = roll >= clamp(evade + bonus, 0, 0.6) * scale;
            cameThrough(0, 'evade');
            if (again) wayNote(0, 'reread');
            else if (roll >= clamp(evade, 0, 0.6) * scale) {
              this.r.predictedEvades++;
              this.log(`${mon.nameKo}의 공격을 예측해 회피`);
            }
            this.ev({ t, k: 'mon', ...(again && { way: 'reread' as const }), res: 'evade', dmg: 0, ab: ability?.id ?? null, h: Math.round(this.s.hp) });
            continue;
          }
          if (!ability?.unblockable) {
            if (!sure && !parryFirst && this.rng.next() < parryChance) { recordParry(); continue; }
            const guardChance = H.guardBase + stance.guard + H.perPointGuard * d8(guardActionRating(a)) - pen + (sd.base.guard ?? 0) + (positions[0]!.guardTargeted ?? 0) + wd.guard;
            if (sure || this.rng.next() < clamp(guardChance, 0, 0.7)) {
              dmg *= 1 - (sure || H.guardReduction);
              guarded = true;
            }
          }
        }
        if (ability?.fieldEffect) {
          const informed = knowsMove(ability.id);
          const holdGround = informed && styleId === 'guard';
          switch (ability.fieldEffect) {
            case 'foam': if (informed && styleId === 'evade') dmg *= 0.5; break;
            case 'lure': if (!holdGround) charNext = Math.max(charNext, t + 1250); break;
            case 'web': charNext = Math.max(charNext, t + 1600); break;
            case 'snatch':
              if (!guarded && !holdGround && !pocketPicked) {
                pocketPicked = true;
                this.log('소매치기 당함 · 이 개체의 콜 보상 절반');
              }
              break;
          }
        }
        const inStartup = pending !== null;
        const counter = inStartup || (lockId !== null && t < stiffUntil);
        if (counter) dmg *= inStartup ? H.startupHitMult : counterOf(0);
        if (counter) recordExposure(Math.max(1, Math.round(dmg)));
        if (wayed[0]) stood(0, dmg, this.hpFrac);
        const dead = this.damage(dmg, mon, ability, !(ambushed && t < mon.intervalMs));
        if (guarded && !dead) cameThrough(0, 'guard');
        else wayHurt(wr[0]!);
        if (scouting) scoutRetryAt = t;
        this.ev({ t, k: 'mon', ...(inStartup && { startup: 1 as const }), res: counter ? 'counter' : guarded ? 'guard' : 'hit', dmg: Math.max(1, Math.round(dmg)), ab: ability?.id ?? null, h: Math.round(this.s.hp) });
        if (!guarded && !dead) flinch(0, ability?.swordSkill === true);
        if (dead) {
          this.ev({ t, k: 'dead' });
          return end('dead');
        }
      }
    }
    this.log(`${mon.nameKo}와의 교전이 길어져 서로 물러남`);
    this.ev({ t, k: 'reset' });
    return end('reset');
  }

  /** the character's weapon style: the chosen one, else the default for hunting alone or the party role */
  myStyle(policy: HuntingPolicy = this.policy): StyleDef {
    if (this.s.bare) return BARE_HANDS;
    const role = this.s.party?.allies.length ? this.s.party.role : null;
    return styleFor(this.s.weapon.type, policy.style, role);
  }
  myPosition(policy: HuntingPolicy = this.policy): PositionDef {
    return positionFor(policy.position, this.s.party?.role);
  }

  /** Companions knocked out earlier are back on their feet, at reduced HP. */
  raiseFallen() {
    (this.s.party?.allies ?? []).forEach((ally, j) => {
      if (this.allyHp[j]! > 0) return;
      this.allyHp[j] = Math.round(ally.maxHp * P.reviveFraction);
      this.allyRecovery[j]!.hotMs = 0;
      this.allyRecovery[j]!.hotRate = 0;
      this.ev({ t: 0, k: 'regen', i: j + 1, h: this.allyHp[j]!, gain: this.allyHp[j]!, relieved: false, potion: false });
    });
  }
  /** companions for this fight */
  allyRuns(): AllyRun[] {
    this.raiseFallen();
    return (this.s.party?.allies ?? []).map((ally, j) => ({
      a: weakenedAlly(ally, this.weariness(j)), hp: this.allyHp[j]!, down: false, next: ally.delayMs ?? 0, stiff: 0, pending: null,
      step: 0, aidAt: 0, supplies: this.allyRecovery[j]!.supplies, waitUntil: 0,
    }));
  }
  saveAllies(allies: AllyRun[]) {
    allies.forEach((al, j) => {
      this.allyHp[j] = al.down ? 0 : Math.max(1, Math.round(al.hp));
      this.allyRecovery[j]!.supplies = al.supplies;
    });
  }

  allyStrike(al: AllyRun, mon: MonsterDef, power: number, hits: number, pattern: AttackPattern, mult = 1, def = mon.def): number {
    const roll = 0.85 + this.rng.next() * 0.3;
    return hits * Math.max(1, (al.a.atk * roll * power * mult * this.affinity(mon, pattern)) / hits - def);
  }

  /**
   * A monster attack aimed at a companion: same rules as for the character, with the companion's own odds plus its
   * style and position in force now (`x`).
   */
  allyDefend(al: AllyRun, i: number, mon: MonsterDef, ability: MonsterAbility | null, windupMs: number, t: number, x: { clash: true; taken: number } | {
    clash?: false; /** the blow has hold of it already (A86) */ held: boolean; evade: number; guard: number; parry: number; /** its guard is certain to meet it: what that keeps off */ sure: number; counter: number; taken: number; onParry: () => void;
    /** it guarded, parried or got out of the blow */
    through: (res: 'guard' | 'parry' | 'evade' | 'dodge') => void;
  }) {
    const exposed = al.pending !== null || t < al.stiff;
    let dmg = (mon.atk * (ability?.power ?? 1) * (0.85 + this.rng.next() * 0.3) - (al.a.def + H.baseDef)) * x.taken;
    let res: 'hit' | 'counter' | 'evade' | 'guard' | 'dodge' | 'parry' = 'hit';
    const sure = x.clash || ability?.unblockable ? 0 : x.sure;
    if (x.clash) dmg *= BALANCE.weapon.clashDamage;
    else if (!exposed && !x.held) {
      const read = windupMs >= H.readMinMs ? al.a.read + H.readPerSec * ((windupMs - H.readMinMs) / 1000) : 0;
      const astray = ability?.manner === 'wide' ? H.manner.astray : 1;
      if (sure) {
        dmg *= 1 - sure;
        res = 'guard';
      } else if (this.rng.next() < clamp(read, 0, 0.85) * astray) res = 'dodge';
      else if (this.rng.next() < clamp(al.a.evade + x.evade, 0, 0.6) * (ability?.unblockable ? 0.5 : 1) * astray) res = 'evade';
      else if (!ability?.unblockable && this.rng.next() < clamp(al.a.parry + x.parry, 0, 0.5)) {
        res = 'parry';
        x.onParry();
      } else if (!ability?.unblockable && this.rng.next() < clamp(al.a.guard + x.guard, 0, 0.7)) {
        dmg *= 1 - H.guardReduction;
        res = 'guard';
      }
    } else if (exposed) {
      dmg *= al.pending ? H.startupHitMult : x.counter;
      res = 'counter';
    }
    const dealt = res === 'dodge' || res === 'evade' || res === 'parry' ? 0 : Math.max(1, Math.round(dmg));
    this.r.allyDamageTaken += dealt;
    this.trainRecovery(i, mon, dealt, al.hp / al.a.maxHp);
    al.hp = Math.max(0, al.hp - dealt);
    this.allyDanger(i - 1, dealt, true);
    this.ev({ t, k: 'mon', ...(al.pending && { startup: 1 as const }), res, dmg: dealt, ab: ability?.id ?? null, h: Math.round(this.s.hp), tgt: i, ah: Math.round(al.hp) });
    if (al.hp <= 0) {
      al.down = true;
      this.ev({ t, k: 'down', i });
      this.allyFell(i);
      this.log(`${subject(al.a.nameKo)} 쓰러져 물러남`);
    } else if (!x.clash && res !== 'hit' && res !== 'counter') x.through(res);
    return dealt > 0 && res !== 'guard';
  }

  /** Phase D: a companion takes its share of a blow met together (no avoidance roll: it chose to meet it). */
  allyTakes(al: AllyRun, i: number, mon: MonsterDef, ability: MonsterAbility | null, t: number, dealt: number) {
    this.r.allyDamageTaken += dealt;
    this.trainRecovery(i, mon, dealt, al.hp / al.a.maxHp);
    al.hp = Math.max(0, al.hp - dealt);
    this.allyDanger(i - 1, dealt, true);
    this.ev({ t, k: 'mon', res: 'hit', dmg: dealt, ab: ability?.id ?? null, h: Math.round(this.s.hp), tgt: i, ah: Math.round(al.hp) });
    if (al.hp <= 0) {
      al.down = true;
      this.ev({ t, k: 'down', i });
      this.allyFell(i);
      this.log(`${subject(al.a.nameKo)} 쓰러져 물러남`);
    }
  }

  /** Make for a town from wherever the character stands. */
  makeFor(town: string) {
    Object.assign(this.s, turnTo(this.area, town, this.s));
  }

  /** An automatic retreat goes to the nearest town anybody in the party knows (A44). */
  startReturn(reason: 'disengage' | 'exhausted' | 'limit' | 'worn' | 'unarmed') {
    if (this.s.phase === 'returning') return;
    delete this.s.camp;
    this.makeFor(nearestTown(this.area, this.knowsTown, this.s.walk).town);
    this.r.stopReason = reason;
    this.log(reason === 'disengage' ? '교전 중지 기준 도달 — 마을로 귀환 시작'
      : reason === 'limit' ? '긴장이 한계에 이름 — 마을로 귀환 시작'
      : reason === 'worn' ? `무기 내구도 ${this.s.weaponDurability} — 수리하러 마을로 귀환 시작`
      : reason === 'unarmed' ? '쓸 무기가 없음 — 마을로 귀환 시작' : '회복 수단 소진 — 마을로 귀환 시작');
  }

  /** What the state of its weapon tells the character to do, whatever its HP (A58): null = hunt on. */
  weaponCalls(): 'worn' | 'unarmed' | null {
    if (!this.breakable) return null;
    if (this.s.bare) return this.s.martialArts ? null : 'unarmed';
    return (this.s.weaponDurability ?? BALANCE.weapon.maxDurability) <= repairLine(this.policy) ? 'worn' : null;
  }
  /** The weapon in hand is used up. Another one is drawn from the pack, or the character is left with its bare hands (A58). */
  breakWeapon(t: number) {
    const s = this.s, old = s.carried;
    const next = this.policy.spareWeapons === false ? undefined : s.spares?.shift();
    const name = (w?: CarriedWeapon) => (w && getItem(w.itemId)?.nameKo) ?? '무기';
    if (old) this.r.broken.push({ weapon: old, next: next ? { id: next.id, itemId: next.itemId } : null });
    this.ev({ t, k: 'broke', weapon: old?.itemId ?? null, next: next?.itemId ?? null });
    this.log(`${withParticle(name(old), '이', '가')} 부서짐 · ${next ? `${withParticle(name(next), '을', '를')} 꺼내 듦` : s.martialArts ? '맨손으로 이어 싸움' : '남은 무기가 없어 맨손으로 물러남'}`);
    // What was learnt with the old weapon stays learnt, also when the next one is of another kind.
    const type = next?.stats.type;
    if (s.weaponSkill && (!type || weaponSkillFor(type) !== s.weaponSkill.id)) {
      (s.laidAside ??= {})[s.weaponSkill.id] = s.weaponSkill;
      s.weaponSkill = null;
    }
    if (!next) {
      s.weapon = { type: s.weapon.type, ...handsOf(s.martialArts?.proficiency) };
      s.bare = true;
      delete s.carried;
      delete s.weaponDurability;
      return;
    }
    s.weaponSkill ??= s.laidAside?.[weaponSkillFor(next.stats.type)] ?? next.skill;
    s.weapon = next.stats;
    s.weaponDurability = next.durability;
    s.carried = { id: next.id, itemId: next.itemId };
  }

  /** Walking past a town nobody knew: it can come into sight when it lies nearer than where the walk is going. */
  lookAround() {
    const s = this.s, walk = s.walk;
    if (!walk) return;
    for (const { town, bouts } of townsAround(this.area, walk)) {
      if (bouts >= s.returnLeft || this.knowsTown(town) || town === walk.from?.town) continue;
      if (this.rng.next() >= H.travel.discoverChance) continue;
      // A town the player named stays the destination; the new one is remembered for next time.
      this.findTown(town, 'road', !walk.named);
      if (!walk.named) this.makeFor(town);
      return;
    }
  }

  /** The gates of a town: whoever walks in knows the way from now on. */
  arrive(town: string): void {
    if (!townKnown(town, (f) => this.own(f))) this.findTown(town, 'arrival');
    this.r.arrivedAt = town;
    delete this.s.walk;
  }

  /** where a teleport crystal takes the character: the town it was walking to by name, else the nearest known one */
  crystalTown(): string {
    const walk = this.s.walk;
    return walk?.named && walk.to ? walk.to : nearestTown(this.area, this.knowsTown, walk).town;
  }

  runBout(): HuntOutcome {
    const s = this.s;
    this.tBase = 0;
    this.elapsed = 0;
    // Called back, or on the road: the camp is broken up.
    if (s.phase !== 'hunting') delete s.camp;
    // Prolonged exposure, and being out of supplies while hurt.
    this.stress(PSY.gain.perFieldBout * (1 - this.lifeBonus('cooking')), false);
    if (s.potions === 0 && this.hpFrac < 0.5) this.stress(PSY.gain.lowSupplies, false);
    const roadAmbush = () => this.area.encounterChance * H.returnAmbushFactor * clamp(1 - 0.04 * (d8(this.a.detection) + this.skillBonus(this.s.hiding)), 0.2, 1.2);
    if (s.phase === 'returning') {
      if (this.rng.next() < roadAmbush()) {
        const res = this.fight(pickSpawn(this.area, this.rng), true);
        if (res === 'dead') return 'dead';
        if (res === 'crystal') return this.teleport();
        // On a walk between towns the safety line still holds: hurt, one turns to whatever town is nearest.
        if (s.walk?.trip && (this.weaponCalls() || (this.policy.disengageAt > 0 && this.hpFrac * 100 <= this.policy.disengageAt))) {
          const near = nearestTown(this.area, this.knowsTown, s.walk);
          if (near.bouts < s.returnLeft) this.makeFor(near.town);
        }
      }
      s.returnLeft -= 1;
      if (s.walk) s.walk = walkOn(s.walk);
      if (s.returnLeft <= 0) {
        this.log('마을에 도착');
        this.arrive(s.walk?.to ?? gateTown(this.area.floor));
        return 'withdrawn';
      }
      this.lookAround();
      return 'continue';
    }

    // Whoever has settled in to rest recovers faster (A48); while still preparing, no faster than on its feet.
    const walkingOut = s.phase === 'approach';
    const restRate = s.camp?.setup === 0 ? H.rest.regenMult * selfCareMultiplier(s.attributes) : 1;
    const recover = (i: number, hp: number, max: number, rate: number) => {
      if (hp <= 0) return hp;
      const { factor } = regenerationEffect(i ? this.allyRecovery[i - 1]!.regeneration : s.familiarity.regeneration);
      const gain = Math.min(max - hp, Math.round(max * rate * restRate * factor));
      if (gain > 0) {
        if (i) this.r.allyRegeneration += gain;
        else this.r.regeneration += gain;
        this.ev({ t: 0, k: 'regen', i, h: hp + gain, gain, relieved: false, potion: false });
      }
      return hp + gain;
    };
    // A rest is time enough to help the fallen up.
    if (s.camp?.setup === 0) this.raiseFallen();
    s.hp = recover(0, s.hp, s.maxHp, H.regenPerBout);
    (s.party?.allies ?? []).forEach((al, j) => {
      this.allyHp[j] = recover(j + 1, this.allyHp[j]!, al.maxHp, P.regenPerBout);
    });
    if (walkingOut) return this.walkOut(roadAmbush());
    this.takeStock();
    if (s.phase !== 'hunting') return 'continue';
    if (s.camp) return this.campBout();
    this.r.camp.hunted++;
    // Exploration: a hunting bout sometimes maps one cell of the area (fog of war); a full map takes hours.
    const map = this.area.map;
    const cx = this.rng.int(0, map[0]!.length - 1);
    const cy = this.rng.int(0, map.length - 1);
    const focus = this.policy.engage === 'scout' ? this.policy.scoutFocus ?? 'mixed' : null;
    const mapChance = focus === 'area' ? H.scouting.surveyCellChance : focus === 'monster' ? 0
      : focus === 'mixed' ? H.scouting.cellChance : BALANCE.knowledge.cellChance;
    const survey = focus === 'area';
    const cell = cellFragment(this.area.id, cx, cy);
    const navigationBonus = survey ? abilityBonus(s.familiarity.abilityPractice, 'navigation') : 0;
    if (this.rng.next() < mapChance + navigationBonus) {
      if (survey && this.own(cell) !== 'verified') {
        const next = advanceAbility(s.familiarity.abilityPractice?.navigation, 1, 0.6,
          fieldLimits(this.area.floor).attributes * 3, fieldGrowthScale(this.area.floor, s.level));
        if (next) (s.familiarity.abilityPractice ??= {}).navigation = next;
      }
      this.passBy(cx, cy, !this.own(cell) && !this.frag.has(cell));
      this.addFragment(cell);
    } else this.passBy(cx, cy, false);
    // A quick fight leaves time in the bout for another one.
    let left = H.boutSeconds * 1000;
    this.tBase = 0;
    const named = this.quarryInSight() ?? this.chestInReach() ?? this.chiefInSight();
    for (let fights = 0; fights <= H.followUpMax; fights++) {
      // A hurt character catches their breath instead of looking for the next fight, and the player's rest line counts for
      // every fight of the bout: nobody told to rest under 90 % walks into another one at 75 % with seconds to spare (A48).
      if (fights > 0 && (left < H.followUpMinMs || this.hpFrac < H.followUpMinHp || this.partyHp() <= this.restBelow())) break;
      const found = fights === 0 ? named : undefined;
      const chance = this.area.encounterChance * (focus === 'area' ? H.scouting.surveyEncounterFactor : 1) * (fights === 0 ? 1 : Math.min(1, left / (H.boutSeconds * 1000 * H.followUpHalf)));
      if (!found && this.rng.next() >= chance) break;
      const monster = found ?? pickSpawn(this.area, this.rng);
      this.grow('searching', H.profPerEncounter, fieldGrowthScale(this.area.floor, s.level), `search:${this.area.id}`, monster);
      const res = this.fight(monster, false);
      if (this.alarm) this.leaveChest(res === 'won');
      if (found?.named?.great) this.partFromBeast(found, res === 'won');
      if (res === 'dead') return 'dead';
      if (res === 'crystal') return this.teleport();
      if (res === 'fled') return this.breakOff();
      left -= this.lastFightMs;
      this.tBase += this.lastFightMs;
      // Below the policy lines, stop looking for more this bout.
      if (this.policy.disengageAt > 0 && this.hpFrac * 100 <= this.policy.disengageAt) break;
      if (this.weaponCalls()) break;
    }
    this.heedLines();
    return 'continue';
  }

  /** The named monster the character is after, if it shows itself in this bout. Rolled apart, so other hunts keep their rolls. */
  quarryInSight(): MonsterDef | undefined {
    if (!this.s.quarry?.length) return undefined;
    const rng = new Rng(deriveSeed(this.rng.state, 0x9a55));
    // Of a great beast there is one meeting in a long while: nobody walks into it half spent (A76).
    const id = this.s.quarry.find((q) => rng.next() < BALANCE.quest.quarryChance && (!getMonster(q)?.named?.great || (this.partyHp() >= H.chief.fitHp && this.standing() >= BALANCE.world.beast.least)));
    const mon = id && getMonster(id);
    if (!mon) return undefined;
    const m = fieldMonster(this.area, mon, 0.5);
    if (!mon.named?.great) return m;
    // it is worth as much to each of many hunters as to one
    const hunters = 1 + (this.s.party?.allies.length ?? 0);
    return { ...m, xp: m.xp * hunters, col: [m.col[0] * hunters, m.col[1] * hunters] };
  }
  /** how many of the party can fight, the character included */
  private standing(): number {
    return 1 + this.allyHp.filter((hp) => hp > 0).length;
  }
  /** Whoever stood up to a great beast has had this meeting, won or lost; whoever only watched it may see it again (A76). */
  private partFromBeast(mon: MonsterDef, won: boolean) {
    if (this.shouldAvoid(mon, this.encounterPolicy(mon))) return;
    this.s.quarry = this.s.quarry?.filter((id) => id !== mon.id);
    (this.r.met ??= []).push({ id: mon.id, bout: this.bout, won });
    this.log(won ? `${withParticle(mon.nameKo, '이', '가')} 상처를 입고 물러남` : `${withParticle(mon.nameKo, '을', '를')} 물리치지 못함`);
  }

  /**
   * A leader of its kind, if the character is looking for one and fit to take it on (A63). None of a species to be spared or
   * left alone. Rolled apart: a hunt that looks for none is the hunt it always was.
   */
  chiefInSight(): MonsterDef | undefined {
    const C = H.chief;
    if (!this.policy.chiefs || !this.upForIt()) return undefined;
    const rng = new Rng(deriveSeed(this.rng.state, 0xc41ef));
    const hunters = 1 + (this.s.party?.allies.length ?? 0);
    if (rng.next() >= (hunters > 1 ? C.chance : C.chanceAlone)) return undefined;
    const kind = this.oneOf(rng, (m) => !this.unwelcome(m));
    return kind && chiefOf(this.area, kind, hunters);
  }
  /** out to fight, hale, and with a potion left if it is one to drink: only then does one look for trouble */
  upForIt(): boolean {
    const p = this.policy;
    return p.engage !== 'scout' && this.partyHp() >= H.chief.fitHp && (p.potionAt <= 0 || this.s.potions > 0);
  }
  /** a species of the ground, as often as it lives there; never one that is to be spared */
  oneOf(rng: Rng, wanted: (m: MonsterDef) => boolean = () => true): MonsterDef | undefined {
    const kinds = this.area.spawns.filter((x) => !this.s.spare?.includes(x.monsterId) && wanted(getMonster(x.monsterId)!));
    let roll = rng.next() * kinds.reduce((n, x) => n + x.weight, 0);
    const kind = kinds.find((x) => (roll -= x.weight) <= 0);
    return kind && getMonster(kind.monsterId);
  }

  /* ---- chests (A68). Without any in the state nothing is rolled or changed. */
  /** the sealed chest being opened, while what its alarm called in is fought */
  alarm?: HuntChest;
  /** Whoever comes past a chest it knows of opens it; of a sealed one it only takes note, when it is new. */
  passBy(x: number, y: number, fresh: boolean) {
    const c = this.s.chests?.find((o) => o.x === x && o.y === y), sight = this.s.sights?.find((o) => o.x === x && o.y === y);
    if (!(c || sight) || !(fresh || this.own(cellFragment(this.area.id, x, y)) || this.frag.has(cellFragment(this.area.id, x, y)))) return;
    if (sight) this.standAt(sight);
    if (!c) return;
    if (!c.sealed) this.noteChest(c, 'opened');
    else if (fresh) this.noteChest(c, 'seen');
  }
  /** Coming upon a place (A77): once for the account, and what it shows is known from then on. Nothing is rolled. */
  standAt(s: HuntSight) {
    this.s.sights = this.s.sights!.filter((o) => o !== s);
    (this.r.sights ??= []).push(s.id);
    this.ev({ t: 0, k: 'sight', id: s.id });
    this.learn(sightFragment(s.id), 1);
    if (s.view) for (let y = s.y - 1; y <= s.y + 1; y++) for (let x = s.x - 1; x <= s.x + 1; x++) if (this.area.map[y]?.[x]) this.learn(cellFragment(this.area.id, x, y), 1);
    for (const f of s.teaches ?? []) this.learn(f, BALANCE.knowledge.thresholds[factKind(f)!][0]);
    // a way that is barred is not on the ground's list, and no post tells it (A76)
    if (s.town && !this.own(townFragment(s.town)) && this.area.roads.some((r) => r.town === s.town)) this.findTown(s.town, 'sight');
  }
  noteChest(c: HuntChest, how: ChestFound['how']) {
    (this.r.chests ??= []).push({ id: c.id, how });
    this.ev({ t: how === 'lost' || c.sealed && how === 'opened' ? this.lastFightMs : 0, k: 'chest', id: c.id, how });
    if (how === 'opened') {
      this.s.chests = this.s.chests!.filter((o) => o !== c);
      for (const [itemId, n] of Object.entries(c.brings ?? {})) {
        if (itemId === 'healingPotion') this.s.potions += n;
        else if (itemId === 'teleportCrystal') this.s.crystals += n;
        else this.store(itemId, n);
      }
    } else delete c.seek;
  }
  /** Makes for the sealed chest it has set out to open; what comes at the alarm is one of the ground's own. */
  chestInReach(): MonsterDef | undefined {
    const c = this.s.chests?.find((o) => o.seek);
    if (!c || !this.upForIt()) return undefined;
    const rng = new Rng(deriveSeed(this.rng.state, 0xc4e57));
    const first = rng.next() < H.chest.reach ? this.oneOf(rng) : undefined;
    if (!first) return undefined;
    this.alarm = c;
    this.ev({ t: 0, k: 'chest', id: c.id, how: 'call' });
    this.log('봉인을 풀자 경보가 울림');
    return fieldMonster(this.area, first, rng.next());
  }
  /** Once the ring is beaten there is time to open it. Otherwise it stays shut, and trying again is a new decision. */
  leaveChest(won: boolean) {
    const c = this.alarm!;
    this.alarm = undefined;
    this.noteChest(c, won ? 'opened' : 'lost');
  }

  /**
   * The policy's lines after a fight: told to go home when hurt, or still on the way out, the character makes for a town
   * below them. Otherwise it recovers out here (A48, see `restBelow`).
   */
  heedLines() {
    const weapon = this.weaponCalls();
    if (weapon) return this.startReturn(weapon);
    const pct = this.hpFrac * 100;
    if (this.policy.disengageAt <= 0 || (this.policy.recoverIn !== 'town' && this.s.phase === 'hunting')) return;
    if (pct <= this.policy.disengageAt) this.startReturn('disengage');
    else if (this.policy.potionAt > 0 && this.s.potions === 0 && pct <= this.policy.potionAt) this.startReturn('exhausted');
  }
  /**
   * Got away from a fight. That is enough of an outing for whoever recovers in a town. Out here the next bout takes stock, as
   * after any other fight: a potion still at work may bring the character back over its rest line on the run (A48).
   */
  breakOff(): HuntOutcome {
    const weapon = this.weaponCalls();
    if (weapon) {
      this.startReturn(weapon);
      return 'continue';
    }
    if (this.policy.recoverIn !== 'town' && this.s.phase === 'hunting' && !this.atLimit()) {
      delete this.s.camp;
      return 'continue';
    }
    this.startReturn(this.atLimit() ? 'limit' : 'disengage');
    if (!this.atLimit()) this.r.stopReason = 'fled';
    return 'continue';
  }
  teleport(): HuntOutcome {
    this.r.stopReason = 'crystal';
    this.arrive(this.crystalTown());
    return 'escaped';
  }

  /**
   * One bout on the way out to a far hunting ground (A44). Whatever jumps out is met under the policy, like any encounter;
   * there is just far less of it. The hunt begins by itself on arrival.
   */
  walkOut(ambush: number): HuntOutcome {
    const s = this.s;
    if (this.rng.next() < ambush) {
      const res = this.fight(pickSpawn(this.area, this.rng), false);
      if (res === 'dead') return 'dead';
      if (res === 'crystal') return this.teleport();
      if (res === 'fled') return this.breakOff();
      this.heedLines();
      if (s.phase !== 'approach') return 'continue';
    }
    if (s.walk) s.walk = walkOn(s.walk);
    if (!s.walk?.off) {
      s.phase = 'hunting';
      delete s.walk;
      this.reachGround();
      this.log('사냥터에 도착');
    }
    return 'continue';
  }
  reachGround() {
    const id = `map:${this.area.id}:visited`;
    if (!this.own(id)) this.addFragment(id);
  }
}

/** What becomes of a character that turns towards a town from wherever it stands (A44). */
export function turnTo(
  area: HuntingAreaDef, town: string, state: Pick<HuntState, 'walk' | 'attributes'>, mark: Pick<Walk, 'named' | 'trip'> = {},
): Required<Pick<HuntState, 'phase' | 'returnLeft' | 'walk'>> {
  const bouts = boutsTo(area, town, state.walk) ?? 1;
  return { phase: 'returning', returnLeft: homeBouts(bouts, d8(awarenessRating(state.attributes))), walk: headFor(town, state.walk, mark) };
}

/** what a count has grown by since `before` was copied from it, if it has */
const grown = (count: Record<string, number>, before: Record<string, number>): Record<string, number> | undefined => {
  const more = Object.entries(count).flatMap(([id, n]) => (n > (before[id] ?? 0) ? [[id, n - (before[id] ?? 0)] as const] : []));
  return more.length ? Object.fromEntries(more) : undefined;
};

/**
 * Simulates up to `bouts` hunting bouts (BALANCE.hunting.boutSeconds each) in `area` under `policy`.
 * Pure and deterministic: same (state, area, policy, bouts, rngState) ⇒ same result.
 * Stops early on death, arrival in town after withdrawal, or crystal escape.
 */
export function simulateHunting(...hunt: Parameters<typeof huntInTurns>): HuntResult {
  const turns = huntInTurns(...hunt);
  for (;;) {
    const turn = turns.next();
    if (turn.done) return turn.value;
  }
}

/**
 * The same hunt, bout by bout: whoever drives it may let others have a turn in between (a night away is a second or more
 * of work, and a server has more than one player). Where it pauses changes nothing in the result.
 */
export function* huntInTurns(
  state: HuntState, area: HuntingAreaDef, policy: HuntingPolicy, bouts: number, rngState: number,
  opts: { traceBouts?: number; tailOnly?: boolean; /** keep the last N decisions in `decisionLog` */ decisionLog?: number;
    /** list what every bout came to */ deeds?: boolean; /** keep the bout nearest to a death */ closest?: boolean } = {},
): Generator<void, HuntResult, void> {
  const p = new Pass(state, area, policy, rngState);
  p.keepDecisions = Math.max(0, Math.floor(opts.decisionLog ?? 0));
  if (p.keepDecisions > 0) p.r.decisionLog = [];
  if (bouts > 0 && state.phase === 'hunting') p.reachGround();
  let outcome: HuntOutcome = 'continue';
  let used = 0;
  const keep = opts.traceBouts ?? 0;
  if (opts.deeds) p.r.deeds = [];
  for (; used < bouts && outcome === 'continue'; used++) {
    p.bout = used;
    const before = p.r.deeds && { ground: p.s.phase === 'hunting', kills: { ...p.r.kills }, drops: { ...p.r.drops }, cells: p.newCells };
    // Tracing only observes; it never consumes randomness, so results are identical with or without it.
    // Only build the requested tail. A terminal settlement uses its durable death/return report.
    const traced = keep > 0 && (!opts.tailOnly || used >= bouts - keep), weapon = p.s.bare ? null : p.s.weapon.type;
    p.cur = traced || opts.closest ? {
      slots: [...p.s.formation!.slots],
      i: used, phase: p.s.phase, dur: 0, h0: Math.round(p.s.hp), maxHp: p.s.maxHp, ev: [],
      ...(p.s.party?.allies.length && {
        party: p.s.party.allies.map((al, j) => ({
          key: al.key, nameKo: al.nameKo, weapon: al.weapon, role: al.role, kind: al.kind, maxHp: al.maxHp, hp: p.allyHp[j]!, style: styleFor(al.weapon, al.style, al.role).id,
          position: positionFor(al.position, al.role).id,
        })),
      }),
      me: { style: p.myStyle().id, position: p.myPosition().id },
    } : null;
    outcome = p.runBout();
    p.finishBout(outcome);
    if (outcome === 'continue') p.partWays();
    p.commitDiscoveries();
    if (before) {
      const kills = grown(p.r.kills, before.kills), drops = grown(p.r.drops, before.drops), cells = p.newCells - before.cells;
      if (before.ground || kills || drops || cells) {
        p.r.deeds!.push({ bout: used, ...(before.ground && { ground: true as const }), ...(kills && { kills }), ...(drops && { drops }), ...(cells && { cells }) });
      }
    }
    if (p.cur) {
      p.cur.ev.sort((a, b) => a.t - b.t);
      const peril = opts.closest ? closestMoment(p.cur)?.peril ?? 0 : 0;
      if (peril > (p.r.closest?.peril ?? 0)) p.r.closest = { bout: p.cur, peril, weapon };
      if (traced) p.r.trace.push(p.cur);
      if (p.r.trace.length > keep) p.r.trace.shift();
    }
    yield;
  }
  // Reaching town alive after a withdrawal or an escape is itself a relief.
  if (outcome === 'withdrawn' || outcome === 'escaped') p.stress(-PSY.relief.safeReturn, false);
  if (outcome === 'dead') {
    p.r.stopReason = 'death';
    if (p.r.deathCause) p.r.deathCause.combatMs = p.r.deathMs;
  }
  p.s.hp = Math.round(p.s.hp);
  p.noteCompanions();
  return { ...p.r, state: p.s, outcome, boutsUsed: used, rngState: p.rng.state };
}

export { weaponSkillFor };

/* ------------------------------------------------------------ companions */

/** A companion as it fights while stress makes it weaker by this much (A88): in all that its own attributes, weapon and armour came to. */
function weakenedAlly(al: HuntAlly, percent: number): HuntAlly {
  if (!percent) return al;
  const k = 1 - percent / 100, agility = al.agility === undefined ? undefined : al.agility * k;
  return {
    ...al, atk: al.atk * k, def: al.def * k, evade: al.evade * k, guard: al.guard * k, parry: al.parry * k, read: al.read * k,
    ...(al.accuracy !== undefined && { accuracy: al.accuracy * k }),
    ...(agility !== undefined && { agility, intervalMs: al.intervalMs * swingMs(1, agility) / swingMs(1, al.agility!) }),
    ...(al.mind && { mind: { ...al.mind, composure: al.mind.composure * k, judgment: al.mind.judgment * k } }),
  };
}

/** A Sword Skill as a companion uses it (timing from its own practice). */
function allySkill(def: SwordSkillDef, timing?: { startupMs: number; postMotionDelayMs: number }): HuntAllySkill {
  return {
    id: def.id, power: def.power * H.swordSkillPower, hits: def.hits, effect: def.effect,
    startupMs: timing?.startupMs ?? def.startupMs, postMotionDelayMs: timing?.postMotionDelayMs ?? def.postMotionDelayMs,
  };
}

/** Use the same recruit, loadout and opening plan as the party simulator. */
export function npcAlly(npc: NpcAdventurerDef, plan?: NpcPlan | null, career?: NpcCareer): HuntAlly {
  const build = adventurer(npc,career);
  const a = build.attributes;
  const order = plan ?? build.plan;
  return {
    key: `npc:${npc.id}`, nameKo: npc.nameKo, kind: 'npc', role: build.role, weapon: npc.weapon, level: build.level, maxHp: build.hp,
    ...(!plan && {features:build.features}),
    mind: { composure: a.composure, judgment: a.judgment, stress: career?.hunt.familiarity.psyche?.stress ?? 0, ...(build.features && { features: build.features }) },
    atk: baseDamage(build.weapon, a, build.proficiency), def: build.armorDef, accuracy: hitRating(a), agility: a.agility,
    ...(career && {weaponDurability:career.hunt.weaponDurability,regeneration:career.hunt.familiarity.regeneration}),
    intervalMs: attackIntervalMs(build.weapon, a), evade: clamp(H.evadeBase + H.perPointEvasion * d8(evadeRating(a)), 0, 0.6),
    guard: clamp(H.guardBase + H.perPointGuard * d8(guardActionRating(a)), 0, 0.7),
    parry: clamp(H.parryBase + H.perPointParry * d8(parryRating(a)), 0, 0.5),
    read: clamp(H.telegraphAvoidBase + H.perPointReaction * d8(a.reaction), 0.05, 0.85),
    skills: build.skills.map((s) => allySkill(s)), chain: order.steps, delayMs: order.delayMs, switch: 'mutual', supplies: npc.supplies,
    style: styleFor(npc.weapon, order.style, build.role).id, position: positionFor(order.position, build.role, true).id,
  };
}

/** Another player's character, built from its own hunt state and doctrine. */
export function playerAlly(key: string, nameKo: string, role: RoleId, state: HuntState, policy: HuntingPolicy): HuntAlly {
  const a = state.attributes;
  const stance = H.defenseStyle[policy.defenseStyle ?? 'balanced'];
  const unlocked = state.weaponSkill ? unlockedSwordSkills(state.weaponSkill.id, state.weaponSkill.proficiency) : [];
  const skills = unlocked.map((s) => allySkill(s, swordSkillEffect(state.familiarity, s)));
  const rotation = swordSkillRotation(policy, unlocked).map((s) => s.id);
  const chain = policy.chain?.length ? policy.chain
    : rotation.length ? [...new Set(rotation)].flatMap((id) => [id, CHAIN_BASIC]).slice(0, 6) : [CHAIN_BASIC];
  return {
    ...(state.ways?.length && { ways: state.ways }),
    ...(state.martialArts && { martial: state.martialArts.proficiency }),
    key, nameKo, kind: 'player', role, agility: a.agility, weaponDurability: state.weaponDurability, regeneration: state.familiarity.regeneration, weapon: state.weapon.type, level: state.level, maxHp: state.maxHp, hp: state.hp,
    atk: baseDamage(state.weapon, a, state.weaponSkill?.proficiency) * stance.damage, def: state.armorDef,
    intervalMs: attackIntervalMs(state.weapon, a) * stance.interval,
    evade: clamp(H.evadeBase + stance.evade + H.perPointEvasion * d8(evadeRating(a)), 0, 0.6),
    guard: clamp(H.guardBase + stance.guard + H.perPointGuard * d8(guardActionRating(a)), 0, 0.7),
    parry: state.bare ? 0 : clamp(H.parryBase + stance.parry + H.perPointParry * d8(parryRating(a)), 0, 0.5),
    read: clamp(H.telegraphAvoidBase + stance.telegraph + H.perPointReaction * d8(a.reaction), 0.05, 0.85),
    skills, chain, switch: policy.switch ?? 'mutual', supplies: 0,
    style: styleFor(state.weapon.type, policy.style, role).id, position: positionFor(policy.position, role).id,
    mind: { composure: a.composure, judgment: a.judgment, stress: state.familiarity.psyche?.stress ?? 0, ...(state.features && { features: state.features }) },
  };
}
