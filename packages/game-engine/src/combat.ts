import { monsterDefense, sidestep, type MonsterDefense } from './monsterDefense.ts';
import {
  BALANCE, DEFAULT_DIRECTIVES, MONSTERS, affinityBand, basicAttack, playerAttack, type AbilityShape, type AttackPattern, type DirectiveCategory, type MonsterDef, type NpcAdventurerDef, type Role,
  BOSS_BASICS, type BossBasicDef, type BossPatternDef, type SwordSkillDef, type WeaponStats,
} from '@aincrad/game-data';
import type { Attributes, LiveOrder, MomentId, NpcPlan, WayId } from '@aincrad/shared';
import { FIST_EVERY_MS, followingBlow, handsOf } from './martial.ts';
import { weaponImpact } from './weapon.ts';
import {
  freshWays, hasWay, noteWay, wayBlow, wayDefence, wayFaced, wayHurt, wayImpact, wayInterval, wayLinks, wayPost, waySoftened, wayStruck,
  type WayEcho, type WayReport, type WayRun,
} from './ways.ts';
import { GUARD_RULES_VERSION, guardContribution, guardReadErrMs, guardWeight } from './guardClash.ts';
import { applyImpact, bodyImpactFactor, freshPoise, IMPACT_RULES_VERSION, phaseFactor, poiseProfile, skillImpactOf, weaponImpactOf, type PoiseState } from './impact.ts';
import { angDiff, angleTo, dist, escapePoint, inArea, type Area, type Vec } from './geometry.ts';
import { bodyRadius, choosePlace, freeSpotNear, freeStep, giveWayChance, overlaps, reachTo, rethinkTicks, ringJudgement, settleStep, strikeBlocker, swingRoom, WITHDRAW_RULES_VERSION, withdrawWaypoint } from './occupancy.ts';
import { afterImpact, asTimingPolicyFlow as asTimingPolicy, FLOW_RULES_VERSION, OCCUPANCY_RULES_VERSION, waitingFor, holding, motionTick, outTick, separateBodies, skillStartRange, startMotion, timeTechnique, type FlowState } from './combatFlow.ts';
import { adventurer } from './adventurers.ts';
import type { NpcCareer } from './npcCareer.ts';
import { Rng, deriveSeed } from './rng.ts';
import { type combatBonuses, learnRegeneration, regenerationEffect, type FamiliarityStat } from './familiarity.ts';
import { challengeFor, fieldGrowthScale, fieldLimits } from './practice.ts';
import { atLeast, type Confidence } from './knowledge.ts';
import { attackIntervalMs, baseDamage } from './hunting.ts';
import { evadeRating, parryRating, guardActionRating } from './statusRules.ts';
import { strainPercent, weakened } from './restRules.ts';
import { stressOf } from './psyche.ts';
import {
  allyBossTick, bossAllyDecide, bossApproach, bossHitRules, bossPatternAbility, chooseBossAction, isBossUnit, perceiveBossTelegraph,
  engagementValue, reservingSkill, resolveBossPattern, BOSS_RULES_VERSION, type BossPlan, type BossUnitState, type Cue, type ParryPlan,
  recoveryOpening, heavyParryRating, parryWindowMs, weaponParry, bossState,
} from './bossCombat.ts';
import { allyAttention } from './coordination.ts';
import { frontCommit, frontMakeWay, frontTick, frontWant, lungeOnPlace, SPATIAL_RULES_VERSION, sweepRole } from './front.ts';
import { addAttention, attentionTarget, attentionTick, commitAttention, endSweep, sweepTick, SWEEP_RULES_VERSION, trajectoryFor, trajectoryMs, vulnerable, type SweepDefense, type SweepRun } from './sweep.ts';
import type { TrajectoryView } from './trajectory.ts';
import { CALIBRATION_RULES_VERSION, noteBlow } from './calibration.ts';
import { cohesionTick, moraleOf, nerveOf, orderTaken, paceOf, type CohesionState } from './cohesion.ts';
import { fleeFactor, routTick } from './rout.ts';
import { goesForLast, holdsForLast, noteOwnBlow, strikesForLast } from './lastAttack.ts';
import { boundTick, boundToward, fling, flightTick, huntTick, hunting, preyCaught, preyScore, wallEscape } from './bossLeap.ts';
import { actualInterference, ASSAULT_RULES_VERSION, assaultTick, considerAssault, pickSkill, prepare, seenOpening, strikeLast, type AssaultAct, type ReleaseWhy } from './assault.ts';
import {
  OPERATION_RULES_VERSION, applyOrder, hasOperation, initOperation, intentFor, updateOperation, type OperationEvent, type OperationInit,
  type OperationState,
} from './raidOperation.ts';

/**
 * Tactical party combat (M4). Pure and deterministic: the same init and the same ordered command log always give
 * the same event stream (replay = init + commands + rulesVersion). Players never control actions; the utility AI
 * acts on directives only. One tick = BALANCE.combat.tickMs.
 */
/**
 * combat-0.2: techniques carry their own power and pattern, each hit is reduced by defence separately, monsters take
 * more or less damage by pattern (affinity), and a hit during a technique's startup breaks it off. Battles stored under
 * combat-0.1 keep replaying with the 0.1 rules (see `Sim.v2`).
 * combat-0.4 snapshots include mastery in attack and skill timings. Older battles keep the level modifier.
 */
// 0.8 pairs reciprocal impacts before either action can cancel the other.
export const COMBAT_RULES_VERSION = 'combat-0.8';

const C = BALANCE.combat;
const H = BALANCE.hunting;
const TICK = C.tickMs;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const d8 = (v: number) => v - BALANCE.creation.baseAttribute;

export type { Area, Vec } from './geometry.ts';
export { inArea } from './geometry.ts';
export type Tactics = Record<DirectiveCategory, string>;

export interface CombatSkill {
  /** Frozen on new battles. Old snapshots have no secondary effect. */
  effect?: SwordSkillDef['effect'];
  id: string; nameKo: string; power: number; startupMs: number; postMs: number;
  /** combat-0.2 */
  hits?: number;
  pattern?: AttackPattern;
}
export interface CombatAbility {
  swordSkill?: boolean;
  id: string;
  nameKo: string;
  chance: number;
  power: number;
  telegraphed: boolean;
  unblockable: boolean;
  shape: AbilityShape | null;
  /** monster id joined to the fight (once per caster) */
  summon?: string;
}

/** A boss phase: triggers once when HP first falls to `atHp` (see BossPhaseDef). */
export interface CombatPhase {
  id: string;
  atHp: number;
  abilities?: CombatAbility[];
  intervalMult?: number;
  atkMult?: number;
  /** gates (combat-1.9 raid waves): where they come in, as fractions of the room; without them, along the inner wall */
  summon?: { key: string; count: number; gates?: { x: number; y: number }[] };
}

/** What a fighter's weapon makes of it: everything that changes when another one, or none, is in its hand. */
export interface Hand {
  weaponId?: string;
  weaponDurability?: number;
  weaponType?: WeaponStats['type'];
  weaponMastery?: number;
  /** no weapon at all: fists, and nothing an item would give */
  bare?: boolean;
  atk: number;
  intervalMs: number;
  reach: number;
  parry: number;
  pattern?: AttackPattern;
  skills: CombatSkill[];
  npcPlan?: NpcPlan;
}

export interface CombatantInit {
  /** ways of fighting, frozen at entry (A67); absent for companions, monsters and whoever has none */
  ways?: readonly WayId[];
  /** proficiency of martial arts, frozen at entry (A69); absent for whoever has not learnt them */
  martial?: number;
  weaponId?: string;
  weaponDurability?: number;
  bare?: boolean;
  /**
   * What it fights on with when its weapon breaks (A58): the spares in its pack in order, bare hands last. Frozen at entry; absent
   * for companions and in battles begun before weapons broke, where a worn-out weapon only strikes more weakly.
   */
  hands?: Hand[];
  /** Optional for old replays. Timing starts at first contact, never during approach. */
  npcPlan?: NpcPlan;
  id: string;
  side: 'ally' | 'enemy';
  kind: 'player' | 'npc' | 'monster';
  role: Role | null;
  nameKo: string;
  partyId: string | null;
  accountId: string | null;
  characterId: string | null;
  monsterId: string | null;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  intervalMs: number;
  reach: number;
  speed: number;
  evade: number;
  sidestepProfile?: MonsterDefense;
  parry: number;
  guard: number;
  /** chance to read a telegraph and get out of the way */
  read: number;
  skills: CombatSkill[];
  potions: number;
  supplies: number;
  /** Personal policy (HP fraction) and carried stock, frozen at entry. Absent if disabled or prohibited. */
  crystal?: { at: number; count: number };
  /** HP fraction at which this combatant leaves the field (its own safety line) */
  retreatAt: number;
  /** this player chose to go for the Last Attack (lastAttack.ts) */
  seeksLast?: boolean;
  abilities: CombatAbility[];
  pos: Vec;
  phases?: CombatPhase[];
  /** combat-0.2: the basic attack's pattern (allies) */
  pattern?: AttackPattern;
  regeneration?: FamiliarityStat;
  regenChallenge?: number;
  /** Frozen at entry so a replay never consults the current inventory. */
  weaponType?: WeaponStats['type'];
  /** combat-1.8: weapon proficiency normalised (0 novice … 1 master), frozen at launch; only the handling margin uses it */
  weaponMastery?: number;
  /** combat-0.2: damage taken by pattern (monsters) */
  affinity?: Partial<Record<AttackPattern, number>>;
  /** Frozen at entry (allies). Read only by combat-1.0 perception, timing and cooperative parry. */
  attributes?: Attributes;
  /** combat-1.0: a boss's authored attack patterns (server-only data frozen into the battle) */
  patterns?: BossPatternDef[];
  /** Frozen on new floor bosses. Pre-existing encounters retain their original finish rules. */
  requiresSkillFinish?: boolean;
  /** combat-1.9: a raid boss's wide basic swing (server-only data frozen into the battle) */
  bossBasic?: CombatAbility & { gapMs: [number, number] };
}

export interface CombatInit {
  /** Snapshot the landing shockwave and Sentinel cleave rules for new Floor 1 raids.
   * Missing on earlier recordings, whose event stream and RNG order must stay intact. */
  floorOneRevision?: 2;
  /** 2: fear alone never spends a crystal; only a wounded fighter leaves by one (absent: battles stored before) */
  crystalRevision?: 2;
  /** Omitted from historical snapshots. */
  growthVersion?: 2;
  bonuses?: Record<string, ReturnType<typeof combatBonuses>>;
  /** combat-1.9: each party's leader (unit id); without it, the member best able to command leads */
  partyLeaders?: Record<string, string>;
  /** parties that are the people of a town and no player's (A64): what they are called, by party id */
  companies?: Record<string, string>;
  floor?: number;
  rulesVersion: string;
  seed: number;
  field: { w: number; h: number };
  maxTicks: number;
  combatants: CombatantInit[];
  /** per party id */
  tactics: Record<string, Tactics>;
  /** commander knowledge that changes execution (opening margins, telegraph reads) */
  knowledge: Record<string, Confidence>;
  /** monster defs needed for summons */
  summons: Record<string, CombatantInit>;
  /** Raid Operation plan frozen at launch (rules combat-0.9 and later; absent = legacy behaviour) */
  operation?: OperationInit;
  /** combat-1.0: prepared boss directives (cooperative parry / counter / reserve assignments, spacing, fallback) */
  bossPlan?: BossPlan;
  /**
   * Laboratory instrument (raid lab and tests only; never set by a server battle): scripted behaviour for controlled
   * experiments. Allies: 'hold' stands still and never acts; 'evade' always gets out of a perceived attack; 'guard'
   * always guards it; 'clash' always meets it with a Sword Skill (its own perception and timing). Boss: the authored
   * patterns it uses, in order, each time it attacks; `still` never walks; `noBasic` never uses its basic attack.
   */
  lab?: {
    /** `exposed` (combat-1.9 calibration): stands still, makes no defence, starts its scripted technique (`strikes`) */
    allies?: Record<string, 'hold' | 'evade' | 'guard' | 'clash' | 'exposed'>;
    boss?: { patterns?: string[]; still?: boolean; noBasic?: boolean; dummy?: boolean };
    /** a scripted Sword Skill on the boss at a tick (the first ready technique), for window timing experiments */
    strikes?: { u: string; atTick: number }[];
    /**
     * combat-1.8 ablations (raid lab experiment H): `prepare: false` no technique is prepared ahead of an opening
     * (no anticipation of a defender's clash); `reserve: false` the space others hold is ignored when choosing and
     * committing (the actual geometry is still resolved at impact)
     */
    assault?: { prepare?: boolean; reserve?: boolean };
    /**
     * combat-1.9 laboratory profiles: raid regeneration (fraction of max HP per second, free and relieved), potions
     * (heal fraction, length), and `contacts: true` to keep every heavy-swing contact's damage breakdown in
     * `state.contactLog`
     */
    regen?: { free: number; relieved: number };
    potion?: { healFraction: number; durationMs: number };
    contacts?: boolean;
    /** combat-1.9 ablation: `false` fighters ignore correlated exposure when choosing where to stand */
    exposure?: boolean;
  };
}

/** A directive change (every rules version). `kind` is absent in stored legacy commands. */
export interface DirectiveCommand {
  kind?: 'directive';
  atTick: number;
  seq: number;
  issuerAccountId: string;
  scope: { kind: 'party'; partyId: string } | { kind: 'raid' };
  category: DirectiveCategory;
  directiveId: string;
}

/** A live positioning/mission order to one party (combat-0.9 with an operation plan). */
export interface OrderCommand {
  kind: 'order';
  atTick: number;
  seq: number;
  issuerAccountId: string;
  /** who gave it: the raid commander or the party's own leader */
  issuerRole: 'raid' | 'party';
  partyId: string;
  order: LiveOrder;
  requestId: string;
}

export type Command = DirectiveCommand | OrderCommand;
export const isOrder = (c: Command): c is OrderCommand => c.kind === 'order';

export type ActKind = 'attack' | 'skill' | 'heal' | 'potion' | 'ability' | 'taunt' | 'parry';
export interface Act {
  pattern?: AttackPattern;
  kind: ActKind;
  /** combat-0.9: a taunt reaches only the enemies of the party's mission */
  pool?: string[];
  phase: 'prep' | 'recover';
  until: number;
  target: string | null;
  skill?: CombatSkill;
  /** Actual contact time, used to connect a second hit during recovery. */
  struckAt?: number;
  ability?: CombatAbility;
  area?: Area;
  /** combat-1.0: the boss pattern being executed, its instance number and (leap) the landing target */
  boss?: BossPatternDef;
  instance?: number;
  /** combat-1.7: the weapon's path and the contacts resolved so far */
  sweep?: SweepRun;
  /** combat-1.8: a Sword Skill's preparation, armed holding and commitment, and the space it reserves */
  assault?: AssaultAct;
}

export interface UnitStats {
  /** how often its ways of fighting had their moment (A67) */
  ways?: WayReport;
  dmgDealt: number;
  dmgTaken: number;
  healed: number;
  kills: number;
  potionsUsed: number;
  crystalsUsed?: number;
  suppliesUsed: number;
  skillsUsed: number;
  /** Sword Skills broken off during startup (combat-0.2) */
  skillsCut?: number;
  switches: number;
  dodges: number;
  hitByTelegraph: number;
  counterHitsTaken: number;
  guarded: number;
  /** combat-1.0 contribution records (R6): cooperative parry, mitigation, counters */
  parryAttempts?: number;
  parrySuccesses?: number;
  impactMitigated?: number;
  /** combat-1.4: defensive clashes joined, met successfully, and blows allies met for this member */
  guardJoins?: number;
  guardSuccesses?: number;
  guardedByAllies?: number;
  counterWindows?: number;
  counterAttempts?: number;
  /** combat-1.8 assault records: preparations (anticipated ones), commitments, given up / lapsed / broken, ticks */
  assaultPrepared?: number;
  assaultAnticipated?: number;
  assaultCommits?: number;
  assaultCancels?: number;
  assaultLapses?: number;
  assaultCuts?: number;
  preparedBeforeWindow?: number;
  preMotionTicks?: number;
  armedTicks?: number;
  /** ticks an opening was seen but the technique's space was taken; conflicts by kind; narrower technique chosen */
  /** combat-1.8: ticks an armed technique waited for its space; decisions not to begin one for want of room */
  spaceWaitTicks?: number;
  roomDenied?: number;
  /** combat-1.9: times a front defender handed over before the next heavy blow */
  rotations?: number;
  /** combat-1.9: times it fell back below its retreat line to recover instead of leaving */
  fallbacks?: number;
  /** combat-1.9: times it ran from the fight against its orders; boss landings that caught it (rout.ts, bossLeap.ts) */
  deserted?: number;
  crashed?: number;
  /** combat-1.9: its leader's reposition calls it acted on / let pass */
  callsHeeded?: number;
  /** combat-1.9: boss blows that knocked it back */
  knocked?: number;
  /** combat-1.9: nerve checks after a teammate fell */
  nerveHeld?: number;
  nerveBroke?: number;
  callsIgnored?: number;
  /** combat-1.8: armed ticks by what it was waiting for; techniques given up by reason and by why they were prepared */
  armedHeld?: Record<string, number>;
  releasedBy?: Record<string, number>;
  conflicts?: Record<string, number>;
  altSkills?: number;
  /** strikes stopped at impact by a body or a blade actually in the way */
  interference?: number;
  /** metres of lunge actually covered */
  lungeM?: number;
  /** square metres of weapon corridor committed (space-time cost of its techniques) */
  spaceM2?: number;
  /** damage taken while preparing or armed, executing, and in post-motion */
  takenPrep?: number;
  takenExec?: number;
  takenPost?: number;
  staggerCounters?: number;
  /** successful parries whose deflection opened a window that a counter turned into a major stagger */
  staggerAssists?: number;
  evadeDecisions?: number;
  /** combat-1.7: Sword Skill clashes against trajectory attacks (attempts and results), windows opened, hits inside them */
  clashAttempts?: number;
  clashFull?: number;
  clashPartial?: number;
  clashFailed?: number;
  vulnOpened?: number;
  vulnHits?: number;
  vulnDamage?: number;
  /** combat-1.1 flow: places given up after a technique, ready techniques held to fit a chain, chains fitted */
  yields?: number;
  chainHolds?: number;
  chainFits?: number;
  /** combat-1.1: Sword Skills started from beyond weapon reach (authored lunge) */
  lunges?: number;
  /** combat-1.1: timeline steps adapted to a ready technique */
  planDeviations?: number;
  /** combat-1.2 occupancy: lunges stopped by a body, strikes stopped by a body on the line, ticks unable to move,
   *  places taken (arrivals: turnover), ticks spent waiting for a place, places given to a better-placed ally,
   *  new places sought after being blocked, steps aside for a passing ally */
  rethinks?: number;
  madeWay?: number;
  lungesBlocked?: number;
  /** combat-1.3: impact delivered to enemy poise (after pile-up falloff), and poise broken */
  impactDealt?: number;
  poiseBreaks?: number;
  obstructed?: number;
  blockedTicks?: number;
  placeChanges?: number;
  waitTicks?: number;
  gaveWay?: number;
  lineBlocked?: number;
  /** combat-1.6: new places chosen at a boss, by reason (front.ts), and targets changed */
  replans?: Record<string, number>;
  targetSwitches?: number;
  /** combat-1.6: looked for an attack place at a boss and found none (it keeps waiting where it is) */
  frontDenied?: number;
}

export interface Unit extends CombatantInit {
  wayRun?: WayRun;
  /** the tick from which fist or foot can follow a technique again (A69) */
  fistAt?: number;
  echoes?: WayEcho[];
  crystalUntil?: number;
  /** weapons it has broken in this battle, by inventory id */
  brokenWeapons?: string[];
  sunder?: { pct: number; until: number };
  sidestep?: { pct: number; until: number };
  wounds?: { by: string; skill: string; start: number; duration: number; damage: number; paid: number }[];
  planStep?: number;
  focus?: { id: string; until: number };
  relievedUntil?: number;
  naturalCarry?: number;
  boost?: { source: string; amount: number; elapsed: number; /** combat-1.9: its length (ticks) when not the hunting default */ ticks?: number };
  facing: number;
  state: 'active' | 'withdrawing' | 'withdrawn' | 'down';
  act: Act | null;
  nextAttack: number;
  skillReady: Record<string, number>;
  healReady: number;
  tauntReady: number;
  threat: Record<string, number>;
  dodgeTo: Vec | null;
  /** stays out of a telegraphed area until it resolves */
  holdUntil: number;
  /** the caster whose telegraph this unit is getting away from */
  dodging: string | null;
  staggerUntil: number;
  swings: number;
  summoned: boolean;
  lastHitBy: string | null;
  /** what it had left when the last blow fell, for the record of its end; no rule reads it */
  hpAtFall?: number;
  /** boss phases already triggered */
  phaseCount: number;
  stats: UnitStats;
  /** combat-1.0 */
  boss?: BossUnitState;
  cue?: Cue;
  parryPlan?: ParryPlan;
  /** holding a Sword Skill for the counter of this signature instance */
  reserve?: number;
  /** combat-1.1: authoritative technique movement, stepping out, holding for a chain */
  flow?: FlowState;
  /** combat-1.4: the enemy's visible rhythm (enemies only): when its last wind-up began, recent periods, wind-up length */
  rhythm?: { lastPrep: number; periods: number[]; prepTicks: number; call?: { key: string; at: number; by: string } };
  /** combat-1.3: impact absorbed by an enemy's poise (enemies only) */
  poise?: PoiseState;
  counterCue?: { inst: number; caster: string; readyAt: number };
  /** combat-1.7: a defender's prepared answer to a trajectory attack (clash or guard) */
  sweepDefense?: SweepDefense;
  /** combat-1.7 (bosses): attention per ally, and whom it is committed to */
  attention?: Record<string, number>;
  attnTarget?: string;
}

export type CombatOutcome = 'won' | 'lost' | 'withdrawn' | 'timeout';
export type ParryResult = 'success' | 'mistimed' | 'outOfReach' | 'outOfArea' | 'facing' | 'weapon' | 'disrupted' | 'abort';

export type CombatEvent =
  | { t: number; k: 'prep'; u: string; pattern?: AttackPattern; act: ActKind; target: string | null; skill?: string; until: number; /** combat-1.8: a held preparation (`until` ends its pre-motion, not at an impact) */ held?: true }
  | { t: number; k: 'telegraph'; u: string; ability: string; area: Area; until: number; traj?: TrajectoryView }
  | { t: number; k: 'hit'; dot?: boolean; u: string; target: string; dmg: number; res: 'hit' | 'counter' | 'guard' | 'punish' | 'clash' | 'deflect' | 'met'; /** the way of fighting whose moment this was (A67) */ way?: MomentId; skill?: string; ability?: string; at?: number; order?: number; vuln?: boolean }
  /** combat-1.7: a defender meeting a trajectory attack with a Sword Skill (its own result; ratio and error server-side) */
  | { t: number; k: 'clash'; u: string; target: string; inst: number; res: 'full' | 'partial' | 'failed'; at: number; errMs: number; ratio: number }
  /** combat-1.7: a decisive clash stopped the swing at path progress p (fractional tick `at`) */
  | { t: number; k: 'sweepStop'; u: string; inst: number; at: number; p: number }
  | { t: number; k: 'sweepEnd'; u: string; inst: number; contacts: number; full: number; spent: number }
  /** combat-1.7: the counter vulnerability opened (or refused in its refractory period); `steady` when it ends */
  | { t: number; k: 'vulnerable'; u: string; res: 'open' | 'refractory'; until?: number; openers: string[] }
  | { t: number; k: 'steady'; u: string }
  /** combat-1.8: a prepared Sword Skill is held ready (its pre-motion completed) */
  | { t: number; k: 'arm'; u: string; skill: string; target: string }
  /** combat-1.8: the prepared technique is committed (lunge and execution); `until` is its impact */
  | { t: number; k: 'commit'; u: string; skill: string; target: string; until: number }
  /** combat-1.8: an uncommitted technique given up, lapsed or broken by a blow */
  | { t: number; k: 'release'; u: string; skill: string; why: ReleaseWhy }
  /** combat-1.7: the boss turned its attention to another fighter */
  | { t: number; k: 'attention'; u: string; target: string }
  /** a Sword Skill broken off by a hit during its startup (combat-0.2) */
  | { t: number; k: 'cut'; u: string; skill: string; nameKo?: string }
  | { t: number; k: 'avoid'; u: string; target: string; res: 'evade' | 'parry' | 'dodge' | 'miss' | 'blocked' }
  | { t: number; k: 'recover'; u: string; until: number }
  /** combat-1.0 bosses: `flinch` (poise) or `major` (counter after a cooperative parry) */
  | { t: number; k: 'stagger'; u: string; until: number; kind?: 'flinch' | 'major' | 'counter' }
  /** combat-1.0: cooperative parry and counter (contribution records) */
  | { t: number; k: 'parryCall'; u: string; target: string }
  | { t: number; k: 'parry'; u: string; target: string; inst: number; res: ParryResult; contribution?: number; errMs?: number }
  | { t: number; k: 'guardJoin'; u: string; target: string; res: 'success' | 'late' | 'outOfReach' | 'blocked' | 'weapon' | 'disrupted'; contribution?: number; errMs?: number }
  | { t: number; k: 'guardCall'; u: string; target: string }
  | { t: number; k: 'guardClash'; u: string; target: string; res: 'full' | 'partial' | 'failed'; participants: string[]; mitigated: number }
  | { t: number; k: 'parryResolve'; u: string; ability: string; inst: number; res: 'full' | 'partial' | 'failed' | 'none'; participants: number; mitigated: number }
  | { t: number; k: 'counterWindow'; u: string; inst: number; until: number }
  | { t: number; k: 'counter'; u: string; target: string; inst: number; res: 'stagger' | 'late'; openers?: string[] }
  | { t: number; k: 'leap'; u: string; x: number; y: number; impact?: { x:number; y:number; radius:number } }
  | { t: number; k: 'switch'; u: string; partner: string; target: string; dmg: number }
  | { t: number; k: 'heal'; u: string; target: string; amount: number; overMs?: number }
  /** a fighter's weapon broke (A58); `spare`: it has drawn another one, otherwise it is left with its bare hands */
  | { t: number; k: 'broke'; u: string; spare: boolean }
  | { t: number; k: 'potion'; u: string; amount: number; overMs?: number }
  | { t: number; k: 'taunt'; u: string }
  | { t: number; k: 'dodgeStart'; u: string }
  | { t: number; k: 'down'; u: string; by: string | null; skill?: string }
  | { t: number; k: 'withdraw'; u: string }
  | { t: number; k: 'crystal'; u: string; until: number; reason: 'hp' | 'danger' | 'morale' }
  | { t: number; k: 'teleport'; u: string }
  | { t: number; k: 'withdrawn'; u: string }
  | { t: number; k: 'summon'; u: string; unit: string }
  | { t: number; k: 'phase'; u: string; phase: string }
  /** combat-1.9: a member below its safety line fell back out of reach to recover */
  | { t: number; k: 'fallback'; u: string }
  /** combat-1.9: a teammate (`cause`) fell; this member's nerve held, or it was shaken or panicked (cohesion.ts) */
  | { t: number; k: 'nerve'; u: string; res: 'held' | 'shaken' | 'panicked'; cause: string }
  /** combat-1.9: a boss's blow knocked this member back `m` metres and rocked it for `ms` */
  | { t: number; k: 'knock'; u: string; by: string; m: number; ms: number;
      /** combat-1.9: where it was thrown from and to, its time in the air (ms, 0: a push) and whether a wall stopped it */
      x?: number; y?: number; tx?: number; ty?: number; air?: number; wall?: boolean; /** the field's edge cut it short */ cut?: boolean }
  /** combat-1.9: a defender bracing against a raid boss hunting a runner (bossLeap.ts braceAgainst) */
  | { t: number; k: 'brace'; u: string; target: string; prey: string }
  /** combat-1.9: a thrown fighter crashing down (bossLeap.ts flightTick) */
  | { t: number; k: 'fall'; u: string; by: string; dmg: number }
  /** combat-1.9: a raid boss bounding through a fighter that did not meet it properly (bossLeap.ts) */
  | { t: number; k: 'trample'; u: string; target: string; dmg: number }
  | { t: number; k: 'shockwave'; u: string; target: string; dmg: number }
  /** combat-1.9: an NPC ignored its orders and ran from the fight (`hp`: its HP fraction, rounded to 0.01) (rout.ts) */
  | { t: number; k: 'desert'; u: string; hp: number }
  /** combat-1.9: a party leader asked the raid commander to be relieved, and the commander's answer (`by`: the party sent in) */
  | { t: number; k: 'relief'; party: string; res: 'request' | 'granted' | 'refused'; by?: string; strain: number }
  /** combat-1.9: a refused party defied the commander and left the boss (its formation broke) */
  | { t: number; k: 'rout'; party: string }
  /** combat-1.9: a raid boss bounds from (x, y) to (tx, ty) over `ms`; `held`: the defender whose line stopped it short;
   * `crash`: allies it landed among (bossLeap.ts) */
  | { t: number; k: 'bound'; u: string; x: number; y: number; tx: number; ty: number; ms: number; held?: string; crash?: number; radius?:number }
  | { t: number; k: 'tactic'; party: string; category: DirectiveCategory; directive: string; applyAt: number }
  | { t: number; k: 'tacticApplied'; party: string; category: DirectiveCategory; directive: string }
  | { t: number; k: 'end'; outcome: CombatOutcome }
  | OperationEvent;

/** Compact per-tick snapshot: [id, x×10, y×10, hp, phase, facing×100] */
export type FrameUnit = [string, number, number, number, Phase, number];
export type Phase = 'idle' | 'move' | 'prep' | 'recover' | 'dodge' | 'withdrawing' | 'withdrawn' | 'down';
export interface Frame { t: number; u: FrameUnit[] }

export interface CombatState {
  /** combat-1.9: party morale, leaders' calls and the movement random stream (cohesion.ts) */
  cohesion?: CohesionState;
  tick: number;
  rng: number;
  units: Unit[];
  tactics: Record<string, Tactics>;
  pending: { applyAt: number; party: string; category: DirectiveCategory; directive: string }[];
  outcome: CombatOutcome | null;
  observations: Record<string, number>;
  summonSeq: number;
  /** combat-0.9: mission runtime (absent for legacy battles) */
  op?: OperationState;
  /** combat-1.9 laboratory (`lab.contacts`): every heavy-swing contact with its damage breakdown */
  contactLog?: ContactBreakdown[];
}

/** One contact of a directional attack, as the damage calibration laboratory reads it. */
export interface ContactBreakdown {
  t: number; inst: number; pattern: string; heavy: boolean; u: string; role: string | null; weapon: string | null;
  order: number; res: string; ratio?: number;
  /** damage after momentum (base), momentum multiplier, defence multiplier, armour taken off, final damage */
  base: number; momentum: number; mitig: number; armor: number; dmg: number;
  hpBefore: number; maxHp: number;
}

/* ------------------------------------------------------------ combatant builders */

export interface PlayerCombatInput {
  weaponId?: string;
  weaponDurability?: number;
  regeneration?: FamiliarityStat;
  id: string;
  nameKo: string;
  role: Role;
  partyId: string;
  accountId: string;
  characterId: string;
  level: number;
  hp: number;
  maxHp: number;
  attributes: Attributes;
  /** stress it comes with: it is weaker in everything for as long as the battle lasts (A88) */
  stress?: number;
  weapon: WeaponStats;
  proficiency?: number;
  armorDef: number;
  swordSkills: SwordSkillDef[];
  /** the character's own timeline (battleTechniques); absent = no fixed order */
  plan?: NpcPlan;
  /** other weapons in its pack, in the order it would draw them; given (also empty), its weapons can break (A58) */
  spares?: Pick<PlayerCombatInput, 'weapon' | 'weaponId' | 'weaponDurability' | 'proficiency' | 'swordSkills' | 'plan'>[];
  seeksLast?: boolean;
  ways?: readonly WayId[];
  /** proficiency of martial arts, if they are in a slot (A69) */
  martial?: number;
  potions: number;
  crystal?: CombatantInit['crystal'];
  retreatAt: number;
}

/** `snapshot`: freeze the attributes into the init (combat-1.0 only, so older rules versions stay byte-identical). */
export function playerCombatant(p: PlayerCombatInput, pos: Vec, opts: { snapshot?: boolean; techniqueEffects?: boolean } = {}): CombatantInit {
  const tired = strainPercent(p.stress ?? 0), might = 1 - tired / 100, a = weakened(p.attributes, tired);
  const parry = clamp(H.parryBase + H.perPointParry * d8(parryRating(a)), 0, 0.4);
  const masteryOf = (proficiency?: number) => opts.snapshot && proficiency !== undefined ? { weaponMastery: clamp(proficiency / BALANCE.combat.assault.masteryAt, 0, 1) } : {};
  const { bareHands } = BALANCE.weapon;
  const hands: Hand[] | undefined = p.spares && [
    ...p.spares.map((s): Hand => ({
      weaponId: s.weaponId, weaponDurability: s.weaponDurability, weaponType: s.weapon.type, ...masteryOf(s.proficiency),
      atk: baseDamage(s.weapon, a, s.proficiency) * might, intervalMs: attackIntervalMs(s.weapon, a), reach: C.reach[s.weapon.type], parry,
      pattern: playerAttack(s.weapon.type).pattern, skills: s.swordSkills.map((x) => combatSkill(s.weapon.type, x, opts.techniqueEffects)),
      ...(s.plan && { npcPlan: s.plan }),
    })),
    { bare: true, atk: baseDamage({ type: p.weapon.type, ...handsOf(p.martial) }, a) * might, intervalMs: attackIntervalMs({ type: p.weapon.type, ...handsOf(p.martial) }, a),
      reach: bareHands.reach, parry: 0, pattern: 'strike', skills: [], ...masteryOf(0) },
  ];
  return {
    ...(hands && { hands }),
    id: p.id, side: 'ally', kind: 'player', role: p.role, nameKo: p.nameKo, partyId: p.partyId, accountId: p.accountId,
    weaponId: p.weaponId, weaponDurability: p.weaponDurability,
    characterId: p.characterId, monsterId: null, level: p.level, hp: p.hp, maxHp: p.maxHp,
    atk: baseDamage(p.weapon, a, p.proficiency) * might, def: p.armorDef * might + H.baseDef,
    intervalMs: attackIntervalMs(p.weapon, a), reach: C.reach[p.weapon.type], speed: C.speed.player * clamp(1 + 0.02 * d8(a.agility), 0.8, 1.3),
    evade: clamp(H.evadeBase + H.perPointEvasion * d8(evadeRating(a)), 0, 0.5),
    parry: clamp(H.parryBase + H.perPointParry * d8(parryRating(a)), 0, 0.4),
    guard: clamp(H.guardBase + H.perPointGuard * d8(guardActionRating(a)) + (p.role === 'tank' ? 0.15 : 0), 0, 0.7),
    read: clamp(H.telegraphAvoidBase + H.perPointReaction * d8(a.reaction), 0.05, 0.8),
    skills: p.swordSkills.map((s) => combatSkill(p.weapon.type, s, opts.techniqueEffects)),
    weaponType: p.weapon.type, pattern: playerAttack(p.weapon.type).pattern, regeneration: p.regeneration,
    potions: p.potions, supplies: p.role === 'support' ? Math.min(p.potions, 4) : 0, retreatAt: p.retreatAt, abilities: [], pos,
    ...(p.crystal && { crystal: p.crystal }),
    ...(p.plan && { npcPlan: p.plan }),
    ...(p.seeksLast && { seeksLast: true }),
    ...(p.ways?.length && { ways: p.ways }),
    ...(p.martial !== undefined && { martial: p.martial }),
    ...(opts.snapshot ? { attributes: { ...a } } : {}),
    // combat-1.8 reads the weapon's proficiency as mastery of its techniques' handling (assault.ts); older rules never do
    ...(opts.snapshot && p.proficiency !== undefined ? { weaponMastery: clamp(p.proficiency / BALANCE.combat.assault.masteryAt, 0, 1) } : {}),
  };
}

function combatSkill(weapon: WeaponStats['type'], s: SwordSkillDef, effects = false): CombatSkill {
  return {
    ...(effects || 'template' in s ? { effect: { ...s.effect } } : {}),
    id: s.id, nameKo: s.nameKo, power: s.power, startupMs: s.startupMs, postMs: s.postMotionDelayMs,
    hits: s.hits, pattern: playerAttack(weapon, s.id).pattern,
  };
}

export function npcCombatant(n: NpcAdventurerDef, id: string, partyId: string, pos: Vec, plan?: NpcPlan | null, career?: NpcCareer, opts: { snapshot?: boolean } = {}): CombatantInit {
  const a = adventurer(n,career);
  const base = playerCombatant({ id, partyId, nameKo: n.nameKo, role: a.role, level: a.level, proficiency: a.proficiency,
    weaponDurability:career?.hunt.weaponDurability,regeneration:career?.hunt.familiarity.regeneration,
    hp: a.hp, maxHp: a.hp, weapon: a.weapon, armorDef: a.armorDef, attributes: a.attributes, stress: stressOf(career?.hunt.familiarity.psyche), swordSkills: a.skills,
    potions: 2, retreatAt: 0.2, characterId: '', accountId: '' }, pos, opts);
  return { ...base, kind: 'npc', accountId: null, characterId: null, supplies: n.supplies, npcPlan: plan ?? a.plan };
}

/**
 * combat-1.9 raid pacing: a floor boss fought by a raid under combat-1.9 has its raid health (`pacing.bossHp`) and its
 * guards come in waves (`raidWaves`, in place of its summon phases). Older rules and every lab scenario keep the old boss.
 */
export const raidPaced = (m: MonsterDef, rulesVersion: string) => Boolean(m.boss) && rulesVersion === CALIBRATION_RULES_VERSION;

function basicOf(b: BossBasicDef): CombatAbility & { gapMs: [number, number] } {
  return { id: b.id, nameKo: b.nameKo, chance: 0, power: b.power, telegraphed: true, unblockable: false, shape: { ...b.shape }, gapMs: [...b.gapMs] as [number, number] };
}

export function monsterCombatant(m: MonsterDef, id: string, pos: Vec, shapes: Record<string, AbilityShape>, opts: { defenseFloor?: number; hpScale?: number; atkScale?: number; patterns?: BossPatternDef[]; raidPacing?: boolean } = {}): CombatantInit {
  const paced = Boolean(opts.raidPacing && m.boss);
  const hp = Math.round(m.hp * (opts.hpScale ?? C.monsterHpScale) * (m.boss ? 0.87 : 0.8) * (paced ? BALANCE.combat.calibration.pacing.bossHp : 1));
  const ability = (ab: MonsterDef['abilities'][number]): CombatAbility => ({
    id: ab.id, nameKo: ab.nameKo, chance: ab.chance, power: ab.power, telegraphed: Boolean(ab.telegraphed), unblockable: Boolean(ab.unblockable),
    swordSkill: ab.swordSkill, shape: shapes[ab.id] ?? null, ...(ab.kind === 'packHowl' ? { summon: m.id } : {}),
  });
  return {
    id, side: 'enemy', kind: 'monster', role: null, nameKo: m.nameKo, partyId: null, accountId: null, characterId: null, monsterId: m.id,
    level: m.level, hp, maxHp: hp, regenChallenge: challengeFor(m), atk: m.atk * (opts.atkScale ?? C.monsterAtkScale) * (m.boss ? 1.08 : 1.15), def: m.def, intervalMs: m.intervalMs, reach: C.reach.monster,
    ...(opts.defenseFloor !== undefined && !m.boss && { sidestepProfile: monsterDefense(m, opts.defenseFloor) }),
    speed: C.speed.monster, evade: m.evasion, parry: 0, guard: 0, read: 0, skills: [], potions: 0, supplies: 0, retreatAt: 0,
    abilities: m.abilities.map(ability),
    ...(m.boss ? { requiresSkillFinish: true } : {}),
    ...(m.affinity ? { affinity: { ...m.affinity } } : {}),
    ...(opts.patterns?.length ? { patterns: structuredClone(opts.patterns) } : {}),
    ...(paced && BOSS_BASICS[m.id] ? { bossBasic: basicOf(BOSS_BASICS[m.id]!) } : {}),
    pos,
    ...(paced && m.raidWaves ? {
      phases: [
        ...m.raidWaves.waves.map((w) => ({ id: w.id, atHp: w.atHp, summon: { key: m.raidWaves!.monsterId, count: w.count, gates: m.raidWaves!.gates.map((g) => ({ ...g })) } })),
        ...(m.phases ?? []).filter((ph) => !ph.summon).map((ph) => ({
          id: ph.id, atHp: ph.atHp, ...(ph.abilities ? { abilities: ph.abilities.map(ability) } : {}),
          ...(ph.intervalMult ? { intervalMult: ph.intervalMult } : {}), ...(ph.atkMult ? { atkMult: ph.atkMult } : {}),
        })),
      ].sort((a, b) => b.atHp - a.atHp),
    } : m.phases ? {
      phases: m.phases.map((ph) => ({
        id: ph.id, atHp: ph.atHp, ...(ph.abilities ? { abilities: ph.abilities.map(ability) } : {}),
        ...(ph.intervalMult ? { intervalMult: ph.intervalMult } : {}), ...(ph.atkMult ? { atkMult: ph.atkMult } : {}),
        ...(ph.summon ? { summon: { key: ph.summon.monsterId, count: ph.summon.count } } : {}),
      })),
    } : {}),
  };
}

/* ------------------------------------------------------------ geometry */



export function initCombat(init: CombatInit): CombatState {
  const units: Unit[] = init.combatants.map((c) => toUnit(c));
  return {
    tick: 0, rng: init.seed >>> 0, units, tactics: taken(init.tactics), pending: [], outcome: null, observations: {}, summonSeq: 0,
    ...(hasOperation(init) ? { op: initOperation(init) } : {}),
  };
}

/** A copy all the way down; parts met before, `known`, are taken as they are there. Texts stay the very same ones. */
function copied<T extends object>(value: T, known: Map<object, object>): T {
  const before = known.get(value);
  if (before) return before as T;
  const copy = (Array.isArray(value) ? value.slice() : { ...value }) as Record<string, unknown>;
  known.set(value, copy);
  for (const key of Object.keys(copy)) {
    const part = copy[key];
    if (typeof part === 'object' && part !== null) copy[key] = copied(part, known);
  }
  return copy as T;
}

/**
 * A copy all the way down whose texts are the engine's own. Ids and directives are looked up by name all the time, and a
 * text that was read from a database is searched for anew at each look-up; the name of a field is not.
 */
function taken<T>(value: T): T {
  if (typeof value === 'string') return Object.keys({ [value]: 0 })[0] as T;
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(taken) as T;
  const copy = { ...value } as Record<string, unknown>;
  for (const key of Object.keys(copy)) copy[key] = taken(copy[key]);
  return copy as T;
}

/** The fields of a record that hold records themselves. */
type PartsOf<T> = { [K in keyof Required<T>]: NonNullable<T[K]> extends object ? K : never }[keyof T];
/** What a copy of a fighter shares with the original, because nothing in a battle ever changes it, and what it has of its own. */
const UNIT_PARTS: Record<PartsOf<Unit>, 'shared' | 'own'> = {
  skills: 'shared', abilities: 'shared', phases: 'shared', patterns: 'shared', bossBasic: 'shared', npcPlan: 'shared', attributes: 'shared',
  affinity: 'shared', sidestepProfile: 'shared', crystal: 'shared', hands: 'shared', brokenWeapons: 'shared', ways: 'shared', wayRun: 'own', echoes: 'own',
  pos: 'own', act: 'own', stats: 'own', flow: 'own', skillReady: 'own', threat: 'own', dodgeTo: 'own', cue: 'own', regeneration: 'own', boost: 'own',
  focus: 'own', wounds: 'own', sunder: 'own', sidestep: 'own', parryPlan: 'own', sweepDefense: 'own', counterCue: 'own', boss: 'own', poise: 'own',
  rhythm: 'own', attention: 'own',
};
const partsThat = (are: 'shared' | 'own') => (Object.keys(UNIT_PARTS) as PartsOf<Unit>[]).filter((part) => UNIT_PARTS[part] === are);
const SHARED_PARTS = partsThat('shared'), OWN_PARTS = partsThat('own');

/**
 * A battle as it stands, as a state of its own to go on from: neither ever notices what becomes of the other.
 * `structuredClone` would do too, but it takes several times as long, and its texts are all new ones, which slows down
 * every look-up by name in the copy.
 */
export function copyCombat(state: CombatState): CombatState {
  const known = new Map<object, object>();
  for (const u of state.units) {
    for (const name of SHARED_PARTS) { const part = u[name]; if (part) known.set(part, part); }
    // what a fighter is doing points at one of its techniques, abilities or patterns
    for (const part of [u.act?.skill, u.act?.ability, u.act?.boss]) if (part) known.set(part, part);
  }
  for (const u of state.units) {
    const copy = { ...u };
    known.set(u, copy);
    for (const name of OWN_PARTS) { const part = u[name]; if (part) (copy as Record<string, unknown>)[name] = copied(part, known); }
  }
  return copied(state, known);
}

/** A record with every field written out, those not in use as undefined; the type check names one that is missing. */
type Whole<T> = { [K in keyof Required<T>]: T[K] };

/**
 * A fighter as it enters. Every field is there from the start and in this order, so that all fighters are records of one
 * and the same build: the engine reads their fields some hundred thousand times a tick in a full raid, and reading is
 * several times slower as soon as fighters come in more than a few builds. So: no optional field that is only added
 * later, and none deleted (undefined instead).
 */
function toUnit(c: CombatantInit): Unit {
  const o = taken(c);
  const unit: Whole<Unit> = {
    id: o.id, side: o.side, kind: o.kind, role: o.role, nameKo: o.nameKo, partyId: o.partyId, accountId: o.accountId, characterId: o.characterId,
    monsterId: o.monsterId, level: o.level, hp: o.hp, maxHp: o.maxHp, atk: o.atk, def: o.def, intervalMs: o.intervalMs, reach: o.reach, speed: o.speed,
    evade: o.evade, parry: o.parry, guard: o.guard, read: o.read, skills: o.skills, potions: o.potions, supplies: o.supplies, crystal: o.crystal,
    retreatAt: o.retreatAt, seeksLast: o.seeksLast, abilities: o.abilities, pos: o.pos, phases: o.phases, pattern: o.pattern, npcPlan: o.npcPlan,
    weaponId: o.weaponId, weaponDurability: o.weaponDurability, weaponType: o.weaponType, weaponMastery: o.weaponMastery, attributes: o.attributes,
    regeneration: o.regeneration, regenChallenge: o.regenChallenge, affinity: o.affinity, sidestepProfile: o.sidestepProfile, patterns: o.patterns,
    requiresSkillFinish: o.requiresSkillFinish, bossBasic: o.bossBasic, hpAtFall: undefined,
    facing: o.side === 'ally' ? 0 : Math.PI, state: 'active', act: null, nextAttack: 0, skillReady: {}, healReady: 0, tauntReady: 0, threat: {},
    dodgeTo: null, holdUntil: 0, dodging: null, staggerUntil: 0, swings: 0, summoned: false, lastHitBy: null, phaseCount: 0,
    stats: { dmgDealt: 0, dmgTaken: 0, healed: 0, kills: 0, potionsUsed: 0, suppliesUsed: 0, skillsUsed: 0, switches: 0, dodges: 0, hitByTelegraph: 0, counterHitsTaken: 0, guarded: 0 },
    flow: undefined, cue: undefined, boost: undefined, focus: undefined, relievedUntil: undefined, naturalCarry: undefined, crystalUntil: undefined,
    planStep: undefined, reserve: undefined, parryPlan: undefined, sweepDefense: undefined, counterCue: undefined, sunder: undefined, sidestep: undefined,
    bare: o.bare, hands: o.hands, brokenWeapons: undefined,
    wounds: undefined, boss: undefined, poise: undefined, rhythm: undefined, attention: undefined, attnTarget: undefined,
    ways: o.ways, martial: o.martial, fistAt: undefined, wayRun: o.ways?.length ? freshWays() : undefined, echoes: undefined,
  };
  return unit;
}

class Sim {
  /** somebody here has a way of fighting (A67) */
  readonly anyWays: boolean;
  rng: Rng;
  events: CombatEvent[] = [];
  /** combat-0.2 rules (see COMBAT_RULES_VERSION) */
  readonly v2: boolean;
  readonly v5: boolean;
  readonly v6: boolean;
  readonly v7: boolean;
  readonly v8: boolean;
  /** combat-0.9 with a frozen operation plan: missions and live orders */
  readonly v9: boolean;
  /** combat-1.0 (R1.6): authored boss patterns, poise, cooperative parry and counter windows */
  readonly v10: boolean;
  /** combat-1.1 (R1.6b): technique movement, impact timing against allies, stepping out and back in */
  readonly v11: boolean;
  /** combat-1.2 (R1.6b Phase A): bodies take room, engagement places, strike lines */
  readonly v12: boolean;
  /** combat-1.3 (R1.6b Phase B): impact and poise separate from damage; chains and Switch without a stagger */
  readonly v13: boolean;
  /** combat-1.4 (R1.6b Phase C): cooperative defensive clashes on ordinary blows */
  readonly v14: boolean;
  readonly v15: boolean;
  /** combat-1.6 (Illfang Stage 3): the combat front at a boss, target hysteresis, no support reach exception */
  readonly v16: boolean;
  /** combat-1.7: directional attacks, weapon momentum, Sword Skill clashes, counter vulnerability, attention */
  readonly v17: boolean;
  readonly v18: boolean;
  /** combat-1.9: Illfang damage calibration, endurance rotation, raid regeneration and potions (calibration.ts) */
  readonly v19: boolean;
  readonly legacyLevelScale: number;
  constructor(readonly init: CombatInit, readonly s: CombatState) {
    this.rng = new Rng(s.rng);
    this.anyWays = s.units.some((u) => u.wayRun || u.martial !== undefined);
    this.legacyLevelScale = ['combat-0.1', 'combat-0.2', 'combat-0.3'].includes(init.rulesVersion) ? 0.03 : 0;
    this.v19 = init.rulesVersion === CALIBRATION_RULES_VERSION;
    this.v18 = this.v19 || init.rulesVersion === ASSAULT_RULES_VERSION;
    this.v17 = this.v18 || init.rulesVersion === SWEEP_RULES_VERSION;
    this.v16 = this.v17 || init.rulesVersion === SPATIAL_RULES_VERSION;
    this.v15 = this.v16 || init.rulesVersion === WITHDRAW_RULES_VERSION;
    this.v14 = this.v15 || init.rulesVersion === GUARD_RULES_VERSION;
    this.v13 = this.v14 || init.rulesVersion === IMPACT_RULES_VERSION;
    this.v12 = this.v13 || init.rulesVersion === OCCUPANCY_RULES_VERSION;
    this.v11 = this.v12 || init.rulesVersion === FLOW_RULES_VERSION;
    this.v10 = this.v11 || init.rulesVersion === BOSS_RULES_VERSION;
    this.v9 = hasOperation(init) && Boolean(s.op);
    this.v8 = this.v10 || this.v9 || init.rulesVersion === 'combat-0.8' || init.rulesVersion === OPERATION_RULES_VERSION;
    this.v7 = this.v8 || init.rulesVersion === 'combat-0.7';
    this.v6 = this.v7 || init.rulesVersion === 'combat-0.6';
    this.v5 = this.v6 || init.rulesVersion === 'combat-0.5';
    this.v2 = init.rulesVersion !== 'combat-0.1';
  }
  /** what the commanders know about how a monster takes a pattern (inferred or better steers the choice) */
  knownBand(target: Unit, pattern: AttackPattern | undefined): 'resist' | 'normal' | 'weak' | null {
    if (!pattern || !target.monsterId || !atLeast(this.known(`monster:${target.monsterId}:affinity:${pattern}`), 'inferred')) return null;
    return affinityBand(target.affinity?.[pattern] ?? 1);
  }
  get t() { return this.s.tick; }
  ev(e: CombatEvent) { this.events.push(e); }
  obs(id: string) { this.s.observations[id] = (this.s.observations[id] ?? 0) + 1; }
  unit(id: string | null) { return id ? this.s.units.find((u) => u.id === id) ?? null : null; }
  tac(u: Unit): Tactics { return (u.partyId && this.s.tactics[u.partyId]) || DEFAULT_DIRECTIVES; }
  /** Who is standing, worked out once until somebody falls, leaves or arrives (`rollCall`). Never change these lists in place. */
  private standing: { allies?: Unit[]; enemies?: Unit[]; solid?: Unit[] } = {};
  private rollCall() { this.standing = {}; }
  allies() { return this.standing.allies ??= this.s.units.filter((u) => u.side === 'ally' && u.state === 'active'); }
  enemies() { return this.standing.enemies ??= this.s.units.filter((u) => u.side === 'enemy' && u.state === 'active'); }
  hpFrac(u: Unit) { return u.hp / u.maxHp; }
  known(id: string) { return this.init.knowledge[id]; }

  step(commands: Command[]) {
    const t = this.t, eventsBefore = this.events.length;
    // Resolve before this tick's attacks and orders. A fighter killed during the channel cannot escape.
    for (const u of this.s.units) {
      if (u.crystalUntil === undefined || t < u.crystalUntil || u.state !== 'active') continue;
      u.crystalUntil = undefined;
      u.state = 'withdrawn';
      this.rollCall();
      this.ev({ t, k: 'teleport', u: u.id });
      this.ev({ t, k: 'withdrawn', u: u.id });
    }
    // 1. directives: issued now, applied after a transition (never instant)
    for (const c of commands) {
      if (isOrder(c)) {
        // orders exist only under an operation plan; a stray order in another battle changes nothing
        if (this.v9) applyOrder(this as never, c.partyId, c.order, c.seq);
        continue;
      }
      if (c.scope.kind !== 'party') {
        for (const party of Object.keys(this.s.tactics)) this.queue(party, c.category, c.directiveId);
      } else this.queue(c.scope.partyId, c.category, c.directiveId);
    }
    for (const p of this.s.pending.filter((x) => x.applyAt <= t)) {
      this.s.tactics[p.party] = { ...(this.s.tactics[p.party] ?? DEFAULT_DIRECTIVES), [p.category]: p.directive };
      this.ev({ t, k: 'tacticApplied', party: p.party, category: p.category, directive: p.directive });
    }
    this.s.pending = this.s.pending.filter((x) => x.applyAt > t);
    // missions advance on the state left by the previous tick (actual deaths, actual positions)
    if (this.v9) updateOperation(this as never);
    // combat-1.9: morale, who has noticed the boss move, leaders' calls (cohesion.ts)
    if (this.v19) {
      const boss = this.enemies().find((e) => isBossUnit(e));
      if (boss) {
        cohesionTick(this, boss);
        // wounded NPCs who run, leaders asking to be relieved, the commander's answers, a party that breaks (rout.ts)
        routTick(this as never);
      }
    }

    // Check the actual HP before a regeneration tick can take it back across the threshold.
    for (const u of this.s.units) {
      if (!u.crystal || u.crystal.count <= 0 || u.crystalUntil !== undefined || (u.state !== 'active' && u.state !== 'withdrawing')) continue;
      const frac = this.hpFrac(u);
      if (frac <= u.crystal.at) this.useCrystal(u, 'hp');
      else if (this.init.crystalRevision === 2) {
        // Shaken or panicked but not wounded, it backs away like anyone without a crystal and comes back. One going for
        // the Last Attack has settled that already: only its own HP line takes it out (above), or a blow it knows it cannot survive.
        const boss = this.enemies().find(isBossUnit);
        const afraid = frac <= H.crystal.woundedAt && !(boss && goesForLast(u, boss));
        if (afraid && this.v19 && moraleOf(this, u.partyId) <= H.crystal.moraleFloor) this.useCrystal(u, 'morale');
        else if ((afraid && this.v19 && nerveOf(u, t) === 'panicked') || this.lethalThreat(u)) this.useCrystal(u, 'danger');
      }
      // Morale is shared by the whole party. A collapse must not evacuate six healthy fighters together.
      else if (this.v19 && moraleOf(this, u.partyId) <= H.crystal.moraleFloor &&
               (frac <= H.crystal.woundedAt || nerveOf(u,t) !== null)) this.useCrystal(u, 'morale');
      else if ((this.v19 && nerveOf(u, t) === 'panicked') || this.lethalThreat(u)) this.useCrystal(u, 'danger');
    }
    if (this.v6) this.regenerate();
    for (const target of this.s.units) if (target.wounds?.length && target.state === 'active') {
      for (const wound of target.wounds) {
        if (target.hp <= 0) break;
        const by = this.unit(wound.by);
        const elapsed = Math.min(wound.duration, t - wound.start);
        if (!by || (elapsed < wound.duration && elapsed % ticks(1000) !== 0)) continue;
        const dmg = Math.floor(wound.damage * elapsed / wound.duration) - wound.paid;
        if (dmg <= 0) continue;
        wound.paid += dmg;
        this.damage(target, dmg, by);
        this.ev({ t, k: 'hit', dot: true, u: by.id, target: target.id, dmg, res: 'hit', skill: wound.skill });
      }
      target.wounds = target.wounds.filter(w => t < w.start + w.duration);
    }

    // 2. coordinated withdrawal
    for (const party of Object.keys(this.s.tactics)) {
      if (this.s.tactics[party]!.withdrawal !== 'together') continue;
      const members = this.s.units.filter((u) => u.partyId === party);
      const critical = members.filter((u) => u.state === 'down' || (u.state === 'active' && this.hpFrac(u) < C.togetherAt)).length;
      if (critical >= 2) for (const u of members) if (u.state === 'active') this.startWithdraw(u);
    }

    // Freeze reciprocal pairs before normal unit order can interrupt one side.
    if (this.v14) this.guardClashes();
    else if (this.v8) for (const u of this.s.units) {
      const a = u.act;
      if (u.side !== 'ally' || u.state !== 'active' || a?.phase !== 'prep' || a.until > t ||
          (a.kind !== 'attack' && a.kind !== 'skill')) continue;
      const enemy = this.unit(a.target);
      const b = enemy?.act;
      if (!enemy || enemy.side !== 'enemy' || enemy.state !== 'active' ||
          b?.phase !== 'prep' || b.until > t || b.target !== u.id || (this.v10 && b.boss)) continue;
      const connects = b.kind === 'attack' ? dist(enemy.pos, u.pos) <= (this.v12 ? this.reachOf(enemy, u) + BALANCE.combat.occupancy.connectTolerance : enemy.reach * 1.4)
        : b.kind === 'ability' && !b.ability?.unblockable && b.area && inArea(b.area, u.pos);
      if (connects) this.allyStrike(u, a, enemy, true);
    }

    // combat-1.7: the boss's attention, then every weapon contact since the last tick in real contact order (before
    // anyone moves this tick: positions are those everyone ended the last tick at)
    if (this.v17) for (const e of this.enemies()) {
      if (!isBossUnit(e)) continue;
      attentionTick(this, e);
      const v = e.boss?.vuln;
      if (v && t === v.until) this.ev({ t, k: 'steady', u: e.id });
      sweepTick(this, e);
      if (e.state === 'active' && e.act?.phase === 'prep' && e.act.sweep?.stopped !== undefined) this.enemyAbility(e, e.act);
    }

    // 3. units in fixed order
    for (const u of this.s.units) {
      if (u.state === 'down' || u.state === 'withdrawn') continue;
      if (u.crystalUntil !== undefined) continue;
      if (u.state === 'withdrawing') {
        const f = this.v15 ? (u.flow ??= {}) : undefined;
        const moved = this.moveToward(u, f?.withdrawVia ?? { x: 0, y: u.pos.y });
        if (f?.withdrawVia && dist(u.pos, f.withdrawVia) < 0.2) f.withdrawVia = undefined;
        // combat-1.5: bodies between it and the way out: go around them (how soon: spatial awareness)
        if (f && !moved && (f.blocked ?? 0) >= Math.max(1, Math.floor(rethinkTicks(u.attributes) / 2))) {
          const via = withdrawWaypoint(u, this.solid().filter((b) => b.id !== u.id), this.init.field);
          if (via) { f.withdrawVia = via; f.blocked = 0; u.stats.rethinks = (u.stats.rethinks ?? 0) + 1; }
        }
        if (u.pos.x <= 0.3) {
          u.state = 'withdrawn';
          this.rollCall();
          this.ev({ t, k: 'withdrawn', u: u.id });
        }
        continue;
      }
      // combat-1.8: a technique being prepared or held ready (its lapse, a blow, an opening, room to strike)
      if (this.v18 && u.state === 'active' && u.act?.assault && u.act.assault.stage !== 'committed') {
        assaultTick(this as never, u);
        const still = u.act?.assault?.stage as string | undefined;
        if (still && still !== 'committed') continue;
      }
      if (u.act && t >= u.act.until) {
        if (u.act.phase === 'prep') this.resolve(u);
        else u.act = null;
      }
      if (u.state !== 'active') continue;
      // laboratory instrument: scripted allies stand where they were placed and only answer the boss's attacks
      const labMode = u.side === 'ally' ? this.init.lab?.allies?.[u.id] : undefined;
      if (labMode === 'hold') continue;
      if (labMode && this.init.lab?.strikes && !u.act) {
        const due = this.init.lab.strikes.find((x) => x.u === u.id && x.atTick === t);
        const boss = due ? this.enemies().find((x) => isBossUnit(x)) : undefined;
        const sk = boss ? u.skills.find((x) => (u.skillReady[x.id] ?? 0) <= t) : undefined;
        if (boss && sk) { u.stats.skillsUsed++; this.begin(u, 'skill', sk.startupMs, boss, { skill: sk }); continue; }
      }
      if (this.v10 && u.side === 'ally' && allyBossTick(this, u)) continue;
      if (u.dodgeTo) {
        const moved = this.moveToward(u, u.dodgeTo);
        // combat-1.2: a way out blocked by bodies: look for an open one (how soon: spatial awareness)
        if (this.v12 && !moved && (u.flow?.blocked ?? 0) >= Math.max(1, Math.floor(rethinkTicks(u.attributes) / 2))) {
          const out = this.openEscape(u);
          if (out) { u.dodgeTo = out; u.flow!.blocked = 0; u.stats.rethinks = (u.stats.rethinks ?? 0) + 1; }
        }
        if (dist(u.pos, u.dodgeTo) < 0.15) u.dodgeTo = null;
        // combat-1.6: the attack it escaped has resolved; blocked, there is nothing left to get away from (two fighters
        // escaping into each other's place would otherwise push forever)
        else if (this.v16 && !moved && t >= u.holdUntil) u.dodgeTo = null;
        continue;
      }
      if (this.v11 && u.side === 'ally' && u.act) motionTick(this, u);
      if (u.act) continue;
      if (t < u.holdUntil) continue;
      if (labMode) continue;
      if (u.side === 'ally') this.allyDecide(u);
      else this.enemyDecide(u);
    }

    if (this.anyWays) this.waysTick(eventsBefore);
    // combat-1.9: fighters thrown by a blow fly on (after everyone acted: the throw wins over their own steps)
    if (this.v19 || this.init.floorOneRevision===2) flightTick(this);
    // combat-1.2: a residual overlap (a boss landing on a fighter, a summon) is settled a few centimetres a tick
    if (this.v12) this.settleBodies();

    // 4. end conditions
    if (this.enemies().length === 0) this.end('won');
    else if (this.s.units.filter((u) => u.side === 'ally' && (u.state === 'active' || u.state === 'withdrawing')).length === 0) {
      this.end(this.s.units.some((u) => u.side === 'ally' && u.state === 'withdrawn') ? 'withdrawn' : 'lost');
    } else if (t + 1 >= this.init.maxTicks) {
      for (const u of this.s.units) if (u.side === 'ally' && (u.state === 'active' || u.state === 'withdrawing')) {
        u.state = 'withdrawn';
        this.rollCall();
        this.ev({ t, k: 'withdrawn', u: u.id });
      }
      this.end('timeout');
    }
    this.s.tick = t + 1;
    this.s.rng = this.rng.state;
  }

  settleBodies() {
    const solid = this.solid();
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i]!, b = solid[j]!;
      if (dist(a.pos, b.pos) >= bodyRadius(a) + bodyRadius(b) - 0.005) continue;
      // the lighter body gives: an ally before an enemy, the smaller enemy, the one not mid-technique, then the id.
      // combat-1.9: a Sword Skill stance (pre-motion, armed) is planted and holds its ground before any other action
      const planted = (x: Unit) => this.v19 && (x.act?.assault?.stage === 'preMotion' || x.act?.assault?.stage === 'armed') ? 1 : 0;
      const weight = (x: Unit) => (x.side === 'enemy' ? 10 + bodyRadius(x) : 0) + (x.act ? 1 : 0) + planted(x);
      const mover = weight(a) < weight(b) || (weight(a) === weight(b) && a.id > b.id) ? a : b;
      const other = mover === a ? b : a;
      const p = settleStep(mover, other, this.init.field);
      if (p) mover.pos = p;
    }
  }

  /** Walk toward a place; blocked for longer than its spatial awareness allows, it looks for another (combat-1.2). */
  approach(u: Unit, p: Vec, stopAt = 0, around?: Unit, pace = 1) {
    if (this.v12) (u.flow ??= {}).engagedOn = undefined;
    // combat-1.2: a place on the far side of a target is reached around the outside of the ring, not through it
    if (this.v12 && around) {
      const T = around.pos;
      const thU = angleTo(T, u.pos), thP = angleTo(T, p), rU = dist(u.pos, T), rP = dist(p, T);
      const diff = angDiff(thU, thP);
      if (Math.abs(diff) > 0.5 && rU < rP + 1.6) {
        const sgn = Math.sin(thP - thU) >= 0 ? 1 : -1;
        const th = thU + sgn * Math.min(0.5, Math.abs(diff));
        const r = Math.max(rU, rP + 1.0);
        p = { x: T.x + Math.cos(th) * r, y: T.y + Math.sin(th) * r };
        stopAt = 0;
      }
    }
    this.moveToward(u, p, stopAt, pace);
    const f = u.flow;
    if (this.v12 && f && (f.blocked ?? 0) >= rethinkTicks(u.attributes)) {
      f.side = f.side === -1 ? 1 : -1;
      f.claim = undefined;
      f.blocked = 0;
      u.stats.rethinks = (u.stats.rethinks ?? 0) + 1;
    }
  }

  /** Waiting for a place: stand on a free waiting spot, and stop once there (combat-1.2). */
  waitAt(u: Unit, target: Unit, at: Vec) {
    u.stats.waitTicks = (u.stats.waitTicks ?? 0) + 1;
    const f = (u.flow ??= {});
    f.engagedOn = undefined;
    const others = this.allies().filter((a) => a.id !== u.id && a.flow?.claim?.wait && a.flow.claim.target === target.id && a.flow.waitAt)
      .map((a) => a.flow!.waitAt!);
    const keep = f.waitAt && dist(f.waitAt, at) < 2.5 && !others.some((q) => dist(q, f.waitAt!) < 0.6) ? f.waitAt : null;
    const spot = keep ?? freeSpotNear({ a: u, center: target.pos, r: dist(at, target.pos), theta: angleTo(target.pos, at), bodies: this.solid(), taken: others, field: this.init.field, ignore: target.id }).at;
    f.waitAt = spot;
    if (dist(u.pos, spot) > 0.4) this.approach(u, spot, 0, target);
  }

  /**
   * combat-1.2: the nearest way out of the area threatening `u` along a line with the fewest bodies on it (twelve
   * headings, in a fixed order), inside the field. Null when nothing threatens it any more.
   */
  openEscape(u: Unit): Vec | null {
    const area = this.enemies().map((e) => e.act?.area).find((a) => a && inArea(a, u.pos));
    if (!area) return null;
    const solid = this.solid().filter((b) => b.id !== u.id);
    const w = this.init.field.w, h = this.init.field.h;
    let best: { p: Vec; cost: number } | null = null;
    for (let k = 0; k < 12; k++) {
      const th = (k * Math.PI) / 6;
      let p: Vec | null = null;
      for (let m = 0.3; m <= 7; m += 0.3) {
        const q = { x: u.pos.x + Math.cos(th) * m, y: u.pos.y + Math.sin(th) * m };
        if (q.x < 0.6 || q.y < 0.6 || q.x > w - 0.6 || q.y > h - 0.6) break;
        if (!inArea(area, q)) { p = { x: q.x + Math.cos(th) * 0.4, y: q.y + Math.sin(th) * 0.4 }; break; }
      }
      if (!p) continue;
      const len = dist(u.pos, p);
      const crowd = solid.filter((b) => {
        const along = (b.pos.x - u.pos.x) * Math.cos(th) + (b.pos.y - u.pos.y) * Math.sin(th);
        const across = Math.abs((b.pos.x - u.pos.x) * Math.sin(th) - (b.pos.y - u.pos.y) * Math.cos(th));
        return along > 0 && along < len + 0.5 && across < bodyRadius(u) + bodyRadius(b);
      }).length;
      const cost = len + 1.5 * crowd;
      if (!best || cost < best.cost - 1e-9) best = { p, cost };
    }
    return best?.p ?? null;
  }

  /** Holding a place at its target: in reach, and not merely waiting or stepped out. */
  inPlace(u: Unit) {
    const f = u.flow;
    return Boolean(f?.engagedOn && !f.outUntil);
  }

  /** How far from a target a technique can start: its authored reach, plus what larger bodies add (combat-1.2). */
  startRange(u: Unit, skill: CombatSkill, target: Unit) {
    return skillStartRange(u, skill) + (this.v12 ? reachTo(u, target) - u.reach : 0);
  }

  /** Where `u` strikes `t` from (combat-1.2): reach plus what larger bodies add. */
  reachOf(u: Unit, t: Unit) {
    return this.v12 ? reachTo(u, t) : u.reach;
  }

  /** The engagement place `u` holds or should walk to around an ordinary enemy (combat-1.2). */
  placeFor(u: Unit, target: Unit) {
    const O = BALANCE.combat.occupancy;
    const t = this.t;
    const holders = this.allies().filter((a) => a.id !== u.id && a.role !== 'support').flatMap((a) => {
      const c = a.flow?.claim;
      if (a.flow?.outUntil) return [];
      if (c && c.target === target.id && !c.wait && t - c.t <= O.claimTicks) return [{ theta: c.theta, r: c.r, room: swingRoom(a, this.tac(a).formation) }];
      const d = dist(a.pos, target.pos);
      return d <= reachTo(a, target) + 0.2 ? [{ theta: angleTo(target.pos, a.pos), r: d, room: swingRoom(a, this.tac(a).formation) }] : [];
    });
    const f = (u.flow ??= {});
    const prev = f.claim?.target === target.id && !f.claim.wait ? f.claim.theta : undefined;
    const pl = choosePlace({
      a: u, t: target, room: swingRoom(u, this.tac(u).formation), holders, bodies: this.solid(), field: this.init.field,
      bias: f.side ?? 1, judge: ringJudgement(u.attributes), ...(prev !== undefined ? { prefer: prev } : {}),
    });
    f.claim = { target: target.id, theta: pl.theta, r: dist(pl.at, target.pos), t, wait: pl.wait };
    return pl;
  }

  queue(party: string, category: DirectiveCategory, directive: string) {
    const applyAt = this.t + C.transitionTicks[category];
    this.s.pending = this.s.pending.filter((p) => !(p.party === party && p.category === category));
    this.s.pending.push({ applyAt, party, category, directive });
    this.ev({ t: this.t, k: 'tactic', party, category, directive, applyAt });
  }

  end(outcome: CombatOutcome) {
    if (this.s.outcome) return;
    this.s.outcome = outcome;
    this.ev({ t: this.t, k: 'end', outcome });
  }

  /**
   * combat-1.9: a boss's blow that lands rocks the one it hits: it is knocked back from the boss (more for a heavier
   * blow, never off the field) and loses a moment before it can act again (a basic swing it was starting is lost). A
   * Sword Skill under way is not broken by this (counter hits have their own rule).
   */
  hitReact(u: Unit, by: Unit, dmg: number) {
    // a fighter running from the fight is thrown like any other
    if (u.state !== 'active' && u.state !== 'withdrawing') return;
    const R = BALANCE.combat.calibration.hitReact;
    const loss = dmg / Math.max(1, u.maxHp);
    // a technique driven into this very blow keeps its footing better (the blades took the weight)
    const met = u.act?.kind === 'skill' && u.act.target === by.id ? R.metKnock : 1;
    // steeply with what the blow took: a heavy blow throws it metres away (a flight, bossLeap.ts fling)
    const m = Math.min(R.knockMax, R.knockM + R.knockMax * (loss / R.fullAt) ** R.pow) * met;
    const ms = Math.min(R.stunMax, R.stunMs + R.stunPerLoss * loss);
    if (u.act?.kind === 'attack' && u.act.phase === 'prep') u.act = null;
    fling(this as never, u, by, angleTo(by.pos, u.pos), m, ms, u.act?.kind !== 'skill');
  }

  /**
   * combat-1.9: a member below its safety line steps out of every enemy's reach (away from the nearest, towards the
   * entrance side) and recovers there; back in the fight once it holds `resume` above its line. True while it is out.
   */
  fallBack(u: Unit, frac: number, line: number): boolean {
    const FB = BALANCE.combat.calibration.fallback;
    const f = u.flow!;
    if (frac >= Math.min(1, line + FB.resume)) { f.fallback = undefined; return false; }
    if (u.potions > 0 && !u.boost) { this.begin(u, 'potion', C.potion.prepMs, null); return true; }
    this.backAway(u);
    return true;
  }

  /** combat-1.9: a step away from the nearest enemy within reach (towards the entrance side); nothing near: it stands. */
  backAway(u: Unit) {
    const FB = BALANCE.combat.calibration.fallback;
    // the worse its wounds, the further clear it runs (lost HP squared)
    const clear = FB.clearance * fleeFactor(u);
    const near = this.enemies().filter((e) => dist(e.pos, u.pos) <= e.reach + clear)
      .sort((a, b) => dist(a.pos, u.pos) - dist(b.pos, u.pos))[0];
    if (!near) return;
    const d = Math.max(0.01, dist(near.pos, u.pos));
    const ax = (u.pos.x - near.pos.x) / d - FB.entranceBias, ay = (u.pos.y - near.pos.y) / d;
    const n = Math.max(0.01, Math.hypot(ax, ay));
    const { w, h } = this.init.field;
    this.moveToward(u, { x: clamp(u.pos.x + (ax / n) * FB.step, 0.5, w - 0.5), y: clamp(u.pos.y + (ay / n) * FB.step, 0.5, h - 0.5) });
  }

  /** Only a visible attack and the fighter's own damage history can override its chosen HP line. */
  lethalThreat(u: Unit) {
    const losses = u.flow?.blowLoss;
    if (!losses) return false;
    return this.enemies().some(e => {
      const a = e.act;
      if (a?.phase !== 'prep') return false;
      const threatened = a.target === u.id || (a.area && u.cue?.noticed && u.cue.inst === a.instance && inArea(a.area, u.pos));
      const key = this.v19 && isBossUnit(e) ? a.boss?.id ?? 'basic' : e.id + '/' + (a.ability?.id ?? a.kind);
      return threatened && (losses[key] ?? 0) >= this.hpFrac(u);
    });
  }

  useCrystal(u: Unit, reason: 'hp' | 'danger' | 'morale') {
    if (!u.crystal || u.crystalUntil !== undefined || u.crystal.count <= (u.stats.crystalsUsed ?? 0)) return;
    u.stats.crystalsUsed = (u.stats.crystalsUsed ?? 0) + 1;
    u.state = 'active'; // vulnerable, including when teleport replaces a retreat on foot
    this.rollCall();
    u.act = null;
    u.dodgeTo = null;
    u.sweepDefense = undefined;
    if (u.flow) { u.flow.intent = undefined; u.flow.claim = undefined; }
    u.crystalUntil = this.t + ticks(H.crystal.castMs);
    u.holdUntil = u.crystalUntil;
    this.ev({ t: this.t, k: 'crystal', u: u.id, until: u.crystalUntil, reason });
  }

  startWithdraw(u: Unit) {
    if (u.state !== 'active' || u.crystalUntil !== undefined) return;
    u.state = 'withdrawing';
    this.rollCall();
    u.act = null;
    u.dodgeTo = null;
    this.ev({ t: this.t, k: 'withdraw', u: u.id });
  }

  /** Every body still standing (combat-1.2 obstacles). */
  solid(): Unit[] {
    return this.standing.solid ??= this.s.units.filter((x) => x.state === 'active' || x.state === 'withdrawing');
  }

  moveToward(u: Unit, p: Vec, stopAt = 0, pace = 1) {
    const d = dist(u.pos, p);
    if (d <= stopAt + 0.01) return false;
    const step = Math.min(d - stopAt, (u.speed * pace * TICK) / 1000);
    if (this.v12) {
      // combat-1.2: a free heading or a detour on the side it used before; when every heading is blocked it waits
      const f = (u.flow ??= {});
      const r = freeStep(u, p, step, this.solid(), this.init.field, f.side ?? 1);
      if (!r) {
        f.blocked = (f.blocked ?? 0) + 1;
        u.stats.blockedTicks = (u.stats.blockedTicks ?? 0) + 1;
        // an ally only standing and waiting on the way is asked to step aside (it chooses to; nobody is pushed)
        const th = angleTo(u.pos, p);
        const b = overlaps(u, { x: u.pos.x + Math.cos(th) * step, y: u.pos.y + Math.sin(th) * step }, this.solid());
        if (b && b.side === 'ally' && u.side === 'ally' && !b.act && b.state === 'active' && !this.inPlace(b)) {
          (b.flow ??= {}).makeWay = { dir: th, until: this.t + 4, ...(this.v16 ? { lane: { from: { ...u.pos }, to: { ...p } } } : {}) };
        }
        return false;
      }
      f.blocked = 0;
      f.side = r.side;
      u.pos = r.p;
      if (u.state === 'active') u.facing = angleTo(u.pos, p);
      return true;
    }
    const a = angleTo(u.pos, p);
    u.pos = {
      x: clamp(u.pos.x + step * Math.cos(a), 0, this.init.field.w),
      y: clamp(u.pos.y + step * Math.sin(a), 0, this.init.field.h),
    };
    if (u.state === 'active') u.facing = a;
    return true;
  }

  begin(u: Unit, kind: ActKind, ms: number, target: Unit | null, extra: Partial<Act> = {}) {
    const until = this.t + ticks(ms);
    // Store the chosen pattern on the action and the practice event. Replays never reroll at impact.
    const pattern = this.v7 && u.weaponType && kind === 'attack'
      ? basicAttack(u.weaponType, new Rng(deriveSeed(this.rng.state, this.t, this.s.units.indexOf(u), 0xb451c)).next()).pattern
      : this.v7 ? extra.skill?.pattern : undefined;
    u.act = { kind, phase: 'prep', until, target: target?.id ?? null, ...(pattern && { pattern }), ...extra };
    // combat-1.8: a prepared technique commits to its place only when it commits (assault.ts)
    if (this.v16 && u.side === 'ally' && target && (kind === 'attack' || kind === 'skill') && isBossUnit(target) && !extra.assault) frontCommit(u, target, this.t);
    if (target) u.facing = angleTo(u.pos, target.pos);
    if (this.v11 && u.side === 'ally' && (kind === 'skill' || kind === 'attack')) {
      if (kind === 'skill' && target && dist(u.pos, target.pos) > u.reach && !extra.assault) u.stats.lunges = (u.stats.lunges ?? 0) + 1;
      if (extra.assault) (u.flow ??= {}).lungeLeft = 0;
      else startMotion(u, u.act, target, this.v12);
    }
    this.ev({ t: this.t, k: 'prep', u: u.id, ...(pattern && { pattern }), act: kind, target: target?.id ?? null, ...(extra.skill ? { skill: extra.skill.id } : {}), until, ...(extra.assault ? { held: true as const } : {}) });
    if (this.v14 && u.side === 'enemy' && !extra.boss) this.enemyWindup(u, until);
  }

  /**
   * combat-1.4: a wind-up begins (everyone can see it). It extends the enemy's visible rhythm; members who timed a
   * technique for this swing now aim it at its contact; members whose technique already lands a little before it
   * and who notice may hold their blade into the bind.
   */
  enemyWindup(e: Unit, until: number) {
    const t = this.t;
    const r = (e.rhythm ??= { lastPrep: -1, periods: [], prepTicks: until - t });
    if (r.lastPrep >= 0) r.periods = [...r.periods, t - r.lastPrep].slice(-3);
    r.lastPrep = t;
    r.prepTicks = until - t;
    if (!this.guardable(e)) return;
    for (const a of this.allies()) {
      const f = a.flow;
      if (a.act?.kind !== 'skill' || a.act.phase !== 'prep' || a.act.target !== e.id) continue;
      if (f?.guard?.e === e.id && f.guard.key < 0) { f.guard.key = until; continue; }
      const early = (until - a.act.until) * TICK;
      if (early > 0 && early <= parryWindowMs(a.attributes) && !f?.guard && this.rng.next() < allyAttention(a.attributes)) (a.flow ??= {}).guard = { e: e.id, key: until };
    }
  }

  recover(u: Unit, ms: number) {
    if (!u.act) return;
    u.act.phase = 'recover';
    u.act.until = this.t + ticks(ms);
    this.ev({ t: this.t, k: 'recover', u: u.id, until: u.act.until });
    if (this.v11 && u.side === 'ally' && (u.act.kind === 'skill' || u.act.kind === 'attack')) afterImpact(this, u, u.act, this.unit(u.act.target));
  }

  /* ---------------- allies */

  pickTarget(u: Unit, pool?: Unit[]): Unit | null {
    const foes = pool ?? this.enemies();
    if (foes.length === 0) return null;
    const tac = this.tac(u);
    if (u.role === 'tank') {
      // hold the enemy closest to the rest of the party
      const others = this.allies().filter((a) => a.partyId === u.partyId && a.id !== u.id);
      const cx = others.length ? others.reduce((s, a) => s + a.pos.x, 0) / others.length : u.pos.x;
      const cy = others.length ? others.reduce((s, a) => s + a.pos.y, 0) / others.length : u.pos.y;
      return [...foes].sort((a, b) => dist(a.pos, { x: cx, y: cy }) - dist(b.pos, { x: cx, y: cy }))[0]!;
    }
    const spread = tac.offense === 'focus' ? 0 : 0.08;
    const score = (e: Unit) => {
      let s = 0;
      if (tac.targetPriority === 'weakest') s = this.hpFrac(e) * 10;
      else if (tac.targetPriority === 'nearest') s = dist(u.pos, e.pos);
      else {
        const top = Object.entries(e.threat).sort((a, b) => b[1] - a[1])[0];
        const holder = top ? this.unit(top[0]) : null;
        s = holder?.role === 'tank' && holder.partyId === u.partyId ? 0 : 5;
        s += this.hpFrac(e);
      }
      return s + spread * dist(u.pos, e.pos) + (tac.offense === 'focus' ? 0 : 0.001 * foes.indexOf(e));
    };
    const best = [...foes].sort((a, b) => score(a) - score(b))[0]!;
    if (!this.v16) return best;
    // combat-1.6: keep fighting the current target unless another is clearly better (no turning every tick)
    const f = (u.flow ??= {});
    const cur = f.aim ? foes.find((e) => e.id === f.aim!.target) : undefined;
    if (cur && cur !== best && score(cur) <= score(best) + BALANCE.combat.front.targetMargin) return cur;
    if (f.aim?.target !== best.id) {
      if (f.aim) u.stats.targetSwitches = (u.stats.targetSwitches ?? 0) + 1;
      f.aim = { target: best.id, since: this.t };
    }
    return best;
  }

  formationSpot(u: Unit, target: Unit): Vec {
    const tac = this.tac(u);
    const spacing = C.formationSpacing[tac.formation as keyof typeof C.formationSpacing] ?? C.formationSpacing.line;
    const base = angleTo(target.pos, { x: 0, y: this.init.field.h / 2 });
    const reach = u.role === 'support' ? Math.max(u.reach, 5 + spacing) : u.reach * 0.85;
    const members = this.allies().filter((a) => a.partyId === u.partyId && a.role === u.role);
    const idx = Math.max(0, members.findIndex((m) => m.id === u.id));
    let a = base;
    if (u.role === 'striker') a = base + (idx % 2 === 0 ? 1 : -1) * (0.9 + 0.25 * Math.floor(idx / 2)) * (spacing / C.formationSpacing.line);
    if (u.role === 'support') a = base + (idx % 2 === 0 ? 0.35 : -0.35);
    return { x: target.pos.x + reach * Math.cos(a), y: target.pos.y + reach * Math.sin(a) };
  }

  separate(u: Unit) {
    const tac = this.tac(u);
    const spacing = C.formationSpacing[tac.formation as keyof typeof C.formationSpacing] ?? C.formationSpacing.line;
    if (this.v12) return;
    if (this.v11) return separateBodies(this, u, spacing);
    for (const o of this.allies()) {
      if (o.id === u.id || o.partyId !== u.partyId) continue;
      const d = dist(u.pos, o.pos);
      if (d < spacing * 0.6 && d > 0.001) {
        const a = angleTo(o.pos, u.pos);
        const push = Math.min(0.08, (spacing * 0.6 - d) / 2);
        u.pos = { x: clamp(u.pos.x + push * Math.cos(a), 0, this.init.field.w), y: clamp(u.pos.y + push * Math.sin(a), 0, this.init.field.h) };
      }
    }
  }

  // Keep the boost and its integer remainder in the snapshot. Pausing playback never re-applies a dose.
  regenerate() {
    const targeted = new Set(this.enemies().map(e => e.act?.phase === 'prep' ? e.act.target : this.enemyTarget(e)?.id));
    for (const u of this.s.units) {
      if (u.side !== 'ally' || (u.state !== 'active' && u.state !== 'withdrawing')) continue;
      const boost = u.boost;
      if (boost) {
        const duration = boost.ticks ?? ticks(H.potion.durationMs);
        const step = Math.floor(boost.amount * (boost.elapsed + 1) / duration) - Math.floor(boost.amount * boost.elapsed / duration);
        const healed = Math.min(step, u.maxHp - u.hp);
        u.hp += healed;
        const source = this.unit(boost.source);
        if (source && source !== u) source.stats.healed += healed;
        if (++boost.elapsed >= duration) u.boost = undefined;
      }
      if ((targeted.has(u.id) && !this.init.growthVersion) || u.hp >= u.maxHp) { u.naturalCarry = 0; continue; }
      const rates = regenerationEffect(this.v7 ? u.regeneration : undefined);
      // combat-1.9: raid regeneration (no relieved bonus; the laboratory may compare profiles), the character's trained factor kept
      const rg = this.v19 ? (this.init.lab?.regen ?? BALANCE.combat.calibration.regen) : null;
      const rate = targeted.has(u.id) ? rates.targeted : rg ? (this.t <= (u.relievedUntil ?? -1) ? rg.relieved : rg.free) * rates.factor
        : this.t <= (u.relievedUntil ?? -1) ? rates.relieved : rates.free;
      const gain = (u.naturalCarry ?? 0) + u.maxHp * rate * TICK / 1000;
      u.naturalCarry = gain - Math.floor(gain);
      u.hp = Math.min(u.maxHp, u.hp + Math.floor(gain));
    }
  }

  redirect(e: Unit, from: Unit, to: Unit) {
    e.focus = { id: to.id, until: this.t + ticks(H.regen.focusMs) };
    if (this.v17 && isBossUnit(e)) addAttention(e, to, BALANCE.combat.sweep.attention.taunt);
    from.relievedUntil = this.t + ticks(H.regen.reliefMs);
    to.relievedUntil = 0;
    if (e.act?.phase === 'prep' && e.act.kind === 'attack' && e.act.target === from.id) e.act.target = to.id;
  }

  openingTicks(target: Unit): number {
    const margin = BALANCE.knowledge.openingMarginMs[this.known(`monster:${target.monsterId}:interval`) ?? 'unknown'];
    return ticks(margin);
  }

  allyDecide(u: Unit) {
    const t = this.t;
    const tac = this.tac(u);
    const frac = this.hpFrac(u);
    const hasCrystal = !!u.crystal && u.crystal.count > (u.stats.crystalsUsed ?? 0);
    // Leave room between taking cover and actually leaving the fight.
    const last = this.v19 && u.seeksLast ? this.enemies().find((e) => isBossUnit(e) && goesForLast(u, e)) : undefined;
    const retreatLine = last ? 0 : Math.max(hasCrystal ? H.crystal.regroupAt : 0, u.retreatAt + (tac.withdrawal === 'early' ? C.withdrawEarly : 0));
    if (last && u.flow) u.flow.fallback = undefined;
    if (frac < retreatLine) {
      if (!this.v19 && !hasCrystal) return this.startWithdraw(u);
      // combat-1.9: its safety line takes it out of the fight first: it falls back out of every enemy's reach and
      // recovers (potion, natural regeneration) before it returns. A blow already coming at it with nothing to recover
      // with leaves only the way out its policy names: it withdraws.
      const aimed = this.enemies().some((e) => e.act?.phase === 'prep' && e.act.target === u.id);
      if (!hasCrystal && aimed && u.potions === 0 && !u.boost) return this.startWithdraw(u);
      const f = (u.flow ??= {});
      if (!f.fallback) { f.fallback = true; u.stats.fallbacks = (u.stats.fallbacks ?? 0) + 1; this.ev({ t, k: 'fallback', u: u.id }); }
    }
    if ((this.v19 || hasCrystal) && u.flow?.fallback && this.fallBack(u, frac, retreatLine)) return;
    // combat-1.9: panicked after a teammate fell: it backs away from the fight until it pulls itself together
    if (this.v19 && nerveOf(u, t) === 'panicked') { this.backAway(u); return; }
    const potionAt = C.recoveryAt[tac.recovery as keyof typeof C.recoveryAt] ?? C.recoveryAt.standard;
    if (u.potions > 0 && !u.boost && frac < potionAt) return this.begin(u, 'potion', C.potion.prepMs, null);
    if (u.role === 'support' && u.supplies > 0 && t >= u.healReady) {
      const range = C.heal.range + (tac.formation === 'tight' ? 2 : tac.formation === 'spread' ? -3 : 0);
      const hurt = this.allies().filter((a) => a.id !== u.id && !a.boost && this.hpFrac(a) < 0.6 && dist(a.pos, u.pos) <= range)
        .sort((a, b) => this.hpFrac(a) - this.hpFrac(b))[0];
      if (hurt) return this.begin(u, 'heal', C.heal.prepMs, hurt);
    }
    // combat-1.0: a counter opportunity the member has seen (the boss reeling after a cooperative parry)
    if (this.v10 && bossAllyDecide(this, u)) return;
    // combat-1.2: an ally on its way to a place asked this waiting member to step aside: one step off its path
    if (this.v12 && u.flow?.makeWay) {
      const mw = u.flow.makeWay;
      u.flow.makeWay = undefined;
      // combat-1.6: a fighter waiting at a boss chooses its waiting place off the passer's way (once per cooldown)
      const fb = this.v16 && u.flow.intent ? this.unit(u.flow.intent.target) : null;
      if (fb && t <= mw.until && mw.lane && fb.state === 'active') {
        if (frontMakeWay(this, u, fb, mw.lane)) u.stats.madeWay = (u.stats.madeWay ?? 0) + 1;
      } else if (t <= mw.until && !this.inPlace(u)) {
        const side = u.flow.side ?? 1;
        for (const sgn of [side, -side]) {
          const th = mw.dir + sgn * Math.PI / 2;
          if (this.moveToward(u, { x: u.pos.x + Math.cos(th) * 0.9, y: u.pos.y + Math.sin(th) * 0.9 })) {
            u.stats.madeWay = (u.stats.madeWay ?? 0) + 1;
            u.flow.waitAt = undefined;
            return;
          }
        }
      }
    }
    // combat-0.9: the party's mission decides where to go and which enemies are fair game; never how fast or how
    // legally (this runs only when the member is free: not in startup, post-motion, stagger or a dodge)
    const intent = this.v9 ? intentFor(this as never, u) : null;
    if (intent?.kind === 'idle') return;
    if (intent?.kind === 'move') {
      // combat-1.9: each member takes up a relayed order in its own time, and walks it at its own pace
      if (this.v19 && !orderTaken(this, u, this.s.op?.parties[u.partyId ?? '']?.active ?? null)) { this.separate(u); return; }
      this.moveToward(u, intent.to, 0, this.v19 ? paceOf(u) : 1);
      this.separate(u);
      return;
    }
    const leash = intent?.kind === 'fight' ? intent.leash : undefined;
    const pool = intent?.kind === 'fight'
      ? intent.pool.filter((e) => !leash || dist(e.pos, leash.at) <= leash.r + u.reach) : undefined;
    if (u.role === 'tank' && t >= u.tauntReady) {
      const tol = BALANCE.combat.occupancy.connectTolerance;
      const loose = (pool ?? this.enemies()).some((e) => {
        const top = this.v17 && isBossUnit(e) ? (e.attnTarget ? [e.attnTarget] : undefined) : Object.entries(e.threat).sort((a, b) => b[1] - a[1])[0];
        if (!top || top[0] === u.id || dist(e.pos, u.pos) >= 6) return false;
        // combat-1.7: only the tank taking the front claims the boss (not one resting or standing by)
        if (this.v17 && isBossUnit(e)) {
          const holder = this.unit(top[0]!);
          if (sweepRole(this, u, e, this.hpFrac(u)) !== 'defend') return false;
          if (holder && holder.role === 'tank' && holder.state === 'active' && holder.flow?.resting === undefined && dist(holder.pos, e.pos) <= reachTo(holder, e) + tol) return false;
        }
        // combat-1.6: a tank takes the boss only where it can hold it (in its own reach), and not from another tank
        // already holding it in reach — taunting from a waiting place pulls the boss off the front
        if (this.v16 && isBossUnit(e)) {
          if (dist(e.pos, u.pos) > reachTo(u, e) + tol) return false;
          const holder = this.s.units.find((x) => x.id === top[0]);
          if (holder && holder.role === 'tank' && holder.state === 'active' && dist(holder.pos, e.pos) <= reachTo(holder, e) + tol) return false;
        }
        return true;
      });
      if (loose) return this.begin(u, 'taunt', 300, null, pool ? { pool: pool.map((e) => e.id) } : {});
    }
    const target = this.pickTarget(u, pool);
    if (!target) {
      // nothing allowed in range: return to the post instead of wandering
      if (leash && dist(u.pos, leash.at) > 0.5) this.moveToward(u, leash.at);
      return;
    }
    // combat-1.1: stepped out after a technique (a ready ally takes the place), or holding a ready one for a chain
    if (this.v11 && (outTick(this, u, target) || holding(this, u))) {
      this.separate(u);
      return;
    }
    const d = dist(u.pos, target.pos);
    // supports struck from 6 m before combat-1.6 (a reach exception); from 1.6 every melee blow needs real reach
    const supportRange = u.role === 'support' && !this.v16;
    // only they stand by the party's formation; everyone else finds a place at the enemy
    const spot = supportRange ? this.formationSpot(u, target) : target.pos;
    // whether it keeps its techniques back: asked up to three times below, and nothing in between changes the answer
    let kept: boolean | undefined;
    const reserving = () => (kept ??= reservingSkill(this, u));
    const reach = supportRange ? Math.max(u.reach, 6) : this.reachOf(u, target);
    // combat-1.1: a ready Sword Skill whose authored reach covers the distance starts from here and closes the gap itself
    let lungeReady = this.v11 && u.role !== 'support' && d > reach && tac.swordSkill !== 'finisher' && !reserving()
      && u.skills.some((sk) => (u.skillReady[sk.id] ?? 0) <= t && d <= this.startRange(u, sk, target));
    let frontBasic = true;
    if (this.v16 && isBossUnit(target)) {
      // combat-1.6: the combat front (front.ts). Reading a noticed wind-up: hold still until it has decided about it
      if (u.cue?.noticed && !u.cue.decided && target.act?.instance === u.cue.inst && target.act.phase === 'prep') return;
      const want = frontWant(this, u, target, { reserving: reserving(), hpFrac: frac });
      const ft = frontTick(this, u, target, want);
      frontBasic = want.basic;
      // combat-1.8: prepare a technique for an opening it sees, or one it expects from a defender's visible clash
      if (this.v19 && strikesForLast(u, target) && strikeLast(this as never, u, target)) return;
      if (this.v18 && !want.rest && !holdsForLast(u, target) && considerAssault(this as never, u, target, { reserving: reserving() })) return;
      // combat-1.9: a repositioning walk at its own pace (out of a seen telegraph: at full speed)
      const pace = this.v19 && ft.intent.why !== 'danger' ? paceOf(u) : 1;
      if (ft.intent.mode !== 'attack') {
        if (!ft.arrived) this.approach(u, ft.at, 0, target, pace);
        else u.stats.waitTicks = (u.stats.waitTicks ?? 0) + 1;
        return;
      }
      // a lunge only along its own place (never across an ally's)
      lungeReady = lungeReady && lungeOnPlace(u, target, swingRoom(u, tac.formation));
      if (!ft.arrived && !lungeReady) {
        this.approach(u, ft.at, 0, target, pace);
        return;
      }
      if (d <= reach && strikeBlocker(u, target, this.solid())) {
        // a body on the strike line: this place is no good any more (chosen again next tick)
        u.stats.lineBlocked = (u.stats.lineBlocked ?? 0) + 1;
        if (ft.intent.mode === 'attack' && !ft.intent.committed) ft.intent.until = -1;
        return;
      }
    } else if (this.v10 && u.role !== 'support' && isBossUnit(target)) {
      // melee around a boss: take a free place on its arc, or wait just outside its reach while every place is taken
      const ap = bossApproach(this, u, target);
      if (this.v12) {
        const f = (u.flow ??= {});
        const theta = angleTo(target.pos, ap.at);
        f.claim = { target: target.id, theta, r: dist(ap.at, target.pos), t, wait: ap.wait };
        if (ap.wait && !ap.hold) { this.waitAt(u, target, ap.at); this.separate(u); return; }
      }
      if (!(lungeReady && !ap.wait) && (ap.wait || d > reach || dist(u.pos, ap.at) > 0.5)) {
        // the tick is spent moving (one step and one separation, never two)
        this.approach(u, ap.at, 0, this.v12 ? target : undefined);
        this.separate(u);
        return;
      }
    } else if (this.v12 && !supportRange) {
      // combat-1.2 around an ordinary enemy: hold or walk to a free place on its ring, or wait for one just outside
      const pl = this.placeFor(u, target);
      if (pl.wait) {
        this.waitAt(u, target, pl.at);
        return;
      }
      if (pl.ring === 2) lungeReady = false;
      if (!lungeReady && d > reach) {
        this.approach(u, pl.at, 0, target);
        return;
      }
    }
    // combat-1.2: in reach but a body stands on the strike line: find another place instead of swinging into it
    if (this.v12 && !supportRange && !(this.v16 && isBossUnit(target)) && d <= reach && strikeBlocker(u, target, this.solid())) {
      u.stats.lineBlocked = (u.stats.lineBlocked ?? 0) + 1;
      const f = (u.flow ??= {});
      f.side = (f.side === -1 ? 1 : -1);
      f.claim = undefined;
      if (!isBossUnit(target)) this.approach(u, this.placeFor(u, target).at, 0, target);
      else this.approach(u, bossApproach(this, u, target).at, 0, target);
      return;
    }
    if (this.v12 && supportRange) {
      // combat-1.2: supports of every party stand on free spots near their formation spot, not on one shared point
      const f = (u.flow ??= {});
      const others = this.allies().filter((a) => a.id !== u.id && a.flow?.standAt).map((a) => a.flow!.standAt!);
      const keep = f.standAt && dist(f.standAt, spot) < 1.5 && !others.some((q) => dist(q, f.standAt!) < 0.6) ? f.standAt : null;
      f.standAt = keep ?? freeSpotNear({ a: u, center: target.pos, r: dist(spot, target.pos), theta: angleTo(target.pos, spot), bodies: this.solid(), taken: others, field: this.init.field, ignore: target.id }).at;
      if (dist(u.pos, f.standAt) > 0.5 && (d > reach || dist(u.pos, f.standAt) > 1.5)) {
        this.approach(u, f.standAt);
        return;
      }
    } else if (!lungeReady && (d > reach || (supportRange && dist(u.pos, spot) > 1.5))) {
      this.approach(u, supportRange ? spot : target.pos, supportRange ? 0 : reach * 0.85);
      this.separate(u);
      return;
    }
    this.separate(u);
    if (this.v12 && !supportRange) {
      const f = (u.flow ??= {});
      if (f.engagedOn !== target.id) {
        f.engagedOn = target.id;
        u.stats.placeChanges = (u.stats.placeChanges ?? 0) + 1;
      }
      f.waitAt = undefined;
    }
    if (u.npcPlan && u.planStep === undefined) {
      u.planStep = 0;
      u.nextAttack = Math.max(u.nextAttack, t + u.npcPlan.delayMs / TICK);
    }
    if (t < u.nextAttack) return;
    // when to swing: "틈 노리기" waits for the enemy's opening
    const enemyBusy = target.act?.phase === 'prep' && target.act.target === u.id;
    const window = target.nextAttack - t;
    const visiblyOpen = target.staggerUntil > t || target.act?.phase === 'recover';
    if (this.v11) {
      // combat-1.1 reads only what can be seen: a wind-up aimed at this member (never the enemy's hidden next swing)
      if (tac.offense === 'cautious' && enemyBusy && !visiblyOpen) return;
    } else if (tac.offense === 'cautious' && !visiblyOpen && (enemyBusy || window < ticks(C.basicPrepMs) + this.openingTicks(target))) return;
    let guardReserve = false;
    if (this.v14 && u.role !== 'support') {
      const g = this.guardDecide(u, target, d);
      if (g === true) return;
      guardReserve = g === 'reserve';
    }
    // At the boss's last HP a basic swing cannot help. Wait for a real technique,
    // keeping the normal range, space, preparation, cooldown and interrupt checks.
    if (target.requiresSkillFinish && target.hp <= 1) {
      if (this.v18) {
        const p = pickSkill(this as never, u, target, { opening: seenOpening(this as never, u, target), anticipating: false });
        if (p && !p.blocked && p.walk <= 0.05) prepare(this as never, u, target, p, 'direct');
      } else {
        const finisher = u.skills.find(s => (u.skillReady[s.id] ?? 0) <= t && d <= this.startRange(u, s, target));
        if (finisher) {
          u.stats.skillsUsed++;
          this.begin(u, 'skill', finisher.startupMs, target, { skill: finisher });
        }
      }
      return;
    }
    // Sword Skill choice
    // A scheduled action is a preference. Safety, directives and cooldowns retain priority.
    const cursor = u.planStep ?? 0;
    const step = u.npcPlan?.steps[cursor % u.npcPlan.steps.length];
    if (u.npcPlan) u.planStep = cursor + 1;
    let ready = (!step && u.role === 'support') || (this.v10 && reservingSkill(this, u)) ? [] : u.skills.filter((s) =>
      (!step || s.id === step) && (u.skillReady[s.id] ?? 0) <= t);
    // combat-1.1: a timeline step is a preference. When its step is a basic swing or its technique is not ready while
    // another is, the member may adapt (adaptability); a rigid novice keeps to the timeline.
    if (this.v11 && step && !ready.length && u.role !== 'support' && !reservingSkill(this, u)) {
      const other = u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= t);
      const adapt = Math.max(0.1, Math.min(0.9, 0.4 + 0.08 * ((u.attributes?.adaptability ?? BALANCE.creation.baseAttribute) - BALANCE.creation.baseAttribute)));
      if (other.length && this.rng.next() < adapt) {
        ready = other;
        u.stats.planDeviations = (u.stats.planDeviations ?? 0) + 1;
      }
    }
    // combat-1.4: a technique kept back for the next swing is not spent on this one
    if (guardReserve) ready = [];
    // combat-1.8: at a boss, techniques go through preparation (considerAssault above), never straight to execution
    if (this.v18 && isBossUnit(target)) ready = [];
    // combat-1.1: from beyond weapon reach only a technique that closes the distance itself is a choice
    if (this.v11 && d > reach) ready = ready.filter((s) => d <= this.startRange(u, s, target));
    // combat-1.2: nothing ready while an ally with a technique ready waits for a place here: give this one up
    if (this.v12 && !(this.v16 && isBossUnit(target)) && !ready.length && u.role !== 'tank' && u.role !== 'support' && d <= reach && !u.skills.some((s) => (u.skillReady[s.id] ?? 0) <= t)) {
      const mine = engagementValue(this, u, target, true);
      const better = waitingFor(this, target).some((a) => a.id !== u.id && a.skills.some((s) => (a.skillReady[s.id] ?? 0) <= t + 3)
        && engagementValue(this, a, target, false) > mine);
      if (better && this.rng.next() < giveWayChance(u.attributes)) {
        const f = (u.flow ??= {});
        const next = Math.min(...u.skills.map((s) => u.skillReady[s.id] ?? 0));
        f.outUntil = t + ticks(Math.min(BALANCE.combat.flow.yieldMaxOutMs, Math.max(600, (next - t) * TICK)));
        f.claim = undefined;
        u.stats.gaveWay = (u.stats.gaveWay ?? 0) + 1;
        u.stats.yields = (u.stats.yields ?? 0) + 1;
        return;
      }
    }
    // known affinity steers the pick: a technique the target is weak to first, one it resists only as a last resort
    const skill = this.v2
      ? ready.find((s) => this.knownBand(target, s.pattern) === 'weak') ?? ready.find((s) => this.knownBand(target, s.pattern) !== 'resist') ?? ready[0]
      : ready[0];
    if (skill && this.v11) {
      // a visible wind-up at this member that would land before the technique: not now
      const exposed = enemyBusy && !visiblyOpen && target.act!.until <= t + ticks(skill.startupMs);
      const use = tac.swordSkill === 'aggressive' ? true
        : tac.swordSkill === 'finisher' ? this.hpFrac(target) < C.finisherAt
          : !exposed;
      const policy = asTimingPolicy(tac.timing);
      // the opening as this member reads it: a stagger it can see, or a boss recovery it knows (never the hidden end);
      // landing together only pays when its own impact still falls inside it
      const openMs = target.staggerUntil > t ? (target.staggerUntil - t) * TICK : isBossUnit(target) ? recoveryOpening(this, u, target) : 0;
      const burst = openMs >= skill.startupMs;
      const allowed = use && (policy !== 'opportunistic' || burst || !target.act);
      if (allowed && d <= this.startRange(u, skill, target)) {
        if (timeTechnique(this, u, target, skill.startupMs, burst) === 'hold') {
          if (u.npcPlan) u.planStep = cursor;
          this.separate(u);
          return;
        }
        if (this.v18) {
          // combat-1.8: the technique whose space is free (a narrower one if the preferred one has no room), prepared
          const p = pickSkill(this as never, u, target, { opening: seenOpening(this as never, u, target), anticipating: false });
          if (p && !p.blocked && p.walk <= 0.05) return prepare(this as never, u, target, p, 'direct');
          if (p?.blocked) u.stats.roomDenied = (u.stats.roomDenied ?? 0) + 1;
        } else {
          u.stats.skillsUsed++;
          return this.begin(u, 'skill', skill.startupMs, target, { skill });
        }
      }
    } else if (skill) {
      const preparing = this.v5 && tac.switch !== 'off' ? this.allies().find(a => a.id !== u.id && a.partyId === u.partyId &&
        a.act?.kind === 'skill' && a.act.phase === 'prep' && a.act.target === target.id && a.act.until > t) : undefined;
      const interrupt = this.v5 && target.act?.ability?.swordSkill && target.act.phase === 'prep' && t + ticks(skill.startupMs) < target.act.until;
      const opening = interrupt || !!preparing || target.staggerUntil > t || target.act?.phase === 'recover'
        || window >= ticks(skill.startupMs + skill.postMs) + this.openingTicks(target);
      const use = tac.swordSkill === 'aggressive' ? true
        : tac.swordSkill === 'finisher' ? this.hpFrac(target) < C.finisherAt
          : opening;
      if (use) {
        if (tac.switch === 'disciplined' && preparing?.act && !interrupt) {
          const start = preparing.act.until + ticks(H.switch.relayGapMs) - ticks(skill.startupMs);
          if (start > t && start - t <= ticks(H.switch.windowMs)) {
            if (u.npcPlan) u.planStep = cursor;
            u.nextAttack = start;
            return;
          }
        }
        u.stats.skillsUsed++;
        return this.begin(u, 'skill', skill.startupMs, target, { skill });
      }
    }
    if (this.v11 && d > reach) {
      // came for a lunge it did not take after all: close in normally
      if (this.v16 && isBossUnit(target) && u.flow?.intent) {
        const it = u.flow.intent;
        this.approach(u, { x: target.pos.x + Math.cos(it.theta) * it.r, y: target.pos.y + Math.sin(it.theta) * it.r }, 0, target);
        return;
      }
      if (this.v12 && !isBossUnit(target)) this.approach(u, this.placeFor(u, target).at, 0, target);
      else this.moveToward(u, target.pos, reach * 0.85);
      this.separate(u);
      return;
    }
    // combat-1.6: at a boss a basic swing is taken on an opening (or by the one holding it), not whenever in reach
    if (!frontBasic) return;
    this.begin(u, 'attack', C.basicPrepMs, target);
  }

  /** What the ways of fighting make of this tick (A67): who was missed, who guarded, whose technique landed; then the blows that follow. */
  waysTick(from: number) {
    const t = this.t, W = BALANCE.ways;
    const echo = (u: Unit, target: string, power: number, way: MomentId, ms: number) => { (u.echoes ??= []).push({ at: t + ticks(ms), target, power, way }); };
    for (const e of this.events.slice(from)) {
      if (e.k !== 'hit' && e.k !== 'avoid') continue;
      const u = this.unit(e.target), by = this.unit(e.u);
      if (u?.side === 'ally' && u.wayRun && by?.side === 'enemy' && e.k === 'avoid' && e.res !== 'miss' && e.res !== 'blocked') {
        wayFaced(u.ways, u.wayRun, `${by.monsterId}:basic`);
        if (e.res === 'parry') { if (hasWay(u.ways, 'riposte')) echo(u, by.id, W.riposte.power, 'riposte', 300); } else u.wayRun.sure = true;
      } else if (u?.side === 'ally' && u.wayRun && by?.side === 'enemy' && e.k === 'hit' && !e.dot) {
        wayFaced(u.ways, u.wayRun, `${by.monsterId}:${e.ability ?? 'basic'}`);
        if (e.res !== 'guard' && e.res !== 'deflect') wayHurt(u.wayRun);
        else if (hasWay(u.ways, 'riposte')) echo(u, by.id, W.riposte.power, 'riposte', 300);
      } else if (by?.side === 'ally' && e.k === 'hit' && e.skill && !e.dot && u?.state === 'active') {
        if (by.martial !== undefined && t >= (by.fistAt ?? 0)) {
          by.fistAt = t + ticks(FIST_EVERY_MS);
          echo(by, u.id, followingBlow(by.martial), 'martialArts', 300);
        }
        for (const a of this.allies()) {
          if (!a.wayRun || a.partyId !== by.partyId || (a !== by && a.act?.kind === 'skill') || dist(a.pos, u.pos) > this.reachOf(a, u) + BALANCE.combat.occupancy.connectTolerance) continue;
          if (wayLinks(a.ways, a.wayRun, t * TICK)) echo(a, u.id, W.link.power, 'link', 300);
        }
      }
    }
    for (const u of this.s.units) {
      if (!u.echoes?.length) continue;
      const due = u.echoes.filter((e) => t >= e.at);
      if (!due.length) continue;
      u.echoes = u.echoes.filter((e) => t < e.at);
      for (const e of due) {
        const target = this.unit(e.target);
        if (u.state === 'active' && target?.state === 'active' && dist(u.pos, target.pos) <= this.reachOf(u, target) + BALANCE.combat.occupancy.connectTolerance) this.echoBlow(u, target, e);
      }
    }
  }
  /** One blow outside the order of attacks: an ordinary one of this power that finds its mark. */
  echoBlow(u: Unit, target: Unit, e: WayEcho) {
    if (e.dmg != null) { this.wayWound(u, target, e.dmg, e.way); return; }
    const aff = u.pattern ? target.affinity?.[u.pattern] ?? 1 : 1;
    const sunder = target.sunder && target.sunder.until > this.t ? target.sunder.pct : 0;
    const raw = u.atk * e.power * (u.role === 'support' ? 0.6 : 1) * aff * weaponImpact(u, false) - target.def * (1 - sunder);
    this.wayWound(u, target, raw, e.way);
    if (target.state === 'active' && this.v13) this.impact(u, { kind: 'attack', phase: 'recover', until: this.t, target: target.id }, target, this.v10 && isBossUnit(target));
  }
  wayWound(u: Unit, target: Unit, raw: number, way: MomentId) {
    const dmg = this.damage(target, Math.max(1, Math.round(raw)), u);
    if (!dmg) return;
    target.threat[u.id] = (target.threat[u.id] ?? 0) + dmg * (u.role === 'tank' ? 1.6 : 1);
    noteWay(u.stats.ways ??= {}, way, dmg);
    this.ev({ t: this.t, k: 'hit', u: u.id, target: target.id, dmg, res: 'hit', way });
  }

  defenseMods(u: Unit) {
    return C.defense[this.tac(u).defense as keyof typeof C.defense] ?? C.defense.standard;
  }

  resolve(u: Unit) {
    const act = u.act!;
    const t = this.t;
    const target = this.unit(act.target);
    switch (act.kind) {
      case 'potion': {
        if (u.boost) return this.recover(u, 300);
        // combat-1.9: raid potions are finite and slow (calibration.potion, or the laboratory's profile)
        const pot = this.v19 ? (this.init.lab?.potion ?? BALANCE.combat.calibration.potion) : null;
        const amount = Math.round(u.maxHp * (pot ? pot.healFraction : this.v6 ? H.potion.healFraction : C.potion.fraction));
        u.potions--;
        u.stats.potionsUsed++;
        if (this.v6) u.boost = { source: u.id, amount, elapsed: 0, ...(pot ? { ticks: ticks(pot.durationMs) } : {}) };
        else u.hp = Math.min(u.maxHp, u.hp + amount);
        this.ev({ t, k: 'potion', u: u.id, amount, ...(this.v6 && { overMs: pot ? pot.durationMs : H.potion.durationMs }) });
        return this.recover(u, 300);
      }
      case 'heal': {
        u.healReady = t + ticks(C.heal.everyMs);
        if (target && !target.boost && target.state === 'active') {
          const amount = Math.round(target.maxHp * C.heal.fraction);
          u.supplies--;
          u.stats.suppliesUsed++;
          const potMs = this.v19 ? (this.init.lab?.potion ?? BALANCE.combat.calibration.potion).durationMs : H.potion.durationMs;
          if (this.v6) target.boost = { source: u.id, amount, elapsed: 0, ...(this.v19 ? { ticks: ticks(potMs) } : {}) };
          else {
            u.stats.healed += Math.min(amount, target.maxHp - target.hp);
            target.hp = Math.min(target.maxHp, target.hp + amount);
          }
          this.ev({ t, k: 'heal', u: u.id, target: target.id, amount, ...(this.v6 && { overMs: potMs }) });
        }
        return this.recover(u, 400);
      }
      case 'taunt': {
        u.tauntReady = t + ticks(C.tauntEveryMs);
        for (const e of this.enemies()) if (dist(e.pos, u.pos) < 6 && (!u.act?.pool || u.act.pool.includes(e.id))) {
          e.threat[u.id] = (e.threat[u.id] ?? 0) + C.tauntThreat + Math.max(0, ...Object.values(e.threat));
          // combat-1.7: a taunt is a bounded claim on a boss's attention, not a lock
          if (this.v17 && isBossUnit(e)) addAttention(e, u, BALANCE.combat.sweep.attention.taunt);
        }
        this.ev({ t, k: 'taunt', u: u.id });
        return this.recover(u, 300);
      }
      case 'attack':
      case 'skill':
        if (this.v17 && u.side === 'ally' && act.kind === 'skill' && u.sweepDefense?.mode === 'clash' && u.sweepDefense.started) {
          // combat-1.7: a technique ready before the blade arrives waits in the bind for it, up to its timing window past
          // the moment the defender expected; then it goes on as an ordinary strike
          const sd = u.sweepDefense;
          const boss = this.unit(sd.caster);
          const run = boss?.act?.sweep;
          if (boss && run && boss.act!.instance === sd.inst && run.stopped === undefined && !run.hit.includes(u.id)
              && t * TICK <= sd.atMs + parryWindowMs(u.attributes)) {
            act.until = t + 1;
            return;
          }
          u.sweepDefense = undefined;
        }
        if (this.v14 && u.side === 'ally' && act.kind === 'skill' && u.flow?.guard && target?.state === 'active' && target.act?.phase === 'prep'
            && target.act.until === u.flow.guard.key && target.act.until > t && (target.act.until - t) * TICK <= parryWindowMs(u.attributes)) {
          // combat-1.4: early for a defensive clash, within its window: the blade waits in the bind for the blow
          u.flow.guard.errMs = -(target.act.until - t) * TICK;
          act.until = target.act.until;
          return;
        }
        if (u.side === 'ally') return this.allyStrike(u, act, target);
        return this.enemyStrike(u, target);
      case 'ability':
        return this.enemyAbility(u, act);
      case 'parry':
        // the blow never came (the boss fell or changed course): lower the guard
        u.parryPlan = undefined;
        return this.recover(u, 200);
    }
  }

  allyStrike(u: Unit, act: Act, target: Unit | null, clash: boolean | 'group' = false) {
    const t = this.t;
    if (this.v14 && clash !== 'group' && u.flow?.guard) u.flow.guard = undefined;
    const interval = u.intervalMs * this.defenseMods(u).interval * (u.wayRun ? wayInterval(u.ways, u.wayRun, target ? this.hpFrac(target) : 1) : 1);
    // Basic swings have a short follow-through (the body is free to move); a Sword Skill locks the body in post-motion.
    const fx = act.skill?.effect;
    const recoverMs = act.skill ? act.skill.postMs * wayPost(u.ways) : C.basicFollowMs;
    if (act.skill) u.skillReady[act.skill.id] = t + ticks((act.skill.startupMs + act.skill.postMs) * C.swordSkillCooldownFactor);
    u.nextAttack = t + ticks(act.skill ? act.skill.postMs : Math.max(TICK, interval - C.basicPrepMs));
    const supportRange = u.role === 'support' && !this.v16;
    const reach = supportRange ? Math.max(u.reach, 6) : target ? this.reachOf(u, target) : u.reach;
    const tolerance = this.v12 && !supportRange ? reach + BALANCE.combat.occupancy.connectTolerance : reach * 1.4;
    if (!target || target.state !== 'active' || dist(u.pos, target.pos) > tolerance) {
      this.ev({ t, k: 'avoid', u: u.id, target: act.target ?? '', res: 'miss' });
      return this.recover(u, recoverMs);
    }
    // combat-1.2: a body that moved onto the strike line during the startup takes the blade's path away
    if (this.v12 && !supportRange && strikeBlocker(u, target, this.solid())) {
      u.stats.obstructed = (u.stats.obstructed ?? 0) + 1;
      this.ev({ t, k: 'avoid', u: u.id, target: target.id, res: 'blocked' });
      return this.recover(u, recoverMs);
    }
    // combat-1.8: the technique's actual space at impact: a body or another blade in the way stops it
    if (this.v18 && act.kind === 'skill' && act.skill && clash !== 'group') {
      const by = actualInterference(this as never, u, target);
      if (by) {
        u.stats.interference = (u.stats.interference ?? 0) + 1;
        this.ev({ t, k: 'avoid', u: u.id, target: target.id, res: 'blocked' });
        return this.recover(u, recoverMs);
      }
    }
    // combat-1.4: a blade met in a defensive clash is not evaded (the enemy is committed to its swing)
    const executed = act.pattern ?? act.skill?.pattern ?? u.pattern;
    const hitBonus = executed ? this.init.bonuses?.[u.id]?.hit[executed] ?? 0 : 0;
    const evade = target.sidestepProfile
      ? sidestep(target.sidestepProfile, executed, u.attributes?.agility, !!target.act || target.staggerUntil > t)
      : target.evade;
    if (clash !== 'group' && this.rng.next() < evade - hitBonus && !(u.wayRun?.sure && hasWay(u.ways, 'slip'))) {
      this.ev({ t, k: 'avoid', u: u.id, target: target.id, res: 'evade' });
      return this.recover(u, recoverMs);
    }
    const windup = this.v6 && target.act?.phase === 'prep' && (target.act.kind === 'attack' || target.act.kind === 'ability');
    const punish = windup || (target.act?.phase === 'recover' && target.act.kind === 'ability');
    let dmg: number;
    if (this.v2) {
      const power = act.skill ? C.swordSkillPower * act.skill.power : u.role === 'support' ? 0.6 : 1;
      const hits = act.skill?.hits ?? 1;
      const pattern = act.pattern ?? act.skill?.pattern ?? u.pattern;
      const aff = pattern ? target.affinity?.[pattern] ?? 1 : 1;
      // Defence reduction affects the party, penetration only the current strike.
      const sunder = target.sunder && target.sunder.until > t ? target.sunder.pct : 0;
      const def = target.def * (1 - sunder) * (fx?.kind === 'pierce' ? 1 - fx.pct : 1);
      // each hit is reduced by defence separately
      dmg = hits * Math.max(1, (u.atk * power * aff * (0.9 + this.rng.next() * 0.2) * (1 + this.legacyLevelScale * (u.level - target.level))) / hits - def);
      if (fx?.kind === 'opener' && u.stats.dmgDealt === 0) dmg *= 1 + fx.pct;
      // seeing how the target takes a pattern: one observation per battle per monster type and pattern
      const fact = pattern && target.monsterId ? `monster:${target.monsterId}:affinity:${pattern}` : null;
      if (fact && !this.s.observations[fact]) this.obs(fact);
    } else {
      const power = act.skill ? 2 * act.skill.power : u.role === 'support' ? 0.6 : 1;
      dmg = u.atk * power * (0.9 + this.rng.next() * 0.2) * (1 + this.legacyLevelScale * (u.level - target.level)) - target.def;
    }
    const enemySkill = this.v5 && target.act?.ability?.swordSkill;
    if (clash === 'group') dmg *= 1; // combat-1.4: the incoming blow is resolved once for the whole group
    else if (clash) {
      // Defend before applying outgoing damage, including lethal hits and phase changes.
      const incoming = target.act!;
      if (incoming.kind === 'ability') this.enemyAbility(target, incoming, u);
      else {
        this.defend(target, u, null, true);
        this.recover(target, 300);
      }
    } else if (windup) dmg *= enemySkill ? H.punish.swordWindup : H.punish.windup;
    else if (enemySkill) dmg *= target.act?.phase === 'prep' ? H.startupHitMult : H.counterHitMult;
    else if (punish) dmg *= 1.3;
    if (this.v8) dmg *= weaponImpact(u, clash !== false);
    const worn = !!u.hands?.length && !u.bare && (u.weaponDurability ?? 1) <= 0;
    const bossRules = this.v10 && isBossUnit(target);
    // combat-1.7: a Sword Skill landing while the boss is off balance after a full clash (never the one that opened it:
    // that resolved at the clash, before the window)
    const vuln = this.v17 && bossRules && act.skill && clash !== 'group' && vulnerable(target, t)
      ? (this.v19 ? BALANCE.combat.calibration.pacing.swordSkillDamageMultiplier : BALANCE.combat.sweep.vulnerability.swordSkillDamageMultiplier) : 1;
    dmg *= vuln;
    // combat-1.3: a Switch follows a partner's technique that landed moments ago, whether or not the target staggered
    const previous = !clash && this.v5 && act.skill && this.tac(u).switch !== 'off'
      && (this.v13 || target.staggerUntil > t || (bossRules && target.act?.phase === 'recover'))
      ? this.allies().find(a => a.id !== u.id && a.partyId === u.partyId && a.act?.kind === 'skill' &&
          a.act.phase === 'recover' && a.act.target === target.id && a.act.struckAt != null && a.act.struckAt < t
          && (!this.v13 || t - a.act.struckAt <= ticks(H.switch.windowMs)))
      : undefined;
    if (previous) {
      // A real follow-up occupies the partner's own cooldown and can miss or be interrupted.
      previous.act!.struckAt = undefined;
      const outgoing = previous.act!.skill?.effect;
      if (outgoing?.kind === 'quickSwitch') {
        previous.act!.until = Math.max(t + 1, previous.act!.until - ticks(outgoing.ms));
        previous.nextAttack = Math.min(previous.nextAttack, previous.act!.until);
      }
      if (this.v6) this.redirect(target, previous, u);
      dmg *= C.switchPower;
      target.threat[previous.id] = (target.threat[previous.id] ?? 0) * (1 - H.switch.hateDrop);
      target.threat[u.id] = Math.max(0, ...Object.values(target.threat));
      u.stats.switches++;
      // The hit carries the damage. The switch event only marks the handover.
      this.ev({ t, k: 'switch', u: previous.id, partner: u.id, target: target.id, dmg: 0 });
    }
    const beside = hasWay(u.ways, 'sweep') ? this.enemies().filter((e) => e !== target && e.state === 'active'
      && dist(e.pos, u.pos) <= this.reachOf(u, e) + BALANCE.combat.occupancy.connectTolerance).slice(0, BALANCE.ways.sweep.wings) : [];
    const own = u.wayRun ? wayBlow(u.ways, u.wayRun, { skill: act.kind === 'skill', foe: this.hpFrac(target), beside: beside.length > 0, target: target.id,
      open: punish || target.staggerUntil > t || target.act?.phase === 'recover' || vuln > 1 }) : null;
    if (own) dmg *= own.mult;
    dmg = Math.max(1, Math.round(dmg));
    dmg = this.damage(target, dmg, u, { skill: act.kind === 'skill' ? act.skill?.id : undefined });
    if (vuln > 1) { u.stats.vulnHits = (u.stats.vulnHits ?? 0) + 1; u.stats.vulnDamage = (u.stats.vulnDamage ?? 0) + dmg; }
    // combat-1.7: a Sword Skill that met the boss's weapon in a clash ('met': full damage, unlike a weapon clash)
    const res = clash === 'group' && this.v17 ? 'met' as const : clash ? 'clash' as const : punish ? 'punish' as const : 'hit' as const;
    this.ev({ t, k: 'hit', u: u.id, target: target.id, dmg, res, ...(act.skill ? { skill: act.skill.id } : {}), ...(vuln > 1 ? { vuln: true } : {}), ...(own?.by && { way: own.by }) });
    if (own) {
      if (own.by) noteWay(u.stats.ways ??= {}, own.by, dmg * own.extra);
      if (own.by === 'lead' && !isBossUnit(target)) target.nextAttack = Math.max(target.nextAttack, t) + ticks(BALANCE.ways.lead.staggerMs);
      wayStruck(u.wayRun!, target.id);
      for (const e of beside) this.wayWound(u, e, dmg * BALANCE.ways.sweep.share, 'sweep');
      if (act.kind === 'attack' && hasWay(u.ways, 'again') && target.state === 'active') (u.echoes ??= []).push({ at: t + ticks(300), target: target.id, power: BALANCE.ways.again.power, dmg: dmg * BALANCE.ways.again.power, way: 'again' });
    }
    target.threat[u.id] = (target.threat[u.id] ?? 0) + dmg * (u.role === 'tank' ? 1.6 : 1);
    if (worn) this.breakWeapon(u);
    if (fx && target.state === 'active') {
      // Stagger and crush use the existing impact/poise model. Bosses retain their interrupt rules.
      const threat = target.threat[u.id] ?? 0;
      if (fx.kind === 'taunt') target.threat[u.id] = threat + fx.hate;
      if (fx.kind === 'vanish') target.threat[u.id] = threat * (1 - fx.pct);
      if (fx.kind === 'evade') u.sidestep = { pct: fx.pct, until: t + ticks(fx.ms) };
      if (fx.kind === 'armorBreak' && (!target.sunder || target.sunder.until <= t || fx.pct >= target.sunder.pct))
        target.sunder = { pct: fx.pct, until: t + ticks(fx.ms) };
      if (fx.kind === 'bleed') (target.wounds ??= []).push({
        by: u.id, skill: act.skill!.id, start: t, duration: ticks(fx.ms), damage: Math.round(dmg * fx.pct), paid: 0,
      });
    }
    if (bossRules) {
      // combat-1.0 boss: ordinary Sword Skills only wear down poise; a counter inside the window staggers it
      if (!clash && act.skill && target.state === 'active') {
        act.struckAt = t;
        bossHitRules(this, u, act, target);
      }
      if (this.v13 && !clash && target.state === 'active') this.impact(u, act, target, true);
    } else if (this.v13) {
      // combat-1.3: every blow carries impact; only a broken poise staggers (and cuts a breakable wind-up)
      // combat-1.4: a defensive clash meets the wind-up, so its impact counts against it
      if ((!clash || clash === 'group') && target.state === 'active') {
        if (act.skill) act.struckAt = t;
        this.impact(u, act, target, false);
      }
    } else if (!clash && act.skill && target.state === 'active') {
      // a Sword Skill rocks the enemy: its next swing is delayed and a partner can switch in
      target.staggerUntil = t + ticks(C.staggerMs);
      target.nextAttack = Math.max(target.nextAttack, target.staggerUntil);
      if (this.v5) act.struckAt = t;
      if (target.act?.phase === 'prep' && (target.act.kind === 'attack' || enemySkill)) {
        if (enemySkill) this.ev({ t, k: 'cut', u: target.id, skill: target.act.ability!.id });
        target.act = null;
      }
      this.ev({ t, k: 'stagger', u: target.id, until: target.staggerUntil });
      if (!this.v5 && this.tac(u).switch === 'on') this.trySwitch(u, target);
    }
    this.recover(u, recoverMs);
  }

  /** combat-1.4: a blow that members may meet together (single-target swings and techniques; never a boss's authored pattern or an area) */
  guardable(e: Unit): boolean {
    const b = e.act;
    if (!b || b.phase !== 'prep' || b.boss || !b.target) return false;
    if (b.kind === 'attack') return true;
    return b.kind === 'ability' && !!b.ability && !b.ability.unblockable && !b.ability.shape && !b.area;
  }

  /**
   * combat-1.4: a free member sees a wind-up from the enemy it fights (aimed at itself or at an ally) and may meet it
   * with a Sword Skill timed by its own reading of the contact. It weighs its own contribution, what others already
   * committed (visible), the blow's weight, its health, cooperation and judgment. Returns true when it acted or holds.
   */
  guardDecide(u: Unit, e: Unit, d: number): boolean | 'reserve' {
    const t = this.t;
    if (!this.guardable(e)) return this.guardAhead(u, e, d);
    const b = e.act!;
    const key = `${e.id}@${b.until}`;
    const f = (u.flow ??= {});
    if (f.guardSeen === key) return false;
    f.guardSeen = key;
    const G = BALANCE.combat.guardClash;
    const BASEA = BALANCE.creation.baseAttribute;
    const a = u.attributes;
    const victim = b.target === u.id;
    // noticing a wind-up aimed at someone else (cooperation, observation)
    if (!victim && this.rng.next() >= allyAttention(a)) return false;
    const err = (this.rng.next() * 2 - 1) * guardReadErrMs(a);
    const estMs = b.until * TICK + err;
    const ready = u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= t && d <= this.startRange(u, s, e) && estMs - t * TICK >= s.startupMs - 50);
    if (!ready.length || weaponParry(u) < BALANCE.combat.boss.parry.minWeapon) return false;
    const skill = ready.reduce((best, s) => (guardContribution(u, s, G.expectedQuality) > guardContribution(u, best, G.expectedQuality) ? s : best));
    const self = guardContribution(u, skill, G.expectedQuality);
    const need = guardWeight(e, b.ability?.power ?? 1);
    const committed = this.allies().filter((x) => x.id !== u.id && x.flow?.guard?.e === e.id && x.flow.guard.key === b.until && x.act?.kind === 'skill');
    const have = committed.reduce((n, x) => n + guardContribution(x, x.act!.skill!, G.expectedQuality), 0);
    // restraint: a defence already strong enough does not want more blades in it
    if (!victim && have >= need * 1.1) return false;
    const hp = u.hp / u.maxHp;
    if (!victim && hp < 0.35) return false;
    const lean = G.joinBase + G.joinPerCooperation * ((a?.cooperation ?? BASEA) - BASEA) + G.joinPerJudgment * ((a?.judgment ?? BASEA) - BASEA)
      + (victim ? 0.35 : 0) + (have > 0 && have + self >= need ? 0.25 : 0) - (self < need * 0.25 ? 0.3 : 0);
    if (this.rng.next() >= Math.max(0.05, Math.min(0.95, lean))) return false;
    const startMs = estMs - skill.startupMs;
    if (startMs > t * TICK + TICK) {
      // too early: keep still and look again next tick (the decision stands, the start waits)
      f.guardSeen = undefined;
      u.nextAttack = Math.max(u.nextAttack, t + 1);
      return true;
    }
    f.guard = { e: e.id, key: b.until };
    u.stats.skillsUsed++;
    u.stats.guardJoins = (u.stats.guardJoins ?? 0) + 1;
    this.begin(u, 'skill', skill.startupMs, e, { skill });
    return true;
  }

  /**
   * combat-1.4: before the wind-up. A member who has watched this enemy swing (its visible rhythm: when wind-ups began
   * and how long they took; never its hidden next swing) times a technique so its contact meets the next one. Its
   * reading has an error (timing sense, observation); restraint (judgment, composure) lets it hold briefly for the
   * moment. If the swing comes elsewhen, the technique simply lands as an attack.
   */
  guardAhead(u: Unit, e: Unit, d: number): boolean | 'reserve' {
    const t = this.t;
    const r = e.rhythm;
    const b = e.act;
    if (!r || r.periods.length < 1 || r.lastPrep < 0 || (b && b.phase === 'prep')) return false;
    const f = (u.flow ??= {});
    if (f.guard?.e === e.id) return false;
    const G = BALANCE.combat.guardClash;
    const BASEA = BALANCE.creation.baseAttribute;
    const a = u.attributes;
    const key = `${e.id}~${r.lastPrep}`;
    const period = [...r.periods].sort((x, y) => x - y)[Math.floor(r.periods.length / 2)]!;
    // a call from an ally in earshot: meet the next swing together at the caller's reading (own timing error on top)
    const call = r.call?.key === key && r.call.by !== u.id ? r.call : undefined;
    const caller = call ? this.unit(call.by) : undefined;
    if (call && caller && f.guardHeard !== key && dist(caller.pos, u.pos) <= BALANCE.combat.boss.parry.callRadius) {
      f.guardHeard = key;
      f.guardSeen = key;
      f.guardAt = undefined;
      const lean = G.joinBase + G.callBonus + G.joinPerCooperation * ((a?.cooperation ?? BASEA) - BASEA) + G.joinPerJudgment * ((a?.judgment ?? BASEA) - BASEA);
      if (this.rng.next() < Math.max(0.05, Math.min(0.95, lean))) f.guardAt = call.at + (this.rng.next() * 2 - 1) * guardReadErrMs(a) * G.callErrMult;
    }
    // this member's reading of the next contact (rolled once per expected swing)
    if (f.guardSeen !== key) {
      f.guardSeen = key;
      f.guardAt = undefined;
      if (this.rng.next() >= allyAttention(a)) return false;
      const err = (this.rng.next() * 2 - 1) * guardReadErrMs(a) * G.predictErrMult;
      f.guardAt = (r.lastPrep + period + r.prepTicks) * TICK + err;
      const lean = G.joinBase + G.joinPerCooperation * ((a?.cooperation ?? BASEA) - BASEA) + G.joinPerJudgment * ((a?.judgment ?? BASEA) - BASEA)
        + G.holdPerComposure * ((a?.composure ?? BASEA) - BASEA);
      if (this.rng.next() >= Math.max(0.05, Math.min(0.95, lean))) f.guardAt = undefined;
    }
    if (f.guardAt === undefined) return false;
    const contactMs = f.guardAt;
    const ready = u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= t && d <= this.startRange(u, s, e) && weaponParry(u) >= BALANCE.combat.boss.parry.minWeapon);
    if (!ready.length) return false;
    const lead = (s: { startupMs: number }) => contactMs - t * TICK - s.startupMs;
    // the technique whose startup fits the moment now, else the one that fits soonest (hold for it)
    const now = ready.filter((s) => Math.abs(lead(s)) <= TICK / 2 + 1);
    const need = guardWeight(e, 1);
    const committed = this.allies().filter((x) => x.id !== u.id && x.flow?.guard?.e === e.id && x.act?.kind === 'skill' && x.act.phase === 'prep');
    const have = committed.reduce((n, x) => n + guardContribution(x, x.act!.skill!, G.expectedQuality), 0);
    if (have >= need * 1.1) { f.guardAt = undefined; return false; }
    if (now.length) {
      const skill = now.reduce((best, s) => (guardContribution(u, s, 1) > guardContribution(u, best, 1) ? s : best));
      f.guard = { e: e.id, key: -1 };
      if (!r.call || r.call.key !== key) {
        // the first to commit calls it: allies in earshot hear when this member thinks the blow lands
        r.call = { key, at: contactMs, by: u.id };
        this.ev({ t, k: 'guardCall', u: u.id, target: e.id });
      }
      f.guardAt = undefined;
      u.stats.skillsUsed++;
      u.stats.guardJoins = (u.stats.guardJoins ?? 0) + 1;
      this.begin(u, 'skill', skill.startupMs, e, { skill });
      return true;
    }
    const soon = Math.min(...ready.map(lead).filter((x) => x > 0));
    if (!Number.isFinite(soon)) { f.guardAt = undefined; return false; }
    // hold briefly for the moment; earlier, keep the technique back and swing only what ends before it is due
    if (soon <= G.holdMaxMs) return true;
    return soon <= G.reserveMaxMs ? (u.intervalMs * this.defenseMods(u).interval <= soon - TICK ? 'reserve' : true) : false;
  }

  /**
   * combat-1.4: every guardable blow landing this tick is met by the members whose techniques reach it now (on time,
   * or early and held into the bind). Each is judged on its own: in place and in reach, a clear line, a weapon that can
   * meet it, not disrupted, timing inside its window. Successful members mitigate together; what is left of the blow
   * is shared by real contribution. Failed or late members add nothing (their techniques go on as ordinary strikes).
   */
  guardClashes() {
    const t = this.t;
    const G = BALANCE.combat.guardClash;
    const P = BALANCE.combat.boss.parry;
    for (const e of this.enemies()) {
      const b = e.act;
      if (!b || b.until > t || !this.guardable(e)) continue;
      const victim = this.unit(b.target);
      const members = this.allies().filter((u) => u.state === 'active' && u.act?.kind === 'skill' && u.act.phase === 'prep' && u.act.target === e.id
        && ((u.flow?.guard?.e === e.id && u.flow.guard.key === b.until) || (u.id === b.target && u.act.until <= t)));
      if (!members.length) continue;
      const ok: { u: Unit; c: number }[] = [];
      const joined: string[] = [];
      for (const u of members) {
        const act = u.act!;
        if (act.until > t) {
          // still in its startup when the blow lands: late, adds nothing
          this.ev({ t, k: 'guardJoin', u: u.id, target: e.id, res: 'late', errMs: (act.until - t) * TICK });
          if (u.flow) u.flow.guard = undefined;
          continue;
        }
        joined.push(u.id);
        const errMs = u.flow?.guard?.errMs ?? 0;
        let res: 'success' | 'outOfReach' | 'blocked' | 'weapon' | 'disrupted' = 'success';
        if (t < u.holdUntil) res = 'disrupted';
        else if (weaponParry(u) < P.minWeapon) res = 'weapon';
        else if (dist(u.pos, e.pos) > this.reachOf(u, e) + BALANCE.combat.occupancy.connectTolerance) res = 'outOfReach';
        else if (strikeBlocker(u, e, this.solid())) res = 'blocked';
        const w = parryWindowMs(u.attributes);
        const quality = 1 - (1 - P.edgeQuality) * Math.min(1, Math.abs(errMs) / w);
        const c = res === 'success' ? guardContribution(u, act.skill!, quality) : 0;
        if (c > 0) ok.push({ u, c });
        this.ev({ t, k: 'guardJoin', u: u.id, target: e.id, res, ...(c > 0 ? { contribution: Math.round(c * 100) / 100 } : {}), errMs: Math.round(errMs) });
      }
      if (!ok.length) {
        for (const id of joined) { const u = this.unit(id)!; if (u.flow) u.flow.guard = undefined; }
        if (joined.length) this.ev({ t, k: 'guardClash', u: e.id, target: b.target!, res: 'failed', participants: joined, mitigated: 0 });
        continue;
      }
      const sumC = ok.reduce((n, x) => n + x.c, 0);
      const BASEA = BALANCE.creation.baseAttribute;
      const coop = ok.reduce((n, x) => n + ((x.u.attributes?.cooperation ?? BASEA) - BASEA), 0) / ok.length;
      const synergy = 1 + Math.max(0, Math.min(G.synergyMax, G.synergyPerPartner * (ok.length - 1) + G.synergyPerCooperation * coop));
      const need = guardWeight(e, b.ability?.power ?? 1);
      const total = sumC * synergy;
      const full = total >= need;
      const mitigation = full ? 1 - G.residual : Math.min(G.partialCap, total / need);
      const base = Math.max(1, e.atk * (b.ability?.power ?? 1) * (0.85 + this.rng.next() * 0.3));
      const pool = base * (1 - mitigation);
      let mitigated = 0;
      // outgoing: each successful technique lands as a clash (its damage, its impact against the wind-up)
      for (const x of ok) this.allyStrike(x.u, x.u.act!, e, 'group');
      // incoming: the blow is met before it reaches anyone else; what is left falls on those who met it, by contribution
      for (const x of ok) {
        const share = pool * (x.c / sumC);
        const left = Math.max(0, Math.round(share - x.u.def * 0.5)), dmg = left && waySoftened(x.u, left);
        mitigated += Math.max(0, base * (x.c / sumC) - dmg);
        if (x.u.state === 'active' || x.u.state === 'withdrawing') {
          if (dmg > 0) {
            this.damage(x.u, dmg, e);
            this.ev({ t, k: 'hit', u: e.id, target: x.u.id, dmg, res: 'deflect', ...(b.ability ? { ability: b.ability.id } : {}) });
          }
          x.u.stats.guardSuccesses = (x.u.stats.guardSuccesses ?? 0) + 1;
          x.u.stats.impactMitigated = (x.u.stats.impactMitigated ?? 0) + Math.round(base * (x.c / sumC) - dmg);
          if (!full && x.u.state === 'active') x.u.holdUntil = Math.max(x.u.holdUntil, t + ticks(G.brokenHoldMs));
        }
        if (x.u.flow) x.u.flow.guard = undefined;
      }
      for (const id of joined) { const u = this.unit(id)!; if (u.flow) u.flow.guard = undefined; }
      this.ev({ t, k: 'guardClash', u: e.id, target: b.target!, res: full ? 'full' : 'partial', participants: ok.map((x) => x.u.id), mitigated: Math.round(mitigated) });
      if (victim && !ok.some((x) => x.u.id === victim.id)) victim.stats.guardedByAllies = (victim.stats.guardedByAllies ?? 0) + 1;
      // the blow is spent: the enemy recovers (longer from a full deflection) unless its poise broke already
      if (e.state === 'active' && e.act === b) this.recover(e, full ? G.deflectRecoverMs : 300);
    }
  }

  /** combat-1.3: what is this enemy doing, as far as its poise is concerned */
  enemyPhase(e: Unit): { phase: 'idle' | 'prep' | 'recover'; breakable?: boolean; committed?: boolean } {
    const a = e.act;
    if (!a) return { phase: 'idle' };
    if (a.phase === 'recover') return { phase: 'recover' };
    if (a.boss) return { phase: 'prep', committed: true };
    if (a.kind === 'ability' && a.ability) {
      const def = e.monsterId ? MONSTERS[e.monsterId]?.abilities?.find((x) => x.id === a.ability!.id) : undefined;
      return { phase: 'prep', breakable: def?.timing?.breakable ?? true };
    }
    return { phase: 'prep', breakable: e.monsterId ? MONSTERS[e.monsterId]?.timing?.breakable ?? true : true };
  }

  /** The weapon in hand is used up (A58): it is gone, and the fighter goes on with the next thing it has. */
  breakWeapon(u: Unit) {
    const [next, ...rest] = u.hands!, t = this.t;
    if (u.weaponId) u.brokenWeapons = [...u.brokenWeapons ?? [], u.weaponId];
    u.weaponId = next!.weaponId;
    u.weaponDurability = next!.weaponDurability;
    u.weaponType = next!.weaponType;
    u.weaponMastery = next!.weaponMastery;
    u.bare = next!.bare;
    u.atk = next!.atk;
    u.intervalMs = next!.intervalMs;
    u.reach = next!.reach;
    u.parry = next!.parry;
    u.pattern = next!.pattern;
    u.skills = next!.skills;
    u.npcPlan = next!.npcPlan;
    u.hands = rest;
    u.reserve = undefined;
    // No technique before the new weapon is out and ready.
    for (const s of u.skills) u.skillReady[s.id] = Math.max(u.skillReady[s.id] ?? 0, t + ticks(BALANCE.weapon.drawMs));
    this.ev({ t, k: 'broke', u: u.id, spare: !next!.bare });
  }

  /**
   * combat-1.3 impact: weapon × technique × the body behind it × what the enemy is doing, absorbed by its poise.
   * Damage plays no part. A broken poise staggers an ordinary enemy (cutting a breakable wind-up); a boss only
   * flinches, never while its counter immunity or a stagger holds, and its major stagger stays with the counter.
   */
  impact(u: Unit, act: Act, e: Unit, boss: boolean) {
    const t = this.t;
    const prof = poiseProfile(e.monsterId ?? null, boss);
    const phase = this.enemyPhase(e);
    const value = weaponImpactOf(u.bare ? 'bareHands' : u.weaponType) * skillImpactOf(act.skill) * bodyImpactFactor(u.attributes) * wayImpact(u.ways) * phaseFactor(phase);
    e.poise ??= freshPoise();
    const immune = boss && t < (e.boss?.immuneUntil ?? 0);
    const r = applyImpact(e.poise, prof, t * TICK, value, !immune && t >= e.staggerUntil);
    u.stats.impactDealt = (u.stats.impactDealt ?? 0) + r.counted;
    if (!r.breaks) return;
    u.stats.poiseBreaks = (u.stats.poiseBreaks ?? 0) + 1;
    if (hasWay(u.ways, 'heavy')) noteWay(u.stats.ways ??= {}, 'heavy');
    e.staggerUntil = t + ticks(prof.staggerMs);
    e.nextAttack = Math.max(e.nextAttack, e.staggerUntil);
    if (boss) {
      if (e.act?.phase === 'prep' && e.act.kind === 'attack') e.act = null;
      this.ev({ t, k: 'stagger', u: e.id, until: e.staggerUntil, kind: 'flinch' });
      return;
    }
    if (e.act?.phase === 'prep' && phase.breakable) {
      if (e.act.ability) this.ev({ t, k: 'cut', u: e.id, skill: e.act.ability.id, nameKo: e.act.ability.nameKo });
      e.act = null;
    }
    this.ev({ t, k: 'stagger', u: e.id, until: e.staggerUntil });
  }

  trySwitch(u: Unit, target: Unit) {
    const partner = this.allies()
      .filter((a) => a.id !== u.id && a.partyId === u.partyId && a.role !== 'support' && !a.act && !a.dodgeTo && a.holdUntil <= this.t
        && (!a.npcPlan?.delayMs || (a.planStep ?? 0) > 0 || (a.planStep === 0 && this.t >= a.nextAttack))
        && !this.insideTelegraph(a.pos) && dist(a.pos, target.pos) < 5)
      .sort((a, b) => dist(a.pos, target.pos) - dist(b.pos, target.pos))[0];
    if (!partner) return;
    const t = this.t;
    let dmg = partner.atk * C.switchPower * (0.9 + this.rng.next() * 0.2) - target.def;
    dmg = Math.max(1, Math.round(dmg));
    partner.pos = { x: target.pos.x + Math.cos(angleTo(target.pos, partner.pos)) * partner.reach * 0.8, y: target.pos.y + Math.sin(angleTo(target.pos, partner.pos)) * partner.reach * 0.8 };
    partner.facing = angleTo(partner.pos, target.pos);
    dmg = this.damage(target, dmg, partner);
    // the partner draws the enemy's attention while the first attacker recovers
    target.threat[partner.id] = Math.max(...Object.values(target.threat), 0) + dmg;
    partner.nextAttack = t + ticks(partner.intervalMs);
    partner.stats.switches++;
    this.ev({ t, k: 'switch', u: u.id, partner: partner.id, target: target.id, dmg });
  }

  /** a switch-in never steps into an announced area */
  insideTelegraph(p: Vec) {
    return this.s.units.some((e) => e.side === 'enemy' && e.state === 'active' && e.act?.phase === 'prep' && e.act.area && inArea(e.act.area, p));
  }

  damage(target: Unit, dmg: number, by: Unit, opts?: { noReact?: boolean; skill?: string }) {
    const finishingSkill = target.requiresSkillFinish && by.side === 'ally' ? opts?.skill : undefined;
    if (target.requiresSkillFinish && !finishingSkill) {
      dmg = Math.min(dmg, Math.max(0, target.hp - 1));
      if (!dmg) return 0;
    }
    if (this.v18 && target.side === 'ally' && target.act?.kind === 'skill') {
      const a = target.act;
      const k = a.phase === 'recover' ? 'takenPost' : a.assault && a.assault.stage !== 'committed' ? 'takenPrep' : 'takenExec';
      target.stats[k] = (target.stats[k] ?? 0) + Math.min(dmg, target.hp);
    }
    // combat-1.9: a fighter remembers what each of the boss's attacks cost it (the rotation's expectation)
    // (a blow that caught it mid-technique is remembered at what it would have cost otherwise: the counter was its own doing)
    if (this.v19 && target.side === 'ally' && isBossUnit(by) && dmg > 0 && !opts?.noReact) {
      preyCaught(this as never, by, target);
      noteBlow(target, by.act?.boss?.id ?? 'basic', target.act?.kind === 'skill' ? dmg / BALANCE.hunting.counterHitMult : dmg);
      this.hitReact(target, by, dmg);
    } else if (target.crystal && by.side === 'enemy' && by.act && dmg > 0 && !opts?.noReact) {
      noteBlow(target, by.id + '/' + (by.act.ability?.id ?? by.act.kind), dmg);
    }
    const hpBefore = target.hp;
    target.hp = Math.max(0, target.hp - dmg);
    target.stats.dmgTaken += dmg;
    if (this.v7 && target.side === 'ally' && by.side === 'enemy' && dmg > 0) {
      const floor = this.init.floor ?? 1;
      target.regeneration = learnRegeneration(target.regeneration, dmg,
        (by.regenChallenge ?? 1) * fieldGrowthScale(floor, target.level), this.init.growthVersion
          ? fieldLimits(floor).familiarity
          : BALANCE.practice.familiarityLimit + BALANCE.practice.familiarityPerFloor * Math.sqrt(Math.max(0, floor - 1)),
        this.init.growthVersion ? hpBefore / target.maxHp : 1, !this.init.growthVersion);
    }
    by.stats.dmgDealt += dmg;
    target.lastHitBy = by.id;
    if (opts?.skill && isBossUnit(target)) noteOwnBlow(by, dmg);
    if (this.v17 && by.side === 'ally' && isBossUnit(target)) addAttention(target, by, dmg * BALANCE.combat.sweep.attention.damage);
    if (target.hp <= 0 && target.state === 'active') {
      target.state = 'down';
      target.hpAtFall = hpBefore;
      this.rollCall();
      target.crystalUntil = undefined;
      target.act = null;
      target.dodgeTo = null;
      if (target.side === 'enemy') {
        by.stats.kills++;
        this.obs(`monster:${target.monsterId}:defense`);
      }
      this.ev({ t: this.t, k: 'down', u: target.id, by: by.id, ...(finishingSkill ? { skill: finishingSkill } : {}) });
    }
    if (target.state === 'active' && target.phases) this.checkPhase(target);
    return dmg;
  }

  /** Boss phases fire once each, in order, as HP crosses their thresholds (observable: everyone sees the change). */
  checkPhase(e: Unit) {
    const phases = e.phases!;
    while (e.phaseCount < phases.length && e.hp / e.maxHp <= phases[e.phaseCount]!.atHp) {
      const ph = phases[e.phaseCount++]!;
      if (ph.abilities) e.abilities = structuredClone(ph.abilities);
      if (ph.intervalMult) e.intervalMs = Math.round(e.intervalMs * ph.intervalMult);
      if (ph.atkMult) e.atk *= ph.atkMult;
      // a wind-up in progress is abandoned
      if (e.act?.phase === 'prep') e.act = null;
      this.obs(`monster:${e.monsterId}:phase:${ph.id}`);
      this.ev({ t: this.t, k: 'phase', u: e.id, phase: ph.id });
      const base = ph.summon ? this.init.summons[ph.summon.key] : undefined;
      const gates = ph.summon?.gates;
      for (let i = 0; base && i < ph.summon!.count; i++) {
        const id = `${e.id}-${++this.s.summonSeq}`;
        const { w, h } = this.init.field;
        // combat-1.9: through the inner passages, alternating which passage takes the larger share wave by wave
        const g = gates?.length ? gates[(i + e.phaseCount) % gates.length]! : null;
        const pos = g ? { x: clamp(g.x * w - Math.floor(i / gates!.length) * 1.2, 0, w), y: clamp(g.y * h, 0, h) }
          : { x: w - 0.5, y: clamp(3 + i * 4 + (this.s.summonSeq % 3), 0, h) };
        this.s.units.push(toUnit({ ...base, id, pos }));
        this.rollCall();
        this.ev({ t: this.t, k: 'summon', u: e.id, unit: id });
      }
    }
  }

  /* ---------------- enemies */

  enemyTarget(e: Unit): Unit | null {
    const foes = this.allies();
    // combat-1.7: a Switch on a boss is a claim on its attention (redirect), not a lock on its target
    if (this.v6 && e.focus && e.focus.until > this.t && !(this.v17 && isBossUnit(e))) {
      const partner = foes.find(a => a.id === e.focus!.id);
      if (partner) return partner;
    }
    const withdrawing = this.s.units.filter((u) => u.side === 'ally' && u.state === 'withdrawing');
    const pool = foes.length ? foes : withdrawing;
    if (pool.length === 0) return null;
    // combat-1.7: a boss fights whoever holds its attention (sweep.ts), not a damage tally
    // combat-1.9: a raid boss hunts the wounded who run (bossLeap.ts preyBonus): running is no escape from it
    if (this.v19 && isBossUnit(e)) {
      const chase = BALANCE.combat.calibration.leap.chase;
      const prey = withdrawing.filter((u) => dist(e.pos, u.pos) <= chase.rangeM);
      const perMetre = BALANCE.combat.sweep.attention.perMetre;
      return attentionTarget(this, e, foes.length ? [...foes, ...prey] : pool, (u) => preyScore(this as never, e, u, this.reachOf(e, u), perMetre));
    }
    if (this.v17 && isBossUnit(e)) return attentionTarget(this, e, pool);
    return [...pool].sort((a, b) => ((e.threat[b.id] ?? 0) - dist(e.pos, b.pos)) - ((e.threat[a.id] ?? 0) - dist(e.pos, a.pos)))[0]!;
  }

  enemyDecide(e: Unit) {
    const t = this.t;
    // combat-1.9: a raid boss in the middle of a bound (or its landing) does nothing else (bossLeap.ts)
    const leaps = (this.v19 || this.init.floorOneRevision===2) && isBossUnit(e) && !this.init.lab?.boss?.still;
    if (leaps && boundTick(this, e)) return;
    if (t < e.staggerUntil) return;
    // its posture broken (the counter window open), it does not take off: the window is the fighters' to punish
    const takesOff = leaps && !vulnerable(e, t);
    let target = this.enemyTarget(e);
    if (!target) return;
    const boss17 = this.v17 && isBossUnit(e);
    if (boss17 && e.boss?.vuln && t >= e.boss.vuln.until) e.boss.vuln = undefined;
    if (boss17) commitAttention(this, e, target);
    if (leaps && this.v19) huntTick(this as never, e, target);
    if (this.v6 && !boss17 && target.state === 'active' && this.tac(target).switch !== 'off'
        && this.hpFrac(target) < H.regen.rotateBelow && (e.focus?.until ?? 0) <= t) {
      const current = target;
      const next = this.allies().filter(a => a.partyId === current.partyId && !a.act && !a.dodgeTo && a.holdUntil <= t
        && (a.relievedUntil ?? 0) <= t && dist(a.pos, e.pos) <= e.reach + 2 && !this.insideTelegraph(a.pos)
        && this.hpFrac(a) >= this.hpFrac(current) + H.regen.gap)
        .sort((a,b) => this.hpFrac(b) - this.hpFrac(a))[0];
      if (next) {
        this.redirect(e, current, next);
        e.threat[current.id] = (e.threat[current.id] ?? 0) * (1 - H.switch.hateDrop);
        e.threat[next.id] = Math.max(0, ...Object.values(e.threat)) + 1;
        next.stats.switches++;
        this.ev({ t, k: 'switch', u: current.id, partner: next.id, target: e.id, dmg: 0 });
        target = next;
      }
    }
    const d = dist(e.pos, target.pos);
    const eReach = this.reachOf(e, target);
    // combat-1.9: running prey is not given time to walk out of a wind-up: it bounds onto it again (the trample is the
    // blow), and swings only once it is too close to bound at
    if (takesOff && d <= eReach && hunting(e, target) && boundToward(this, e, target, 0)) return;
    if (d > eReach) {
      // combat-1.9: it bounds in, much faster than any fighter runs; a defender's line on its path stops it short
      if (takesOff && boundToward(this, e, target, eReach * 0.85)) return;
      if (!(boss17 && this.init.lab?.boss?.still)) this.moveToward(e, target.pos, eReach * 0.85);
      else this.turnToward(e, target.pos);
      return;
    }
    // combat-1.2: a fighter standing in the way takes the blow meant for the one behind
    if (this.v12) {
      const b = strikeBlocker(e, target, this.solid());
      if (b && b.side === 'ally' && (b.state === 'active' || b.state === 'withdrawing') && dist(e.pos, b.pos) <= this.reachOf(e, b)) target = b;
    }
    if (boss17) {
      // combat-1.7: the boss turns at a finite rate and commits an attack only once it faces its aim closely enough;
      // the committed direction then holds for the whole attack (it is not turned to follow an evading fighter)
      if (!this.turnToward(e, target.pos)) return;
    } else e.facing = angleTo(e.pos, target.pos);
    if (t < e.nextAttack) {
      // combat-1.9: pressed against a wall between its patterns, it bounds back towards the room
      if (takesOff && wallEscape(this, e)) return;
      // combat-1.9: between its patterns a raid boss keeps swinging (its basic, every one to two seconds)
      if (this.v19 && e.bossBasic && t >= (bossState(e).basicReadyAt ?? 0) && !this.init.lab?.boss?.noBasic) this.bossBasic(e, target);
      return;
    }
    // combat-1.9: a raid boss with a basic swing spaces its authored patterns further apart (the basic fills between)
    const spacing = this.v19 && e.bossBasic ? BALANCE.combat.calibration.pacing.patternIntervalMult : 1;
    e.nextAttack = t + ticks(e.intervalMs * (0.9 + this.rng.next() * 0.2) * spacing);
    if (++e.swings === 2) this.obs(`monster:${e.monsterId}:interval`);
    const bossRules = this.v10 && isBossUnit(e);
    const abilities = e.monsterId==='ruinKoboldSentinel' && this.init.floorOneRevision!==2 ? [] : e.abilities;
    const ability = (bossRules ? abilities.filter((ab) => ab.summon) : abilities).find((ab) => this.rng.next() < ab.chance) ?? null;
    if (ability?.summon) {
      if (!e.summoned && this.init.summons[ability.summon]) {
        e.summoned = true;
        const base = this.init.summons[ability.summon]!;
        const id = `${e.id}-${++this.s.summonSeq}`;
        const nu = toUnit({ ...base, id, pos: { x: this.init.field.w - 0.5, y: clamp(e.pos.y + 2, 0, this.init.field.h) } });
        this.s.units.push(nu);
        this.rollCall();
        this.obs(`monster:${e.monsterId}:ability:${ability.id}`);
        this.ev({ t, k: 'summon', u: e.id, unit: id });
        return;
      }
    } else if (ability?.shape) {
      const sh = ability.shape;
      const at = sh.at === 'target' ? target.pos : e.pos;
      const area: Area = { shape: sh.shape, x: at.x, y: at.y, dir: e.facing, radius: sh.radius, ...(sh.angle ? { angle: sh.angle } : {}), ...(sh.width ? { width: sh.width } : {}) };
      this.begin(e, 'ability', sh.windupMs, target, { ability, area });
      this.ev({ t, k: 'telegraph', u: e.id, ability: ability.id, area, until: e.act!.until });
      this.reactToTelegraph(e, ability, area);
      return;
    }
    const pick = bossRules ? chooseBossAction(this, e, target, boss17 ? e.facing : undefined) : null;
    if (pick) {
      // an authored pattern: visible wind-up, its own geometry, aimed where the boss is looking
      const p = pick.pattern;
      e.facing = pick.area.dir;
      const instance = ++e.boss!.seq;
      // combat-1.7: a pattern with a trajectory unfolds, warns along its path, then the weapon follows that path
      const tr = boss17 ? trajectoryFor(p, pick.area, t) : null;
      const sweep: SweepRun | undefined = tr ? { tr, p: 0, spent: 0, hit: [], log: [], full: [] } : undefined;
      this.begin(e, 'ability', tr ? trajectoryMs(p) : p.windupMs, pick.aim, { ability: bossPatternAbility(p), area: pick.area, boss: p, instance, ...(sweep ? { sweep } : {}) });
      // combat-1.7: the committed direction holds (begin() turns an actor to its aim; the boss attacks where it faces)
      if (boss17) e.facing = pick.area.dir;
      this.ev({ t, k: 'telegraph', u: e.id, ability: p.id, area: pick.area, until: e.act!.until, ...(tr ? { traj: tr } : {}) });
      perceiveBossTelegraph(this, e);
      return;
    }
    if (boss17 && this.init.lab?.boss?.noBasic) return;
    // combat-1.9: no pattern now; its basic swing keeps its own spacing (never sooner than its recovery and pause)
    if (this.v19 && e.bossBasic) { if (t >= (bossState(e).basicReadyAt ?? 0)) this.bossBasic(e, target); return; }
    this.obs(`monster:${e.monsterId}:attack`);
    this.begin(e, 'attack', 400, target);
  }

  /** combat-1.9: the raid boss's wide basic swing (in front of it, short visible wind-up), then a short pause. */
  bossBasic(e: Unit, target: Unit) {
    const b = e.bossBasic!;
    const sh = b.shape!;
    const t = this.t;
    const area: Area = { shape: sh.shape, x: e.pos.x, y: e.pos.y, dir: e.facing, radius: sh.radius, ...(sh.angle ? { angle: sh.angle } : {}), ...(sh.width ? { width: sh.width } : {}) };
    this.begin(e, 'ability', sh.windupMs, target, { ability: b, area });
    e.facing = area.dir;
    const gap = b.gapMs[0] + this.rng.next() * (b.gapMs[1] - b.gapMs[0]);
    bossState(e).basicReadyAt = t + ticks(sh.windupMs + sh.recoverMs + gap);
    this.ev({ t, k: 'telegraph', u: e.id, ability: b.id, area, until: e.act!.until });
    this.reactToTelegraph(e, b, area);
  }

  /**
   * combat-1.7: turn toward a point at the boss's turning rate. True once it faces the point within the commitment
   * angle (it may start an attack).
   */
  turnToward(e: Unit, p: Vec): boolean {
    const S = BALANCE.combat.sweep;
    const want = angleTo(e.pos, p);
    const diff = Math.atan2(Math.sin(want - e.facing), Math.cos(want - e.facing));
    const step = (S.turnDegPerSec * Math.PI / 180) * (TICK / 1000);
    e.facing = Math.atan2(Math.sin(e.facing + clamp(diff, -step, step)), Math.cos(e.facing + clamp(diff, -step, step)));
    return Math.abs(diff) - Math.min(step, Math.abs(diff)) <= (S.commitWithinDeg * Math.PI) / 180;
  }

  reactToTelegraph(e: Unit, ability: CombatAbility, area: Area) {
    const t = this.t;
    const knownAb = this.known(`monster:${e.monsterId}:ability:${ability.id}`);
    for (const a of this.allies()) {
      const tac = this.tac(a);
      if (tac.mechanic === 'hold') continue;
      const preempt = tac.mechanic === 'preempt' && atLeast(knownAb, 'inferred');
      const near = inArea({ ...area, radius: area.radius + (preempt ? 1 : 0), ...(area.width ? { width: area.width + (preempt ? 1 : 0) } : {}) }, a.pos);
      if (!near) continue;
      if (a.act?.phase === 'recover') continue; // stuck in post-motion: cannot move
      const reaction = preempt ? C.mechanic.preempt : this.v6 ? 0.3 : C.mechanic.react;
      const known = a.wayRun ? wayDefence(a.ways, a.wayRun, `${e.monsterId}:${ability.id}`).known : 0;
      const chance = clamp(a.read + this.defenseMods(a).read + reaction + known + BALANCE.knowledge.telegraphBonus[knownAb ?? 'unknown'], 0.05, 0.95);
      if (this.rng.next() < chance) {
        if (a.act?.phase === 'prep') a.act = null;
        a.dodgeTo = escapePoint(area, a.pos);
        a.holdUntil = e.act!.until + 1;
        a.dodging = e.id;
        this.ev({ t, k: 'dodgeStart', u: a.id });
      }
    }
  }

  enemyStrike(e: Unit, target: Unit | null) {
    const t = this.t;
    const recoverMs = 300;
    if (!target || (target.state !== 'active' && target.state !== 'withdrawing')
        || dist(e.pos, target.pos) > (this.v12 ? this.reachOf(e, target) + BALANCE.combat.occupancy.connectTolerance : e.reach * 1.4)) {
      this.ev({ t, k: 'avoid', u: e.id, target: target?.id ?? '', res: 'miss' });
      return this.recover(e, recoverMs);
    }
    this.defend(e, target, null);
    this.recover(e, recoverMs);
  }

  /** Returns true when the blow was avoided. */
  defend(e: Unit, target: Unit, ability: CombatAbility | null, clash = false): boolean {
    const t = this.t;
    const mods = this.defenseMods(target);
    const starting = this.v5 && target.act?.phase === 'prep' && target.act.kind === 'skill';
    const exposed = starting || (target.act?.phase === 'recover' && target.act.kind === 'skill');
    let dmg = e.atk * (ability?.power ?? 1) * (1 + this.legacyLevelScale * (e.level - target.level)) * (0.85 + this.rng.next() * 0.3) - target.def;
    let res: 'hit' | 'counter' | 'guard' | 'clash' = 'hit';
    if (clash) {
      dmg *= BALANCE.weapon.clashDamage;
      res = 'clash';
    } else if (exposed) {
      const guard = target.act?.skill?.effect;
      dmg *= starting ? H.startupHitMult : H.counterHitMult * (guard?.kind === 'guardStance' ? 1 - guard.pct : 1);
      res = 'counter';
      target.stats.counterHitsTaken++;
    } else {
      const scale = ability?.unblockable ? 0.5 : 1;
      const key = ability ? e.monsterId + ':' + ability.id : e.monsterId;
      const bonus = key ? this.init.bonuses?.[target.id]?.evade[key] ?? 0 : 0;
      const step = target.sidestep && t < target.sidestep.until ? target.sidestep.pct : 0;
      const wd = target.wayRun ? wayDefence(target.ways, target.wayRun, `${e.monsterId}:${ability?.id ?? 'basic'}`) : { evade: 0, known: 0, guard: 0 };
      if (!ability?.shape && this.rng.next() < clamp(target.evade + mods.evade + bonus + step + wd.evade + wd.known, 0, 0.6) * scale) {
        if (wd.known) noteWay(target.stats.ways ??= {}, 'reread');
        this.ev({ t, k: 'avoid', u: e.id, target: target.id, res: 'evade' });
        return true;
      }
      if (!ability?.unblockable) {
        if (!ability?.shape && this.rng.next() < clamp(target.parry + mods.parry, 0, 0.5)) {
          this.ev({ t, k: 'avoid', u: e.id, target: target.id, res: 'parry' });
          return true;
        }
        if (this.rng.next() < clamp(target.guard + mods.guard + wd.guard, 0, 0.8)) {
          dmg *= 1 - H.guardReduction;
          res = 'guard';
          target.stats.guarded++;
        }
      }
    }
    if (ability) target.stats.hitByTelegraph++;
    const n = waySoftened(target, Math.max(1, Math.round(dmg)));
    this.damage(target, n, e);
    this.ev({ t, k: 'hit', u: e.id, target: target.id, dmg: n, res, ...(ability ? { ability: ability.id } : {}) });
    if (this.v5 && res !== 'guard' && target.state === 'active') {
      const delay = ticks(H.hitStaggerMs);
      target.holdUntil = Math.max(target.holdUntil, t + delay);
      if (!clash && starting && target.act && !ability?.swordSkill) target.act.until += delay;
    }
    if (!clash && this.v2 && (!this.v5 || ability?.swordSkill) && target.state === 'active' && target.act?.phase === 'prep' && target.act.kind === 'skill' && target.act.skill) {
      this.ev({ t, k: 'cut', u: target.id, skill: target.act.skill.id });
      target.stats.skillsCut = (target.stats.skillsCut ?? 0) + 1;
      target.act = null;
      target.nextAttack = Math.max(target.nextAttack, t + ticks(H.cutStaggerMs));
    }
    return false;
  }

  enemyAbility(e: Unit, act: Act, clashTarget?: Unit) {
    if (this.v10 && act.boss) return this.recover(e, resolveBossPattern(this, e, act));
    const ability = act.ability!;
    const area = act.area!;
    this.obs(`monster:${e.monsterId}:ability:${ability.id}`);
    for (const a of this.s.units.filter((u) => u.side === 'ally' && (u.state === 'active' || u.state === 'withdrawing'))) {
      if (inArea(area, a.pos)) this.defend(e, a, ability, a === clashTarget);
    }
    for (const a of this.allies()) if (a.dodging === e.id) {
      a.dodging = null;
      if (!inArea(area, a.pos)) {
        a.stats.dodges++;
        this.ev({ t: this.t, k: 'avoid', u: e.id, target: a.id, res: 'dodge' });
      }
    }
    this.recover(e, ability.shape?.recoverMs ?? 800);
  }
}

/** Advances to `untilTick` (exclusive) applying commands at their ticks. Returns the events emitted on the way. */
export function stepCombat(init: CombatInit, state: CombatState, commands: Command[], untilTick: number, frames?: Frame[], frameEvery = 2): CombatEvent[] {
  const sim = new Sim(init, state);
  const byTick = new Map<number, Command[]>();
  for (const c of [...commands].sort((a, b) => a.atTick - b.atTick || a.seq - b.seq)) {
    byTick.set(c.atTick, [...(byTick.get(c.atTick) ?? []), c]);
  }
  while (state.tick < untilTick && !state.outcome) {
    sim.step(byTick.get(state.tick) ?? []);
    if (frames && (state.tick % frameEvery === 0 || state.outcome)) frames.push(frameOf(state));
  }
  return sim.events;
}

/** Full deterministic run from scratch (replay). */
export function runCombat(init: CombatInit, commands: Command[], untilTick = init.maxTicks, frameEvery = 2) {
  const state = initCombat(init);
  const frames: Frame[] = [frameOf(state)];
  const events = stepCombat(init, state, commands, untilTick, frames, frameEvery);
  return { state, events, frames };
}

export function phaseOf(u: Unit): Phase {
  if (u.state === 'down') return 'down';
  if (u.state === 'withdrawn') return 'withdrawn';
  if (u.crystalUntil !== undefined) return 'prep';
  if (u.state === 'withdrawing') return 'withdrawing';
  if (u.dodgeTo) return 'dodge';
  if (u.act) return u.act.phase;
  return 'idle';
}

export function frameOf(s: CombatState): Frame {
  return {
    t: s.tick,
    u: s.units.map((u) => [u.id, Math.round(u.pos.x * 10), Math.round(u.pos.y * 10), Math.round(u.hp), phaseOf(u), Math.round(u.facing * 100)]),
  };
}

/* ------------------------------------------------------------ after-action analysis */

export type FailureCause = 'strategy' | 'capability' | 'positioning' | 'timing' | 'resources' | 'knowledge';

/** Why a fight went badly, from what happened (not from hidden data). */
export function analyzeCombat(init: CombatInit, s: CombatState): FailureCause[] {
  const allies = s.units.filter((u) => u.side === 'ally');
  const enemies = s.units.filter((u) => u.side === 'enemy');
  const causes: FailureCause[] = [];
  const sum = (f: (u: Unit) => number) => allies.reduce((n, u) => n + f(u), 0);
  if (s.outcome === 'won' && allies.every((u) => u.state !== 'down') && sum((u) => u.stats.dmgTaken) < sum((u) => u.maxHp) * 0.5) return [];
  const avgLv = allies.reduce((n, u) => n + u.level, 0) / Math.max(1, allies.length);
  const enemyLv = enemies.reduce((n, u) => n + u.level, 0) / Math.max(1, enemies.length);
  if (enemyLv - avgLv >= 2) causes.push('capability');
  if (sum((u) => u.stats.counterHitsTaken) >= 3) causes.push('timing');
  if (sum((u) => u.stats.hitByTelegraph) >= 3) {
    const unknown = enemies.some((e) => e.abilities.some((ab) => ab.telegraphed && !atLeast(init.knowledge[`monster:${e.monsterId}:ability:${ab.id}`], 'inferred')));
    causes.push(unknown ? 'knowledge' : 'positioning');
  }
  if (allies.some((u) => u.potions === 0 && u.stats.potionsUsed > 0 && (u.state === 'down' || u.state === 'withdrawn'))) causes.push('resources');
  const tanks = allies.filter((u) => u.role === 'tank');
  const nonTankTaken = sum((u) => (u.role === 'tank' ? 0 : u.stats.dmgTaken));
  if (tanks.length === 0 || nonTankTaken > sum((u) => (u.role === 'tank' ? u.stats.dmgTaken : 0)) * 1.5) causes.push('strategy');
  return [...new Set(causes)];
}
