import { z } from 'zod';
import {
  CHAIN_MAX, DEFENSE_STYLES, ENGAGE_RULES, LOW_HP_SWORD_SKILL_USAGES, REST_RULES, SWITCH_MODES, SWORD_SKILL_USAGES, SWORD_SKILL_WEIGHTS,
  WEAPON_TYPES, POSITION_IDS, DOCTRINE_MODES, HYBRID_DEVIATIONS,
} from './enums.ts';
import type { Attributes, AttributeKey } from './attributes.ts';
import type { AbilityPractice } from './abilities.ts';
import type { FeatureId } from './features.ts';
import type { StatusId } from './statuses.ts';
import { PARTY_ORDERS, type PartyOrder } from './partyOrders.ts';
import type { BattleOperationView, MissionKind, MissionState, RaidOperationView } from './raidOperation.ts';
import type { ActivityType, CharacterStatus, FloorState, FoeMotion, GrowthArchetype, MomentId, MoveManner, PositionId, RiskLevel, WayId, WeaponType } from './enums.ts';

/** kinds of Sword Skill side effects (A32), mirrored from game data */
export type SwordSkillEffectKind =
  | 'stagger' | 'armorBreak' | 'bleed' | 'pierce' | 'evade' | 'taunt' | 'vanish' | 'crush' | 'quickSwitch' | 'opener' | 'guardStance';

/* ---------- requests (client intents; server computes all outcomes) ---------- */

/** What an account is entered with where no outside provider is needed. Only the server and its owner ever see this name. */
export const LOGIN_NAME_RE = /^[\p{Script=Hangul}A-Za-z0-9_-]{2,20}$/u;
export const PASSWORD_LENGTH = { min: 8, max: 128 } as const;
/** How many days somebody stays signed in, and for how many the address they signed in from is kept: the server goes by it, the privacy page says it (A83). */
export const KEPT_DAYS = { session: 30, address: 90 } as const;
export const signUpSchema = z.object({
  name: z.string().trim().regex(LOGIN_NAME_RE),
  password: z.string().min(PASSWORD_LENGTH.min).max(PASSWORD_LENGTH.max),
});
/** Signing in says nothing about how a name or password has to look: whatever does not fit is simply wrong. */
export const signInSchema = z.object({ name: z.string().trim().min(1).max(64), password: z.string().min(1).max(PASSWORD_LENGTH.max) });

/** Hangul, Latin letters, digits; 2–16 chars. No spaces to keep names unambiguous. */
export const CHARACTER_NAME_RE = /^[\p{Script=Hangul}A-Za-z0-9]{2,16}$/u;

export const createCharacterSchema = z.object({
  name: z.string().trim().regex(CHARACTER_NAME_RE),
  startingWeapon: z.enum(WEAPON_TYPES),
  /** `OriginView.draw` of the profile the player is looking at: creation is refused if another one is pending by now */
  origin: z.string().uuid().optional(),
});
export type CreateCharacterRequest = z.infer<typeof createCharacterSchema>;

/** Character origins: the pending profile revealed before creation (advisory recommendations, no seed). */
export type WeaponFitBand = 'high' | 'suitable' | 'neutral' | 'low';
/** What the weapon itself does, the same for everyone (engine: weaponGuide.ts). */
export interface WeaponGuideView {
  /** against the other starting weapons */
  traits: Record<'speed' | 'power' | 'stance' | 'meet' | 'reach', 'none' | 'low' | 'mid' | 'high'>;
  /** statuses that help with it, core ones first, and the rules they help through */
  statuses: { key: AttributeKey; core: boolean; by: ('swing' | 'stance' | 'meet' | 'follow' | 'hit' | 'learn')[]; swingPct?: number }[];
  /** innate dispositions that like how it handles */
  features: FeatureId[];
}
export interface WeaponFitView {
  weapon: WeaponType;
  guide: WeaponGuideView;
  band: WeaponFitBand;
  /** implemented rules: attack tempo vs an average character with the same weapon */
  mechanical: { band: WeaponFitBand; tempoPct: number };
  /** features' preferences vs the weapon's real handling, relative to the typical adventurer */
  behavioural: { band: WeaponFitBand; score: number };
  /** starter weapon facts for this character */
  early: { intervalMs: number; skillId: string; skillMs: number; skillPower: number; atk: number };
  reasons: { kind: 'tempo' | 'feature'; pct?: number; feature?: FeatureId; trait?: 'short' | 'heavy' | 'basic' | 'evade' | 'variety'; sign?: 1 | -1 }[];
}
export interface OriginView {
  /** names this draw; says nothing about the seed */
  draw: string;
  attributes: Attributes;
  features: FeatureId[];
  strengths: StatusId[];
  weaknesses: StatusId[];
  recommendations: WeaponFitView[];
}

export const chooseGrowthSchema = z.object({
  choiceId: z.string().uuid(),
  optionIndex: z.number().int().min(0).max(2),
});
export type ChooseGrowthRequest = z.infer<typeof chooseGrowthSchema>;

const pct = z.number().int().min(0).max(90);
export const TABLE_SLOTS = ['1', '2', '3'] as const;
export type TableSlot = typeof TABLE_SLOTS[number];
export const TABLE_TRIGGERS = ['default', 'ambush', 'single', 'group', 'surrounded', 'lowHp', 'solo', 'party', 'off'] as const;
export type ReadPhase = 'prepare' | 'self' | 'ally' | 'recover';
export interface MoveCondition {
  key: string;
  move: string;
  label: string;
  phase: ReadPhase;
  skills: AttributeKey[];
  confidence: 'observed' | 'inferred' | 'verified';
}
export const TABLE_DELAY_MAX = 30000;
const delay = z.number().int().min(0).max(TABLE_DELAY_MAX).multipleOf(250);
const timetableSchema = z.object({
  when: z.enum(TABLE_TRIGGERS).or(z.string().max(96).regex(/^cue:[A-Za-z0-9_-]+:(prepare|self|ally|recover)$/)).optional(),
  offsetMs: delay,
  chain: z.array(z.string().min(1).max(64)).min(1).max(CHAIN_MAX)
    .refine(steps => steps.some(step => step !== 'wait'), 'empty_rotation'),
  // Idle time between consecutive actions, repeated each cycle. The opener offset applies only once.
  gapsMs: z.array(delay).max(CHAIN_MAX - 1).optional(),
}).strict().refine(p => !p.gapsMs || p.gapsMs.length === p.chain.length - 1, 'invalid_spacing');
export type SpeciesTimetable = z.infer<typeof timetableSchema>;
export type SpeciesTables = Partial<Record<TableSlot, SpeciesTimetable>>;
const tablesSchema = z.object({
  '1': timetableSchema.optional(), '2': timetableSchema.optional(), '3': timetableSchema.optional(),
}).strict().refine(tables => {
  const rules = Object.values(tables).filter(t => t && t.when !== 'off').map(t => t?.when ?? 'default');
  return Object.values(tables).some(Boolean) && new Set(rules).size === rules.length;
}, 'duplicate_trigger');
// Only combat choices are overridable. HP thresholds and emergency actions always stay global.
const monsterRuleSchema = z.object({
  monsterId: z.string().min(1).max(64),
  /** how to meet this species: a defensive habit, watch it, or slip past it whenever it can be done */
  mode: z.enum([...DEFENSE_STYLES, 'scout', 'avoid']).optional(),
  timetable: timetableSchema.optional(), // saved before numbered tables
  timetables: tablesSchema.optional(),
  swordSkills: z.enum(SWORD_SKILL_USAGES).optional(),
  swordSkillId: z.string().min(1).max(64).optional(),
}).strict().refine(r => !r.timetable || !r.timetables, 'duplicate_tables');
export type MonsterRule = z.infer<typeof monsterRuleSchema>;
/** the rest line of a policy, from before it was a number as well */
export const restLine = (p: Pick<HuntingPolicy, 'restAt' | 'rest'>): number => p.restAt ?? { none: 0, mid: 60, full: 90 }[p.rest ?? 'none'];
export function speciesTables(rule?: MonsterRule): SpeciesTables {
  return rule?.timetables ?? (rule?.timetable ? { '1': rule.timetable } : {});
}
export const huntingPolicySchema = z.object({
  monsterRules: z.array(monsterRuleSchema).max(64)
    .refine((rules) => new Set(rules.map((r) => r.monsterId)).size === rules.length).optional(),
  potionAt: pct,
  disengageAt: pct,
  retreatAt: pct,
  crystalAt: pct.nullable(),
  /** How readily Sword Skills are used. Stored policies may still say 'conservative' (= finisher). */
  swordSkills: z.preprocess((v) => (v === 'conservative' ? 'finisher' : v), z.enum(SWORD_SKILL_USAGES)),
  /** Override while HP is under the disengage threshold. Omitted = 'opportunistic'. */
  lowHpSwordSkills: z.enum(LOW_HP_SWORD_SKILL_USAGES).optional(),
  /** How often each technique is picked. Omitted = legacy: `swordSkillId`, else the newest unlocked one. */
  swordSkillWeights: z.record(z.string().min(1).max(64), z.enum(SWORD_SKILL_WEIGHTS))
    .refine((r) => Object.keys(r).length <= 32, 'too_many').optional(),
  /** Defensive habit: dodge out of the way, or take hits on the weapon. Omitted = 'balanced'. */
  defenseStyle: z.enum(DEFENSE_STYLES).optional(),
  /** Which encounters to accept; avoided monsters are slipped past (can fail). Omitted = 'all'. */
  engage: z.enum(ENGAGE_RULES).optional(),
  /** Nepenthes with fruit, once one knows what it does. Omitted = 'precise'. */
  fruitResponse: z.enum(['normal', 'avoid', 'precise']).optional(),
  groupSearch: z.enum(['cautious', 'normal', 'packs']).optional(),
  scoutFocus: z.enum(['mixed', 'area', 'monster']).optional(),
  /** Look for the leaders of their kind and take them on (A63). Omitted = no: they are left alone, as ever. */
  chiefs: z.boolean().optional(),
  /**
   * HP % at or under which the character rests before it looks for the next fight (A48); 0 = never. Every rest takes time to
   * prepare, so a high line costs hunting time. Policies saved before it existed name one of three rules in `rest`.
   */
  restAt: z.number().int().min(0).max(90).optional(),
  rest: z.enum(REST_RULES).optional(),
  /** Stress at which the character stops hunting and rests at a camp (A48); null: hunt on until the limit. Omitted = 60. */
  breakAt: z.number().int().min(30).max(85).nullable().optional(),
  /** Hurt after a fight: recover out here, or go home to a town. Omitted = 'field'. */
  recoverIn: z.enum(['field', 'town']).optional(),
  /** Weapon durability at or under which the character goes home to have it repaired (A58); 0 = never. Omitted = 20. */
  repairAt: z.number().int().min(0).max(90).optional(),
  /** Go on with another weapon from the pack when the one in hand breaks (A58). Omitted = yes. */
  spareWeapons: z.boolean().optional(),
  /** Legacy single-technique choice. Omit to automatically use the most recently unlocked technique. */
  swordSkillId: z.string().min(1).max(64).optional(),
  /**
   * Technique build: attacks follow this order (Sword Skill ids or 'basic'), cycling. Overrides the weights.
   * A Sword Skill step still waits for the usage rule (an opening, a Switch partner...) unless the usage is aggressive.
   */
  chain: z.array(z.string().min(1).max(64)).min(1).max(CHAIN_MAX).optional(),
  /** Party hunting Switch. Omitted = 'mutual' (call a Switch after my Sword Skill and step in for others). */
  switch: z.enum(SWITCH_MODES).optional(),
  tempo: z.enum(['efficient', 'disciplined']).optional(),
  partyOrder: z.enum(PARTY_ORDERS).optional(),
  interrupt: z.boolean().optional(),
  /** Phase 11: timetable priority, hybrid (timetable with authorized deviations) or autonomous. */
  doctrine: z.enum(DOCTRINE_MODES).optional(),
  /** Hybrid only: when the character may leave the timetable for one action. Omitted = none. */
  deviations: z.array(z.enum(HYBRID_DEVIATIONS)).max(HYBRID_DEVIATIONS.length)
    .refine((d) => new Set(d).size === d.length).optional(),
  /** Weapon style id (A32); one that does not belong to the equipped weapon means that weapon's first style. */
  style: z.string().min(1).max(32).optional(),
  /** Party opening slot (A32). Omitted = by party role (tank: anchor, support: rear, else vanguard). */
  position: z.enum(POSITION_IDS).optional(),
});
export type HuntingPolicy = z.infer<typeof huntingPolicySchema>;
/** Change the running hunt's doctrine; it applies from now on (time already passed is settled first). */
export const updateHuntPolicySchema = z.object({
  policy: huntingPolicySchema, saveOnly: z.boolean().optional(),
  /** said by whoever makes a hunt that is under way more dangerous than it was (A63) */
  acknowledgeRisk: z.boolean().optional(),
});
export type UpdateHuntPolicyRequest = z.infer<typeof updateHuntPolicySchema>;
export type SwordSkillUsage = HuntingPolicy['swordSkills'];
export type DoctrineMode = (typeof DOCTRINE_MODES)[number];
export type HybridDeviation = (typeof HYBRID_DEVIATIONS)[number];
export type LowHpSwordSkillUsage = (typeof LOW_HP_SWORD_SKILL_USAGES)[number];
export type SwordSkillWeight = (typeof SWORD_SKILL_WEIGHTS)[number];
export type DefenseStyle = (typeof DEFENSE_STYLES)[number];
export type EngageRule = (typeof ENGAGE_RULES)[number];
export type RestRule = (typeof REST_RULES)[number];
export type SwitchMode = (typeof SWITCH_MODES)[number];

export const startActivitySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('training'),
    /** skill to practise (must be slotted) */
    skillId: z.string().min(1).max(64),
    /** Omit for basic attacks. */
    swordSkillId: z.string().min(1).max(64).optional(),
    /** Omitted for solo practice. Only public training weapon types are allowed. */
    opponentWeapon: z.enum(WEAPON_TYPES).optional(),
  }),
  z.object({
    type: z.literal('hunting'),
    areaId: z.string().min(1).max(64),
    policy: huntingPolicySchema,
    /** required for high / uncertain risk areas */
    acknowledgeRisk: z.boolean().default(false),
  }),
  /** striking the rock of a story with bare hands (A69) */
  z.object({ type: z.literal('strike'), questId: z.string().min(1).max(64) }),
  /** walk to another town of the floor (A44); whatever is met on the road is met under the hunting policy */
  z.object({
    type: z.literal('travel'),
    town: z.string().min(1).max(64),
    policy: huntingPolicySchema,
    acknowledgeRisk: z.boolean().default(false),
  }),
]);
export type StartActivityRequest = z.infer<typeof startActivitySchema>;
/** Calling a hunt (or a walk) home. Without a town: to the nearest one that is known. */
export const stopActivitySchema = z.object({ town: z.string().min(1).max(64).optional() });

/** `price`: what the buyer was shown for one. Prices move with the world (A55): nobody pays more than they agreed to. */
/** `until`: what was known by then has been shown. Left out: everything. */
export const knowledgeSeenSchema = z.object({ until: z.string().datetime().optional() });

/** `request` names one press of the button: whoever got no answer asks again with the same one, and it is done once */
export const buySchema = z.object({ itemId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(99), price: z.number().int().nonnegative().optional(), request: z.string().min(8).max(64).optional() });
/** thanks for having helped with a trouble: which one, and the step it began with */
export const thanksSchema = z.object({ id: z.string().regex(/^(?:[a-z0-9-]{1,48}@\d{1,9}|beast:[a-z0-9-]{1,48})$/) });
/** Going after a great beast of the field (A76), which the player accepts the risk of, or leaving it be. */
export const seekBeastSchema = z.union([z.object({ seek: z.literal(true), acknowledgeRisk: z.literal(true) }), z.object({ seek: z.literal(false) })]);
/** Col for a work of a town (A85), and which way of doing it one is for; either of them alone will do. */
export const workGiftSchema = z.object({ amount: z.number().int().min(1).max(1_000_000).optional(), way: z.string().max(32).optional(), request: z.string().min(8).max(64).optional() })
  .refine((g) => g.amount !== undefined || g.way !== undefined);
export const sellSchema = z.object({ inventoryId: z.string().uuid(), quantity: z.number().int().min(1).max(999), request: z.string().min(8).max(64).optional() });
export const equipSchema = z.object({ inventoryId: z.string().uuid() });
export const unequipSchema = z.object({ slot: z.enum(['weapon', 'armor']) });

export const lifeActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('learn'), id: z.string().min(1).max(48) }).strict(),
  z.object({ kind: z.literal('eat'), id: z.string().min(1).max(48) }).strict(),
  z.object({ kind: z.literal('work'), id: z.string().min(1).max(48), count: z.number().int().min(1).max(24) }).strict(),
  /** `used`: the tries spent on it when the order was given, so that the same order cannot count twice */
  z.object({ kind: z.literal('enhance'), id: z.string().uuid(), by: z.enum(['self', 'town']), extra: z.boolean(), used: z.number().int().min(0).max(20) }).strict(),
  /** a cake for oneself and whoever of the party is in town (A70) */
  z.object({ kind: z.literal('cake') }).strict(),
  /** `free`: the empty beds there were when the order was given, so that the same order cannot sow twice */
  z.object({ kind: z.literal('sow'), id: z.string().min(1).max(48), beds: z.number().int().min(1).max(12), free: z.number().int().min(1).max(12) }).strict(),
  z.object({ kind: z.literal('harvest') }).strict(),
]);
export type LifeAction = z.infer<typeof lifeActionSchema>;

export const slotSkillSchema = z.object({
  skillId: z.string().min(1).max(64),
  slot: z.number().int().min(0).max(31).nullable(),
});
export type SlotSkillRequest = z.infer<typeof slotSkillSchema>;

/* ---------- responses ---------- */

export interface MeResponse {
  account: { id: string; displayName: string; role: 'player' | 'admin'; /** the ways into it */ ways: ('google' | 'password')[] } | null;
  devLoginAvailable: boolean;
  googleLoginAvailable: boolean;
  /** accounts with a name and a password of their own (PASSWORD_LOGIN) */
  passwordLoginAvailable: boolean;
  /** whether new ones can be made (PASSWORD_SIGNUP): not any more once there is Google */
  passwordSignUpAvailable: boolean;
  /** dev login needs the QA access code shown on the host's terminal */
  devAccessCodeRequired: boolean;
  /** where to write to whoever runs the game, on the privacy page (CONTACT_EMAIL) */
  contact: string | null;
}

/** One's own link to give to others, and who has come by it (A81). */
export interface InviteView {
  /** the address is /i/<code> */
  code: string;
  came: { name: string; level: number; alive: boolean }[];
}

/** How many come, how far they get and where they stop; for whoever runs the game. It names nobody. */
export interface ReportView {
  people: number;
  steps: { k: 'account' | 'character' | 'hunt' | 'level3' | 'again' | 'level5' | 'story' | 'level8' | 'raid'; /** how many got this far */ n: number; /** how many got no further and have not been back for three days */ stopped: number }[];
  /** the latest first, as days go in Korea */
  days: { day: string; /** opened without being signed in */ door: number; links: number; /** accounts made */ fresh: number; invited: number; players: number; /** of them, those of an earlier day */ back: number; minutes: number }[];
}

export interface GrowthPackage {
  archetype: GrowthArchetype;
  deltas: Partial<Record<AttributeKey, number>>;
  /** weighted growth value; equal across the three options of one choice */
  value: number;
}

export interface PendingChoiceView {
  id: string;
  level: number;
  /** two attributes +1 each: levels reached before ways of fighting existed, and those after the last of them */
  options: GrowthPackage[];
  /** the ways of fighting offered instead (A67) */
  way?: {
    offer: WayId[];
    /** levels reached since that its two attributes grow by at once */
    due: number;
    /** they go on growing by themselves up to and with this level */
    until: number;
  };
}

/** A way of fighting somebody has made its own, and the level it was chosen for (A67). */
export interface LearntWay { id: WayId; level: number }
/** How often a way of fighting had its moment, and the damage it did or kept off. */
export interface WayMomentsView { id: MomentId; n: number; dmg: number }

export interface SwordMasteryView {
  id: string;
  nameKo: string;
  patternKo: string;
  rating: number;
  uses: number;
  startupMs: number;
  postMotionDelayMs: number;
}

export interface SkillView {
  skillId: string;
  proficiency: number;
  slot: number | null;
  unlockedSwordSkills: string[];
  swordMastery: SwordMasteryView[];
  nextSwordSkill: { id: string; at: number } | null;
}

export interface CountView {
  id: string;
  nameKo: string;
  count: number;
}

/** What one kind of attack actually achieved since the hunt started (basic attacks: id null). */
export interface AttackStatView {
  id: string | null;
  nameKo: string;
  uses: number;
  landed: number;
  /** broken off by a hit during startup */
  cut: number;
  /** counter-hits taken during post-motion */
  countered: number;
  dmg: number;
  dmgTaken: number;
  /** damage dealt per second of commitment (startup + post-motion; basic: swing interval) */
  dps: number;
}

/** A camp break in progress (A48): why the character rests, for how long, and what it does there. */
export interface CampView {
  reason: 'rest' | 'stress';
  /** still looking for a place and settling in: nothing recovers faster yet */
  settling: boolean;
  minutes: number;
  cookingKo: string | null;
  fishing: boolean;
  /** the meal of this break has been eaten */
  fed: boolean;
}
/** What the camp breaks of a hunt came to (A48). */
export interface CampReportView {
  /** rests for HP, and breaks at the stress line */
  rests: number;
  breaks: number;
  /** how the time on the ground was spent */
  minutes: { hunting: number; settling: number; resting: number };
  /** times enemies found the camp */
  found: number;
  /** groups that closed in around the character and were slipped out of in time */
  ringsSlipped: number;
  eaten: CountView[];
  cooked: CountView[];
  caught: CountView[];
}
export interface HuntReportView {
  /** camp breaks since the start; absent on hunts begun before they existed */
  camp?: CampReportView;
  research: Record<'area' | 'monster', { observations: number; added: number; upgraded: number }>;
  regen: RegenerationView;
  practice: { key: AttributeKey; gain: number }[];
  newFragments: number;
  upgradedFragments: number;
  kills: CountView[];
  /** the leaders of their kind among them (A63); absent when there were none */
  chiefs?: CountView[];
  /** the chests opened, by name (A68); absent when there were none */
  chests?: string[];
  /** the places come upon, by name (A77); absent when there were none */
  sights?: string[];
  /** what its ways of fighting did (A67); absent without any */
  ways?: WayMomentsView[];
  drops: CountView[];
  potionsUsed: number;
  /** of the Col so far, what the towns paid on top (A55) */
  bounty: number;
  /** what the hired companions have kept of it: it is not in the Col told anywhere else (A84) */
  shares: number;
  damageTaken: number;
  allyDamageTaken: number;
  regeneration: number;
  allyRegeneration: number;
  predictedEvades: number;
  minHpFraction: number;
  attacks: AttackStatView[];
  /** monster wind-ups broken by a Sword Skill */
  breaks: number;
  /** Sword Skills that missed because the monster read the repeated technique */
  readMisses: number;
  /** party hunting (zero / null when alone) */
  switches: number;
  linkedHits: number;
  windowHits: number;
  timetableAttempts?: number;
  tableUses?: Record<string, number>;
  tableReads?: Record<string, number>;
  timetableLate?: number;
  packs: number;
  largestPack: number;
  aids: number;
  /** share of the damage dealt by companions (0–1) */
  allyShare: number;
  /** Phase 12: how the character held up. Panic flights and rational withdrawals are counted apart. */
  psyche?: PsycheReportView;
  /** Phase 13: protective interventions taken and declined (and why), companions' shocks and panic */
  partyPsyche?: {
    protections: number;
    declined: { panicked: number; excessiveRisk: number; unwilling: number };
    allyPanics: number;
    allyShocks: number;
    rallied: number;
  };
  /** share of monster attacks aimed at this character (0–1), null without companions */
  aimedAtMe: number | null;
}

/** A companion hunting alongside (A30). Another player's HP here is their stand-in's in this character's fights. */
/** One step of a hunter's timeline as it runs in the field (A32): `ms` = the time it commits. */
export interface TimelineStepView {
  id: string;
  kind: 'skill' | 'basic' | 'wait';
  nameKo: string;
  ms: number;
  /** technique startup and post-motion (0 for basic attacks and holds) */
  startupMs: number;
  postMs: number;
}

/** A party member's timeline, style and opening position, as the field simulation runs them (A32). */
export interface MemberTimelineView {
  weapon: WeaponType;
  style: string;
  position: PositionId;
  /** first move after contact */
  openMs: number;
  switch: SwitchMode;
  /** basic swing interval in the field (agility and style included) */
  basicMs: number;
  steps: TimelineStepView[];
}

export interface CompanionView {
  name: string;
  role: RoleId;
  kind: 'npc' | 'player';
  hp: number;
  maxHp: number;
  /** omitted in reports settled before A32 */
  timeline?: MemberTimelineView;
}

/** Battle playback event (server-resolved names; only what the character could see). */
export type StageEventView = StagePayload & {
  /** Encounter-local zero-based event index of the action start. Impacts may share one action. */
  action?: number;
  skillId?: string;
  /** Switch declaration index, only for a resolved cooperative action. */
  link?: number;
  /** Optional explicit references override default targets for split strikes. */
  actor?: number;
  target?: number;
};
/** Backdrop family of a field, and silhouette family of what lives there. Generic on purpose: neither says more than a sighting. */
export const FIELD_SCENES = ['meadow', 'forest', 'ruins', 'crag', 'marsh'] as const;
export type FieldScene = (typeof FIELD_SCENES)[number];
export const MONSTER_BODIES = ['beast', 'goat', 'canine', 'bird', 'plant', 'humanoid', 'insect', 'beetle', 'worm', 'slime', 'elemental'] as const;
/** The body plan of a creature: what a hunter learns to read, and what is drawn when it has no look of its own. */
export type MonsterBody = (typeof MONSTER_BODIES)[number];
/** Looks of their own over one of those bodies. */
export const MONSTER_LOOKS = ['cattle', 'bullLord', 'bullLordHurt', 'boarLord', 'boarLordBare', 'boarLordRooted',
  'bullman', 'bullguard', 'ringer', 'drover', 'netter', 'gladiator', 'champion', 'sneak', 'looter', 'tagger', 'slinger', 'snarer', 'greybeard',
  'spotted', 'longhorn', 'gadfly', 'buffalo', 'fightingBull', 'bronzeBird', 'mould',
  'mole', 'newt', 'bat', 'heron', 'cork', 'greatPlant', 'boulders', 'ox', 'oneHorn', 'woodWolf', 'jackal', 'greyMuzzle', 'greenWasp', 'paleWasp',
  'hare', 'potTurtle', 'marmot', 'broomTail', 'stoneMonkey', 'kite', 'vineSnake', 'mantis', 'porcupine', 'shieldKobold',
  'antelope', 'dungBeetle', 'vulture', 'lynx', 'bullfrog', 'raccoonDog', 'magpie', 'wildAss'] as const;
export type MonsterSprite = MonsterBody | (typeof MONSTER_LOOKS)[number];

type StagePayload =
  | { t: number; k: 'enc'; variant?: 'flower' | 'fruit'; name: string; sprite: MonsterSprite; amb: boolean; scout?: boolean; pack?: number; continuing?: boolean; level?: number; /** the leader of its kind (A63); its name says so as well */ chief?: 1; /** a great beast of the field (A76): beaten, it leaves wounded */ great?: 1; /** its HP fraction as it steps up, when it was hurt before */ m?: number;
      /** a mixed group (A45): the others waiting behind this one, in the order they step up */
      others?: { name: string; sprite: MonsterSprite }[] }
  | { t: number; k: 'flank'; side: number; dmg: number; h: number; tgt?: number; ah?: number }
  /** `aff`: +1 / −1 only when this account already knows the monster is weak / strong against that attack type */
  | { t: number; k: 'clash'; i: number; durability: number }
  /** the character's weapon broke (A58); `next`: the one drawn from the pack, null when there is none */
  | { t: number; k: 'broke'; weaponKo: string; nextKo: string | null; weapon: WeaponType | null }
  /** `shut`: a covered front or raised quills let half of it through; `back`: what was thrown, come back at the thrower (A86) */
  | { t: number; k: 'hit'; way?: MomentId; shut?: 1; back?: 1; swarm?: number; dmg: number; patternKo?: string; punish?: number; relay?: number; skill: string | null; m: number; aff?: 1 | -1; fx?: SwordSkillEffectKind; sw?: 1 }
  /** bleeding damage over the last second (companion `i`; omitted = the character's) */
  | { t: number; k: 'dot'; dmg: number; m: number; i?: number }
  | { t: number; k: 'miss'; skill: string | null }
  /** `i`: a companion's technique was broken off (omitted = the character's) */
  | { t: number; k: 'cut'; skill: string; i?: number }
  /** `tgt`/`ah`: aimed at companion tgt (1-based), whose HP is now ah */
  /** a way of fighting reaches an enemy beside the front one (A67); `side` counts them from 1 */
  | { t: number; k: 'wing'; side: number; dmg: number; way: MomentId; i?: number }
  | { t: number; k: 'mon'; way?: WayId; startup?: 1; /** how it looks (A86); a plain lunge where that is not told */ how?: FoeMotion; res: 'hit' | 'counter' | 'evade' | 'parry' | 'guard' | 'dodge'; dmg: number; ability: string | null; h: number; tgt?: number; ah?: number }
  /**
   * a hunter starts an action (companion `i`, omitted = the character): a technique (`skill` name, `s` ms startup), a
   * basic swing or a timeline hold; `d` = the time it commits
   */
  | { t: number; k: 'act'; a: 'skill' | 'basic' | 'wait'; d: number; s?: number; skill?: string; i?: number }
  /**
   * the monster winds up for `w` ms, aimed at companion tgt (omitted = the character). `sprung`: the blow it was winding up already
   * falls sooner, `w` ms from now; `grown`: so many times it has done this before, and it has become harder with each (A89)
   */
  | { t: number; k: 'wind'; how?: FoeMotion; ability: string | null; w: number; tgt?: number; sprung?: 1; grown?: number }
  /** a Sword Skill broke the wind-up off (`by` = companion; omitted = the character) */
  | { t: number; k: 'break'; ability: string | null; by?: number }
  /** a companion's attack; dmg 0 = missed */
  | { t: number; k: 'ally'; way?: MomentId; shut?: 1; back?: 1; swarm?: number; i: number; patternKo?: string; punish?: number; relay?: number; skill: string | null; dmg: number; m: number; fx?: SwordSkillEffectKind }
  | { t: number; k: 'down'; i: number }
  | { t: number; k: 'aid'; i: number; h: number; tgt?: number }
  | { t: number; k: 'strain'; i: number; h: number }
  | { t: number; k: 'regen'; i: number; h: number; gain: number; relieved: boolean; potion: boolean }
  /** Switch: hunter `to` steps in for `from` (0 = the character); `cover`: in front of a hunter in danger */
  | { t: number; k: 'switch'; from: number; to: number; cover?: 1; prepared?: 1 }
  /** the monster reads hunter `who` repeating `skill` (stage n) */
  | { t: number; k: 'read'; who: number; skill: string; n: number }
  /** hate per hunter (index 0 = the character) */
  | { t: number; k: 'hate'; v: number[] }
  | { t: number; k: 'howl' }
  | { t: number; k: 'potion'; h: number }
  | { t: number; k: 'heal'; h: number }
  | { t: number; k: 'flee'; ok: boolean }
  | { t: number; k: 'crystal'; done: boolean }
  | { t: number; k: 'kill'; h: number; effort: number; col: number; drops: string[]; xp: number }
  | { t: number; k: 'dead' }
  | { t: number; k: 'reset' }
  /** the enemy in front has got away, and has left nothing behind (A89) */
  | { t: number; k: 'gone' }
  /** `ring`: slipped out of a ring of enemies before it closed */
  | { t: number; k: 'avoid'; ok: boolean; ring?: 1 }
  | { t: number; k: 'rest' }
  /** a round of a camp break (A48): why, at a known camp spot or in hiding, what is cooking, eaten or caught */
  | { t: number; k: 'camp'; why: CampView['reason']; known: boolean; /** bouts of settling in left, this one included */ setup?: number; fish?: 1; cookKo?: string; ateKo?: string; caughtKo?: string; over?: 1 }
  /** a chest (A68): sealed and come upon, opened, its alarm gone off, or left shut because the ring was not beaten */
  | { t: number; k: 'chest'; how: 'seen' | 'opened' | 'call' | 'lost'; nameKo: string }
  | { t: number; k: 'sight'; nameKo: string };

/** walking out to the ground, hunting there, or walking to a town */
export type HuntPhase = 'approach' | 'hunting' | 'returning';

export interface StageBoutView {
  /** Omitted on v0 saves. Actor 0 is self, 1..N are party members, -1 is the primary enemy. */
  encounterId?: string;
  slots?: number[];
  profiles?: { weapon?: WeaponType; tempo?: number; masteryBand?: number }[];
  /** real start time of this bout (ISO) */
  at: string;
  phase: HuntPhase;
  /** simulated fight time (ms) */
  dur: number;
  h0: number;
  maxHp: number;
  ev: StageEventView[];
  /** companions in this bout; event index i refers to party[i − 1] */
  party?: (CompanionView & { weapon?: WeaponType; style?: string; position?: PositionId })[];
  /** the character's style and position in this bout */
  me?: { style: string; position: PositionId };
}

export interface StageView {
  /** Unversioned v0 remains readable. 'at' is the inclusive start, cursor is the exclusive end. */
  version?: 1;
  cursor?: number;
  boutMs: number;
  scene: FieldScene;
  /** what a great beast left standing on this ground (A76) */
  landmark?: 'tree' | 'horns';
  /** what the towns have standing on this ground (A85) */
  works?: WorkLook[];
  weapon: WeaponType | null;
  bouts: StageBoutView[];
}

/** How far a rock is that bare hands take apart (A69), in blows. */
export interface StrikeView {
  questId: string;
  /** the layer one is at, counted from 1, and how many there are */
  layer: number;
  layers: number;
  /** blows struck at this layer, and how many take it off */
  have: number;
  need: number;
  /** how long one takes this character */
  everyMs: number;
  /** standing before it now; otherwise the layer begun is whole again */
  on: boolean;
}
export interface ActivityView {
  work?: { recipe: string; count: number };
  /** striking a rock (A69), and what is said beside it meanwhile */
  strike?: StrikeView & { asideKo: string | null };
  type: ActivityType;
  opponentWeapon: WeaponType | null;
  /** training only */
  skillId: string | null;
  swordSkillId: string | null;
  startedAt: string;
  checkpointAt: string;
  risk: RiskLevel;
  location: string;
  /** hunting area display name */
  locationNameKo: string | null;
  /** totals since start */
  /** party companions hunting alongside (hunting only; empty when alone) */
  companions: CompanionView[];
  totals: { xp: number; proficiency: number; bouts: number; col?: number };
  /** why XP is not being gained, if applicable */
  xpCapped: boolean;
  /** hunting only */
  areaId: string | null;
  policy: HuntingPolicy | null;
  phase: HuntPhase | null;
  /** resting at a camp instead of hunting (A48); null or absent while hunting */
  camp?: CampView | null;
  /** on the road: out to the ground, home from it, or between two towns (null while hunting) */
  /** set while it goes home for its weapon's sake (A58): to have it repaired and come back, or because it has none left; `fists`: it has none and hunts on without (A69) */
  weaponCall: 'worn' | 'unarmed' | 'fists' | null;
  walk: {
    kind: 'out' | 'home' | 'trip';
    /** the ground or the town at the end of the walk */
    toKo: string;
    town: string | null;
    /** bouts of walking left */
    bouts: number;
  } | null;
  /** the towns one can turn to from here, nearest first: where a recall leads (hunting only) */
  recall: TownDistance[];
  report: HuntReportView | null;
  /** recent bouts for the side-scrolling battle playback (hunting only) */
  stage: StageView | null;
}

export interface ItemInfoView {
  itemId: string;
  nameKo: string;
  kind: 'weapon' | 'armor' | 'consumable' | 'material';
  descKo: string;
  sell: number;
  weapon?: { type: WeaponType; atk: number; intervalMs: number; strengthScale?: number; durability: number };
  armor?: { def: number };
  /** weapons and armour: whose floor's line it is, and the level it takes to put it on */
  gear?: { floor: number; level: number };
  /** weapons (A51): `atk` above already counts the level; `perLevel` is what one more adds */
  enhance?: { line: 'starter' | 'shop' | 'crafted'; floor: number; level: number; used: number; perLevel: number };
}

export interface InventoryItemView extends ItemInfoView {
  id: string;
  quantity: number;
  equippedSlot: 'weapon' | 'armor' | null;
}

export interface ShopItemView extends ItemInfoView {
  price: number;
  /** what it costs in ordinary times, where that is something else */
  usual?: number;
  /** every shop of the floor has it, only the smith of this town, or the trader while it is here */
  shelf: 'common' | 'town' | 'road';
}
export interface ShopResponse {
  floor: number;
  townKo: string;
  /** how the town fares: what keeps one alive costs more or less than usual (per cent) */
  now: TownNowView | null;
  items: ShopItemView[];
}

/* ------------------------------------------------------------ the world goes on (A55) */

/** A ground at this hour: how full it is, what the towns pay on top of the Col a hunt brings in (per cent), and who else is out there. */
export interface GroundNowView {
  mood: 'calm' | 'stir' | 'swarm';
  bounty: number;
  others: number;
  /** the trouble that goes on there */
  trouble?: string;
  /** what the towns have standing there (A85) */
  works?: GroundWorkView[];
}
export interface TownNowView {
  mood: 'easy' | 'uneasy' | 'dire';
  /** per cent on or off the price of supplies */
  supplies: number;
  trader?: true;
  /** the work of this town that stands (A85) */
  work?: GroundWorkView;
}
/** A trouble that everybody on the floor can lend a hand with, by hunting on its ground. */
export interface IncidentView {
  id: string;
  nameKo: string;
  textKo: string | null;
  areaId: string;
  areaKo: string;
  /** null: a town the character has not found yet */
  townKo: string | null;
  endsAt: string;
  done: number;
  need: number;
  /** the character's own part, and how much of one earns thanks */
  mine: number;
  asked: number;
  others: number;
}
export interface ThanksView {
  /** the wounds one left a great beast of the field, where it is that one is thanked for (A76) */
  wounds?: number;
  id: string;
  nameKo: string;
  textKo: string | null;
  kills: number;
  payKo: string;
  townKo: string | null;
  /** the character stands in that town */
  ready: boolean;
}
/**
 * A great beast of the field (A76), as word of it goes round. Everybody's wounds bring it down together; nobody is ranked by theirs.
 */
export interface BeastView {
  id: string;
  floor: number;
  nameKo: string;
  /** the how-manieth of its kind (A82) */
  round: number;
  look: MonsterSprite;
  /** what goes round about it, and how it is seen now; once it has fallen, whether that was the last of them, and what stayed of it */
  leadKo: string;
  textKo: string;
  /** the ground it is on now, or fell on. Null: one the character cannot find */
  area: { id: string; nameKo: string; scene: FieldScene } | null;
  /** what stands where it fell; null before that */
  stays: 'tree' | 'horns' | null;
  /** how many the character would stand before it with now, itself included */
  together: number;
  /** when it moves on; null: it keeps to its ground */
  leavesAt: string | null;
  wounds: number;
  /** the wounds of each part of its life: with every part it changes */
  stages: number[];
  /** the character's own */
  mine: number;
  seeking: boolean;
  /** what the account has found out about how it fights as it is now */
  moves: { nameKo: string; factKo: string }[];
  /** how its meeting in this step of the world ended, once it had one; and when there can be another */
  met: 'won' | 'lost' | null;
  againAt: string;
  /** fewer than so many who can fight keep their distance */
  least: number;
  /** what cannot be reached as long as it stands */
  barsKo: string | null;
  fallenAt: string | null;
  /** on the page of the news: whoever wounded it, by the time of their first wound */
  names?: BeastHunterView[];
  /** and those before it that have fallen, the latest first */
  before?: { round: number; fallenAt: string; names: BeastHunterView[] }[];
}
export interface BeastHunterView { name: string; mine?: true; last?: true }
export interface WorldNewsView { kind: 'incident' | 'ground' | 'town' | 'trader' | 'beast' | 'work'; tone: 'good' | 'bad' | 'plain'; textKo: string; /** says only where a beast was seen */ where?: true }
export interface WorldView {
  floor: number;
  /** when the world takes its next step */
  nextAt: string;
  incidents: IncidentView[];
  thanks: ThanksView[];
  news: WorldNewsView[];
  /** the great beast of the floor, if word of it has come round and it stands */
  beast: BeastView | null;
  /** a work of a town that is being paid for (A85): the one worth a word now */
  work: WorkGlanceView | null;
  /** the trader, where it is in a town one knows; `late`: it could not get where it wanted */
  trader: { townKo: string; here: boolean; late: boolean } | null;
}
/* ---- the works of the towns (A85) ---- */
export interface WorkGlanceView { id: string; nameKo: string; townKo: string; need: number; have: number; mine: number }
/** One of the two ways a work can be done. `voices`: how many are for it, each counted once; `before`: it was done this way last. */
export interface WorkWayView { id: string; nameKo: string; textKo: string; doesKo: string; look: WorkLook; voices: number; mine?: true; before?: true }
/** What stands on a ground or in a town, and what it does there. */
export interface GroundWorkView { nameKo: string; doesKo: string; look: WorkLook }
export interface TownWorkView {
  id: string;
  nameKo: string;
  townKo: string;
  /** the character is in that town */
  here: boolean;
  /** 1: it is being built; from 2 on it is kept up */
  round: number;
  /** whom it was meant for */
  level: number;
  textKo: string;
  need: number;
  /** what has come together, the town's own part included; what one gave oneself; and how much more one may */
  have: number;
  mine: number;
  most: number;
  /** it is being paid for now; otherwise that is done, and `next` says from when it holds */
  open: boolean;
  ways: WorkWayView[];
  /** it stands until then; `worn`: that is over, and it does nothing until it has been seen to */
  stands: { wayKo: string; doneKo: string; doesKo: string; look: WorkLook; until: string; worn?: true } | null;
  next: { wayKo: string; from: string } | null;
  /** everybody who gave to this round, by when they first did: nobody is told how much */
  names: { name: string; mine?: true }[];
}
export interface WorksResponse { floor: number; /** one can only give while in a town */ inTown: boolean; /** the least one gives at a time, and how many days one round holds */ least: number; days: number; works: TownWorkView[] }
export interface WorkGivenResponse { /** what was taken: never more than was missing */ given: number; /** that was the last of it */ paid: boolean; works: WorksResponse; dashboard: DashboardResponse }

export interface WorldNewsResponse { floor: number; /** standing or fallen, with the names of whoever wounded it */ beast: BeastView | null; steps: { at: string; news: WorldNewsView[] }[] }

/**
 * One move of a sighted monster as this account knows it (A29). Timing is a band when only observed, about 0.1 s when
 * inferred and exact when verified. `breakable`: 'testing' after Sword Skills have landed inside its wind-up a few
 * times, 'yes'/'no' once that break fact is inferred; null when never tried.
 */
export interface LearnedRange {
  low:number;
  high:number;
  confidence:'observed'|'inferred'|'verified';
}
export interface MonsterMoveView {
  moveId?: string;
  windup?: LearnedRange;
  recovery?: LearnedRange;
  swordSkill?: boolean;
  key: string;
  nameKo: string;
  /** attack kind (돌진, 찌르기 …); null for non-attacks such as a howl */
  patternKo: string | null;
  state: FragmentState;
  band: 'short' | 'mid' | 'long';
  windupMs: number | null;
  recoverMs: number | null;
  breakable: 'yes' | 'no' | 'testing' | null;
  unblockable: boolean;
  /** how it comes, once that is known (A86) */
  manner?: MoveManner;
}

export interface KnownMonsterView {
  conditions?: MoveCondition[];
  interval?: LearnedRange;
  ratings?: {name:string; band:LearnedRange}[];
  roleHint?: string;
  practiceHint?: string;
  moves: MonsterMoveView[];
  /** time between attacks once measured: about 0.1 s when inferred, exact when verified; null otherwise */
  intervalMs: number | null;
  facts: FactSlotView[];
  id: string;
  nameKo: string;
  /** the companion who has met it; the character has not */
  toldBy?: string;
  /** the story for which the character does not fight it here, whatever its rule says (A46) */
  sparedFor?: string;
  /** `factKo`: what it does, from a guess on; until then it has a name and no more */
  abilities: { id: string; nameKo: string; factKo?: string }[];
  drops: string[];
}

/** A town the character knows, or has from a companion, and the walk to it in bouts (A44). */
export interface TownDistance {
  id: string;
  nameKo: string;
  bouts: number;
}

export interface TownPlaceView extends TownDistance {
  noteKo: string;
  /** the crime-prevention code holds: here the nerves settle as well */
  safeZone: boolean;
  /** the town the character stands in */
  here: boolean;
  /** the ground the walk crosses: what lives there is what one meets (null: here) */
  via: { nameKo: string | null; risk: RiskLevel } | null;
  /** the companion whose word this is; the character has neither been there nor mapped the way */
  toldBy?: string;
  /** stories that have somebody waiting here */
  stories?: string[];
  /** errands somebody here is waiting for, of which the pack holds a full lot */
  errands?: ErrandMarkView[];
  /** what the character's own stories have left behind here */
  traces?: string[];
  now?: TownNowView;
}

export interface HuntingAreasResponse {
  areas: HuntingAreaView[];
  /** the towns of this floor that are known, the one the character stands in first */
  towns: TownPlaceView[];
}

export interface HuntingAreaView {
  /** the character's stories that go on here */
  stories?: QuestMarkView[];
  /** the errands it has taken on that it knows to be filled here */
  errands?: ErrandMarkView[];
  now?: GroundNowView;
  /** something on this ground that was not always there (A76) */
  stays?: { nameKo: string; textKo: string };
  trailHint?: string;
  /** the companion whose map shows the way here */
  toldBy?: string;
  fruitKnown?: boolean;
  flowerKnown?: boolean;
  floor: number;
  referenceLevel: number;
  xpRate: number;
  growthRate: number;
  id: string;
  nameKo: string;
  publicNoteKo: string;
  risk: RiskLevel;
  visited: boolean;
  knownMonsters: KnownMonsterView[];
  crystalAllowed: boolean;
  /** Resting there (A48): how often something finds the resting hunter, as word of mouth has it, and the places one's own map (or a companion's) shows. */
  rest: { raids: 'rare' | 'some' | 'often'; camp: boolean; water: boolean };
  /** the walk before the hunt starts, from the town the character stands in (0: it starts at once) */
  approachBouts: number;
  /** the known towns one can walk to from here, nearest first: an automatic retreat makes for the first */
  towns: TownDistance[];
}

export interface DeathView {
  characterId: string;
  /** its last fight was written down and can be asked for (GET /api/away) */
  scene: boolean;
  characterName: string;
  level: number;
  diedAt: string;
  livedMs: number;
  areaName: string | null;
  cause: { combatMs?: number; monsterName: string; abilityName: string | null; damage: number; hpBefore: number };
  lost: {
    level: number;
    attributeTotal: number;
    skills: { skillId: string; proficiency: number }[];
    col: number;
    items: { itemId: string; nameKo: string; quantity: number }[];
  };
  retained: { fragments: number; tactics: number };
  finalLog: string[];
  life: LifeView;
  /** died in a raid: what it had said on its eve (A71) */
  saidKo: string | null;
  /** died in a raid: how that one ended, and where its report is. `bossLeft`: % of the boss's HP */
  raid: { battleId: string; floor: number; won: boolean; bossLeft: number | null } | null;
}
/** What a character did in its time (A66). */
export interface LifeView {
  /** stories seen through, the last one last: how they ended, and what stayed behind in the town because of it */
  stories: { nameKo: string; endingKo: string; traceKo: string }[];
  /** what stayed behind of the errands done to the end */
  helped: string[];
  /** stories nobody will see the end of now */
  unfinished: string[];
  towns: string[];
  troubles: string[];
  /** companions who told it their tale to the end (A73) */
  heard: string[];
  /** bosses it stood before, how often, and whether it was there when the way opened */
  bosses: { floor: number; times: number; opened: boolean }[];
  /** the great beasts of the field it wounded, and whether they have fallen (A76) */
  beasts: { nameKo: string; wounds: number; felled: boolean }[];
  /** the companion of its stories, who put its name on the plaque */
  engravedBy: string | null;
}

export interface CharacterEventView {
  id: number;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface RegenerationView {
  targeted?: number;
  value: number;
  seen: number;
  free: number;
  relieved: number;
}

export interface FamiliarityRowView {
  useRating?: number;
  faceRating?: number;
  sources?: { basic: number; technique: number; faced: number };
  id: string;
  nameKo: string;
  rating: number;
  seen: number;
  /** Bonus chances in percentage points before combat caps and situational penalties. */
  hitBonus: number;
  evadeBonus: number;
}

export interface FamiliarityView {
  regen: RegenerationView;
  trainingPatterns: Record<WeaponType, string>;
  use: FamiliarityRowView[];
  face: FamiliarityRowView[];
  pattern: FamiliarityRowView[];
}

export interface PsycheReportView {
  shocks: { composed: number; shaken: number; panicked: number };
  panicFlights: number;
  panicEscapes: number;
  rationalWithdrawals: number;
  stressGained: number;
  stressRelieved: number;
  peakStress: number;
  recent: {
    t: number; bout: number; condition: 'composed' | 'shaken' | 'panicked'; severity: number; tolerance: number;
    cause: 'blow' | 'lowHp' | 'allyDown';
    factors: { damage: number; lowHp: number; surprise: number; knowledge: number; stress: number; allies: number; escape: number };
  }[];
}

/** the kitchen garden (A52): how many beds there are, and what stands in those that are sown */
export interface GardenView { beds: number; sown: { bed: number; crop: string; readyAt: string }[] }

export interface CharacterView {
  id: string;
  name: string;
  status: CharacterStatus;
  level: number;
  xp: number;
  xpForNext: number;
  hp: number;
  maxHp: number;
  col: number;
  floor: number;
  /** the town the character stands in; while it is out, the one it set out from */
  /** `cake`: they bake the one that brings luck here (A70) */
  town: { id: string; nameKo: string; safeZone: boolean; cake?: true };
  /** tries at enhancing that luck still goes with (A70) */
  luck: number;
  startingWeapon: WeaponType;
  attributes: Attributes;
  /** Sparse additional use-based abilities; absent on older servers and saves. */
  abilityPractice?: AbilityPractice;
  features?: FeatureId[];
  acquiredFeatures?: FeatureId[];
  /** Phase 12: persistent stress 0–100, counting rest in town up to now; absent on older servers */
  stress?: number;
  /** null: has not learned to farm */
  garden?: GardenView | null;
  familiarity: FamiliarityView;
  practice: {
    floor: number;
    budget?: { used: number; cap: number };
    limits: { levelCap?: number; attributes: number; proficiency: number; familiarity: number; xpSlowdown: number };
    points: Partial<Record<AttributeKey, number>>;
  };
  skillSlots: number;
  skills: SkillView[];
  pendingChoices: PendingChoiceView[];
  /** its ways of fighting, in the order they were chosen (A67) */
  ways: LearntWay[];
  activity: ActivityView | null;
  inventory: InventoryItemView[];
  huntingPolicy: HuntingPolicy;
  recentEvents: CharacterEventView[];
  createdAt: string;
  serverTime: string;
}

export interface WorldFloorView {
  floor: number;
  state: FloorState;
}

export interface KnowledgeSummaryView {
  fragments: number;
  /** fragments changed since the archive was last viewed */
  newCount?: number;
}

/* ---------------------------------------------------------------- knowledge (M3) */
export type FragmentState = 'observed' | 'inferred' | 'verified';
export type SlotState = FragmentState | 'unknown';
export type MapTerrainView = 'entrance' | 'path' | 'grass' | 'thicket' | 'rock' | 'water' | 'den' | 'camp';

/** An unknown cell carries only its position: the client cannot learn anything else about it. */
export type MapCellView =
  | { x: number; y: number; state: 'unknown' }
  | { x: number; y: number; state: FragmentState; terrain: MapTerrainView; observations: number; isNew: boolean };

export interface AreaMapView {
  id: string;
  nameKo: string;
  floor: number;
  visited: boolean;
  width: number;
  height: number;
  cells: MapCellView[];
  explored: number;
  total: number;
  newCount: number;
  /** what this map knowledge currently does in play */
  effects: string[];
}

export type FactCategory = 'identity' | 'habitat' | 'attack' | 'interval' | 'defense' | 'pursuit' | 'affinity' | 'ability' | 'phase' | 'drop';

export interface FactSlotView {
  /** stable within this response only; never derived from undiscovered ids, nor from how many of them there are */
  key: string;
  category: FactCategory;
  labelKo: string;
  state: SlotState;
  /** null when unknown */
  valueKo: string | null;
  observations: number;
  isNew: boolean;
  /** what knowing this does in play (tactics it improves) */
  effectKo: string | null;
}

export interface MonsterKnowledgeView {
  id: string;
  nameKo: string;
  sprite: MonsterSprite;
  /** the floors this account has seen it on; none where it has only heard of it */
  floors: number[];
  /** the grounds it has seen it on: what the slot of its habitat names */
  places: { id: string; nameKo: string }[];
  isNew: boolean;
  slots: FactSlotView[];
  known: number;
}

/** What is new about one thing since the archive was last viewed. */
export interface RecentKnowledgeView {
  kind: 'area' | 'town' | 'quest' | 'errand' | 'monster' | 'companion' | 'other';
  /** null for whatever of this kind the account has not come upon itself: one entry for all of it, and no page to look it up on */
  id: string | null;
  nameKo: string;
  /** fragments */
  count: number;
}

/** Where a place stands on the chart of its floor: percent from the west and from the north. */
export interface ChartPoint { x: number; y: number }
/** A known town, as the world map shows it. */
export interface MapTownView { id: string; nameKo: string; floor: number; noteKo: string; safeZone: boolean; isNew: boolean; at: ChartPoint }
/** `shut`: nothing has been decided about it; `seek`: the character has set out to open it; `left`: not for now */
export type ChestState = 'shut' | 'seek' | 'left' | 'open';
export type ChestDecision = 'seek' | 'left';
export interface ChestView {
  id: string;
  x: number;
  y: number;
  nameKo: string;
  sealed: boolean;
  state: ChestState;
  /** sealed and still shut: how many more come at the alarm than there are hunters */
  more?: number;
  /** what is written in it, once any character of the account has opened it */
  noteKo?: string;
}
/** What a work of a town looks like once it stands (A85). */
export type WorkLook = 'path' | 'lamps' | 'hut' | 'bells' | 'bridge' | 'cart' | 'tower' | 'store' | 'tent' | 'wall' | 'door';
/** What stands at a place on the map, for its picture. */
export type SightLook =
  | 'hill' | 'bed' | 'tree' | 'stump' | 'reeds' | 'scarecrow' | 'sign' | 'posts' | 'tower' | 'ladder' | 'lamp' | 'hearth' | 'mill' | 'vent'
  | 'tracks' | 'stones' | 'swirl' | 'fruit' | 'hole' | 'glints' | 'heap' | 'ford' | 'log' | 'quills' | 'shield' | 'net'
  | 'gate' | 'pillar' | 'seats' | 'marks' | 'plan' | 'stairs' | 'holds' | 'ring' | 'statue' | 'bull'
  | 'paws' | 'lid' | 'mounds' | 'swept' | 'coat' | 'coils' | 'mown'
  | 'hops' | 'groove' | 'bones' | 'mask' | 'pool' | 'hollow' | 'nest' | 'dents';
/** A place the account has stood at (A77), and what it knows from there. */
export interface SightView {
  id: string;
  x: number;
  y: number;
  look: SightLook;
  nameKo: string;
  noteKo: string;
  gaveKo: string[];
  /** the story that begins here, once it has been heard of */
  story?: { id: string; nameKo: string };
}
export interface ChestToDecide { areaId: string; nameKo: string }
/** A ground one knows the way to: its own map, and where it lies. */
export interface MapGroundView extends AreaMapView {
  at: ChartPoint;
  scene: FieldScene;
  /** the chests on the cells one knows (A68): how many are left on the others is not said */
  chests: ChestView[];
  /** the places one has stood at: that there are others is not said */
  sights: SightView[];
  /** the known towns with a road from here, nearest first */
  towns: TownDistance[];
  /** the ground whose map showed the way here */
  from?: string;
}

export interface KnowledgeResponse {
  summary: {
    total: number;
    byState: Record<FragmentState, number>;
    /** all of `recent` together */
    newCount: number;
    seenAt: string | null;
    /** when this was so: whoever has been shown it has seen nothing that came later */
    asOf: string;
  };
  recent: RecentKnowledgeView[];
  areas: MapGroundView[];
  towns: MapTownView[];
  monsters: MonsterKnowledgeView[];
  /** what is known of the stories, in numbers: the quest page tells them */
  stories: { heard: number; steps: number; endings: number };
}

export interface DashboardResponse {
  /** letters about a party that wait for this character's answer (A57) */
  partyLetters: number;
  /** a sealed chest on the ground one is hunting on, about which nothing has been decided (A68) */
  chest: ChestToDecide | null;
  character: CharacterView | null;
  /** most recent death not yet acknowledged (shown before creating a new character) */
  death: DeathView | null;
  world: { frontier: number; floors: WorldFloorView[] };
  knowledge: KnowledgeSummaryView;
  /** the running battle this character fights in */
  battleId: string | null;
  /** the raid this character will set out with, once its hour is booked */
  departure: { raidName: string; startsAt: string; /** its eve has come, and one has said nothing yet (A71) */ quiet?: true } | null;
  /** the character's stories at a glance */
  quests: QuestGlanceView | null;
  /** the meeting before the floor's boss is being held for it (A72) */
  meeting: boolean;
  /** companions sit at the inn, or one who is out with it seems to have something to say (A73) */
  evening: EveningMark | null;
  /** what goes on around it */
  around: WorldView | null;
  /** somebody walks along with a new character: until they part, the first page tells of nothing else (A61) */
  opening: OpeningView | null;
  /** something happened while the player was away, and has not been read yet (A62): GET /api/away has it */
  away: AwayMark | null;
}

/** `table`: an evening waits in the town one has come back to. `road`: whoever would stay up, were one to go home now. */
export type EveningMark = { at: 'table'; townKo: string; people: string[] } | { at: 'road'; whoKo: string };
export interface TalePartView { titleKo: string; textKo: string }
/** An evening at the inn after a hunt with companions (A73); null when there is none. */
export interface EveningResponse { evening: EveningView | null }
export interface EveningView {
  townKo: string;
  areaKo: string;
  /** how long the hunt was */
  minutes: number;
  people: string[];
  /** companions of that hunt who have gone to bed already */
  early: string[];
  talk: { who: string; textKo: string }[];
  /** who stays up when the others go, if anybody has something left to tell */
  stays: string | null;
  /** one has got up, or heard whoever stayed */
  over: boolean;
  /** what they told; the last part asks something, once */
  tale: (TalePartView & { who: string; before: TalePartView[]; answers: { id: string; textKo: string }[]; saidKo: string | null; replyKo: string | null }) | null;
}
/** What a companion has told so far, to be read again. `leftKo`: what is left of them, when they have died after the last part. */
export interface TaleView { parts: TalePartView[]; saidKo: string | null; replyKo: string | null; leftKo: string | null }

/** What stands in the room one stays in (A74), by what it is there for; `n`: how many of it. */
export interface RoomThing {
  kind: 'notes' | 'plan' | 'map' | 'chest' | 'stone' | 'horn' | 'banner' | 'candle' | 'poster' | 'cup' | 'ribbon' | 'plate' | 'bough' | 'tip';
  n: number;
  nameKo: string;
  textKo: string;
}
export interface RoomView {
  townKo: string;
  nameKo: string;
  lineKo: string;
  look: 'attic' | 'loft' | 'stone' | 'farm' | 'water' | 'tree' | 'inn';
  /** only what is there: never what could be */
  things: RoomThing[];
}

/** An absence there is something to tell of: when the player was last there, and since when they are back. */
export interface AwayMark {
  from: string;
  until: string;
}
/** What happened while the player was away (A62); after a death, the last fight and what led up to it. */
export interface AwayView extends AwayMark {
  /** the ground the fight was on */
  areaKo: string;
  /** the one bout that came nearest to a death, to be played as it was fought */
  stage: StageView;
  sums: { minutes: number; kills: number; chiefs?: number; chests?: number; sights?: number; /** left a great beast of the field (A76) */ wounds?: number; xp: number; col: number; /** kept by the hired companions (A84) */ shares?: number; levels: number; learned: number; potions: number };
  /** what was come upon or done in that time that is rarer than a fight, the rarest first: a great beast brought down or wounded, a town, a place on the map */
  finds: { k: 'felled' | 'town' | 'wound' | 'place'; nameKo: string }[];
  /** how and where the hunt ended; null while it goes on. `reason`: as in the event of it, or 'trip' for a walk that has arrived */
  ending: { at: string; how: 'withdrawn' | 'escaped'; townKo: string; reason: string | null } | null;
}

/** The first quarter of an hour of a character (A61). */
export interface OpeningView {
  /** asked along at the gate; out together; over, and parting for now */
  phase: 'meet' | 'together' | 'farewell';
  /** what the companion says of the last character of this account they walked with (A66) */
  mournsKo: string | null;
  /** the companion, and what they say now */
  nameKo: string;
  saysKo: string | null;
  /** what they say to a growth that waits to be chosen */
  grownKo: string | null;
  areaId: string;
  areaKo: string;
  /** as this character has to judge it: with what is known of the ground, not what it is said to be */
  risk: RiskLevel;
  /** the story the two of them are in, as the quest page has it */
  quest: QuestView | null;
}
export const OPENING_ANSWERS = ['together', 'alone', 'rest'] as const;
export type OpeningAnswer = (typeof OPENING_ANSWERS)[number];
/** At the inn (A73): to stay with whoever stays up, to say something to what they ask (null: to only listen), or to get up. */
export const eveningSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('stay') }).strict(), z.object({ do: z.literal('leave') }).strict(),
  z.object({ do: z.literal('answer'), answer: z.string().max(8).nullable() }).strict(),
]);
export type EveningAct = z.infer<typeof eveningSchema>;
export const openingSchema = z.object({ answer: z.enum(OPENING_ANSWERS), acknowledgeRisk: z.boolean().default(false) }).strict();

export interface ApiError {
  error: string;
  message: string;
}

/* ---------------------------------------------------------------- market (M3) */
export const createAuctionSchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(999),
  startPrice: z.number().int().min(1).max(1_000_000),
  buyoutPrice: z.number().int().min(1).max(1_000_000).nullable().default(null),
  hours: z.union([z.literal(1), z.literal(6), z.literal(24)]),
});
export type CreateAuctionRequest = z.infer<typeof createAuctionSchema>;
export const bidSchema = z.object({ amount: z.number().int().min(1).max(1_000_000) });
export const createInfoListingSchema = z.object({
  subjectKind: z.enum(['monster', 'area', 'quest']),
  subjectId: z.string().min(1).max(64),
  price: z.number().int().min(1).max(1_000_000),
});
export type CreateInfoListingRequest = z.infer<typeof createInfoListingSchema>;

export interface AuctionView {
  id: string;
  item: ItemInfoView;
  quantity: number;
  sellerName: string;
  startPrice: number;
  buyoutPrice: number | null;
  currentBid: number | null;
  /** the lowest acceptable next bid */
  minBid: number;
  bids: number;
  endsAt: string;
  status: 'open' | 'sold' | 'expired' | 'cancelled';
  mine: boolean;
  /** this character holds the current high bid */
  leading: boolean;
}

export interface InfoListingView {
  id: string;
  /** subject label; a monster or a story the buyer has not heard of is never named */
  subjectKo: string;
  subjectKind: 'monster' | 'area' | 'quest';
  floor: number;
  sellerName: string;
  price: number;
  sales: number;
  createdAt: string;
  mine: boolean;
  /** buyer's comparison: offered N, already known K, genuinely new N−K (contents never previewed) */
  offered: number;
  alreadyKnown: number;
  newCount: number;
  /** known now but at lower confidence than offered */
  upgrades: number;
  pricePerNew: number | null;
  purchased: boolean;
}

export interface SellableSubjectView {
  kind: 'monster' | 'area' | 'quest';
  id: string;
  nameKo: string;
  fragments: number;
}

export interface MarketResponse {
  inTown: boolean;
  col: number;
  auctions: AuctionView[];
  myAuctions: AuctionView[];
  infoListings: InfoListingView[];
  myInfoListings: InfoListingView[];
  sellableItems: InventoryItemView[];
  sellableSubjects: SellableSubjectView[];
  fees: { auction: number; info: number };
}

export interface InfoPurchaseResult {
  newFragments: number;
  upgraded: number;
  /** slot keys (monster) or "x.y" cells (map) whose state changed with this purchase */
  changed: string[];
  monster: MonsterKnowledgeView | null;
  area: AreaMapView | null;
  /** a story: what is now known of it, by name */
  quest: { nameKo: string; lines: string[] } | null;
}


/* ---------------------------------------------------------------- tactical combat (M4) */
export const ROLE_IDS = ['tank', 'striker', 'support'] as const;
export type RoleId = (typeof ROLE_IDS)[number];
export const DIRECTIVE_CATEGORY_IDS = ['formation', 'offense', 'defense', 'targetPriority', 'switch', 'swordSkill', 'mechanic', 'recovery', 'withdrawal', 'timing'] as const;
export type DirectiveCategoryId = (typeof DIRECTIVE_CATEGORY_IDS)[number];

/** What a party is out for, and how one gets in: at once, after the leader's yes, or by invitation only (A57). */
export const PARTY_PURPOSES = ['hunt', 'raid', 'story'] as const;
export type PartyPurpose = (typeof PARTY_PURPOSES)[number];
export const PARTY_ENTRIES = ['open', 'ask', 'closed'] as const;
export type PartyEntry = (typeof PARTY_ENTRIES)[number];
/** The notice a leader puts up. `areaId`: a ground the leader knows the way to. */
export const partyNoticeSchema = z.object({
  purpose: z.enum(PARTY_PURPOSES), entry: z.enum(PARTY_ENTRIES), areaId: z.string().min(1).max(40).nullable(),
  minLevel: z.number().int().min(1).max(99), roles: z.array(z.enum(ROLE_IDS)).max(3),
}).strict();
export type PartyNotice = z.infer<typeof partyNoticeSchema>;
export const createPartySchema = z.object({
  name: z.string().trim().min(1).max(24), role: z.enum(ROLE_IDS),
  purpose: z.enum(PARTY_PURPOSES).optional(), entry: z.enum(PARTY_ENTRIES).optional(),
});
export const invitePlayerSchema = z.object({ name: z.string().trim().min(1).max(24) }).strict();
export const answerLetterSchema = z.object({ accept: z.boolean(), role: z.enum(ROLE_IDS).optional() }).strict();
export const leadPartySchema = z.object({ memberId: z.string().uuid() }).strict();
/** Being found by leaders looking for people; null: no longer. */
export const seekPartySchema = z.object({ seeking: z.object({ role: z.enum(ROLE_IDS), purpose: z.enum(PARTY_PURPOSES) }).strict().nullable() }).strict();
export const joinPartySchema = z.object({ role: z.enum(ROLE_IDS) });
export const hireNpcSchema = z.object({ npcId: z.string().min(1).max(32) });
export const npcPlanSchema = z.object({
  delayMs: z.number().int().min(0).max(2000).multipleOf(500),
  /** the companion's own timeline: technique ids, 'basic' or 'wait', cycling (A32: same rules as the character's) */
  steps: z.array(z.string().min(1).max(64)).min(1).max(CHAIN_MAX),
  style: z.string().min(1).max(32).optional(),
  position: z.enum(POSITION_IDS).optional(),
}).strict();
export type NpcPlan = z.infer<typeof npcPlanSchema>;
export const setNpcPlanSchema = hireNpcSchema.extend({ plan: npcPlanSchema });
export const fieldCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('appoint'), npcId: z.string().min(1).max(64).nullable() }),
  z.object({ action: z.literal('reply'), npcId: z.string().min(1).max(64), accept: z.boolean() }),
  z.object({ action: z.literal('reset'), npcId: z.string().min(1).max(64) }),
]);
export type FieldCommandRequest = z.infer<typeof fieldCommandSchema>;
export const NPC_COMMAND_MIN = 3;
export const DIRECT_ORDER_MIN = 2;
export interface FieldSuggestion {
  npcId: string; name: string; leadership: number; order: PartyOrder;
  position: PositionId; tempo: 'disciplined' | 'efficient';
  reply: 'accepted' | 'declined' | null;
}
export const setRoleSchema = z.object({ role: z.enum(ROLE_IDS) });
export const directiveSchema = z.object({ category: z.enum(DIRECTIVE_CATEGORY_IDS), directiveId: z.string().min(1).max(32) });
export const startBattleSchema = z.object({ encounterId: z.string().min(1).max(32), acknowledgeRisk: z.literal(true) });

export interface PartyMemberView {
  npcId?: string;
  npcPlan?: NpcPlan;
  id: string;
  kind: 'player' | 'npc';
  name: string;
  role: RoleId;
  level: number;
  hp: number;
  maxHp: number;
  isLeader: boolean;
  isMe: boolean;
  /** what this companion asked for a raid when it was hired, and what it keeps of the Col from every kill in %; null: a player */
  fee: number | null;
  share: number | null;
  /** the member's field timeline, style and position (null when it cannot be built, e.g. no weapon) */
  timeline: MemberTimelineView | null;
  /** player members: their own safety line (retreat %) and potions */
  retreatAt: number | null;
  potions: number | null;
  /** player members: the floor they stand on (null: a hired companion goes where the leader goes) */
  floor: number | null;
  /** player members: out hunting, and where, if the viewer knows the ground */
  hunting: { areaId: string | null; nameKo: string | null } | null;
  /** player members: how long nobody has seen them (null: they are about) */
  awayHours: number | null;
  ready: boolean;
  notReadyReason: string | null;
}

export interface DirectiveRequirementView {
  labelKo: string;
  met: boolean;
}

export interface DirectiveOptionView {
  id: string;
  nameKo: string;
  effectKo: string;
  locked: boolean;
  requirements: DirectiveRequirementView[];
}

export interface DirectiveCategoryView {
  category: DirectiveCategoryId;
  labelKo: string;
  active: string;
  /** a change waiting to take effect */
  pending: { directiveId: string; applyAt: number } | null;
  options: DirectiveOptionView[];
}

export interface EncounterView {
  id: string;
  nameKo: string;
  areaNameKo: string;
  level: number;
  /** only enemies this account has sighted are named; the rest are counted as unknown */
  enemies: { nameKo: string; count: number }[];
  unknownEnemies: number;
  bonusCol: number;
  /** floor boss: raid only */
  boss: boolean;
}

export const NPC_WAY_IDS = ['front', 'hunter', 'escort', 'homebody'] as const;
export type NpcWayId = (typeof NPC_WAY_IDS)[number];

/** What everybody in its town can tell of a companion (A53). */
interface NpcStrangerView {
  id: string;
  role: RoleId;
  nameKo: string;
  floor: number;
  /** the town it lives in, and how it lives */
  home: { id: string; nameKo: string };
  way: NpcWayId;
  noteKo: string;
  weapon: WeaponType;
  equipment: string;
  strengths: AttributeKey[];
  /** what it asks for a raid, agreed on when it is hired, and what it keeps of the Col from every kill, in % (A84) */
  fee: number;
  share: number;
  hired: boolean;
  /** it would not follow this leader: the character's level is too far below its own */
  unwilling: boolean;
}
/** Someone the account has not gone out with yet: how strong it is can only be guessed. */
interface NpcUnknownView { known: false; levelFrom: number; levelTo: number }
/** Someone one has gone out with: what it can do, and what it has lived through. */
export interface NpcProfileView {
  known: true;
  level: number;
  leadership: number;
  ownPlan: NpcPlan;
  features: FeatureId[];
  acquiredFeatures: FeatureId[];
  /** its own life; while it is hired it stands still, and what it does in a party stays with the party */
  career: { activity: 'town' | 'training' | 'hunting' | 'dead'; areaNameKo: string | null; paused: boolean; days: number; kills: number; scares: number; settled: boolean };
  attributes: Attributes;
  proficiency: number;
  supplies: number;
  intervalMs: number;
  skills: { id: string; nameKo: string; startupMs: number; postMotionDelayMs: number }[];
  plan: NpcPlan;
  hp: number;
  /** what they have told this account of themselves (A73) */
  tale: TaleView | null;
}
export type NpcHireView = NpcStrangerView & (NpcUnknownView | NpcProfileView);
export type KnownNpcView = NpcStrangerView & NpcProfileView;

export interface PartyView {
  fieldSuggestion?: FieldSuggestion;
  myLeadership: number;
  id: string;
  name: string;
  status: 'forming' | 'in_battle' | 'disbanded';
  isLeader: boolean;
  members: PartyMemberView[];
  maxMembers: number;
  directives: DirectiveCategoryView[];
  battleId: string | null;
  totalFee: number;
  /** what a work of the town pays of it (A85); `totalFee` is what is left */
  feePaidFor?: number;
  /** the raid this party belongs to */
  raidId: string | null;
  notice: PartyNotice & { areaNameKo: string | null };
  /** who has asked to join and who was invited: for the leader to answer or take back */
  letters: PartyLetterView[];
  /** a member may take the lead: the leader has been away too long */
  canTakeLead: boolean;
  /** categories this viewer cannot change here, with the reason */
  lockReasons: Partial<Record<DirectiveCategoryId, string>>;
}

/** Somebody asks to join a party, or is asked to (A57). It waits for the other side's answer. */
export interface PartyLetterView {
  id: string;
  kind: 'ask' | 'invite';
  /** the player it is about */
  name: string;
  level: number;
  floor: number;
  role: RoleId | null;
  at: string;
}

export interface OpenPartyView {
  id: string;
  name: string;
  leaderName: string;
  leaderLevel: number;
  floor: number;
  members: number;
  /** how many of them are hired companions: they make room for a person */
  companions: number;
  /** what those in it do, players and companions alike */
  roles: RoleId[];
  maxMembers: number;
  purpose: PartyPurpose;
  entry: PartyEntry;
  minLevel: number;
  wanted: RoleId[];
  /** the ground it is meant for: named only to who knows it. Null: none was named */
  area: { nameKo: string | null } | null;
  /** how this character gets in now: 'join' at once, 'ask' the leader, or not, because … */
  way: 'join' | 'ask' | 'asked' | 'invited' | null;
  /** what speaks against joining at once */
  whyKo: string | null;
}

/** Someone who wants to be found by a party. */
export interface SeekerView { characterId: string; name: string; level: number; floor: number; role: RoleId; purpose: PartyPurpose; invited: boolean }

/** What waits for this character: invitations it got, and what it asked for itself. */
export interface MyLetterView { id: string; kind: 'ask' | 'invite'; at: string; party: { id: string; name: string; leaderName: string; leaderLevel: number; floor: number; members: number; maxMembers: number; purpose: PartyPurpose } }

export interface PartyResponse {
  party: PartyView | null;
  openParties: OpenPartyView[];
  /** open floors one can look for a party on, highest first */
  floors: number[];
  floor: number;
  letters: MyLetterView[];
  seeking: { role: RoleId; purpose: PartyPurpose } | null;
  /** for a leader: people on these floors who look for a party */
  seekers: SeekerView[];
  /** for a leader's notice: the grounds the party knows the way to */
  grounds: { id: string; nameKo: string }[];
  npcs: NpcHireView[];
  encounters: EncounterView[];
  recentBattles: { id: string; encounterNameKo: string; status: string; startedAt: string }[];
  inTown: boolean;
}

export type BattlePhase = 'idle' | 'move' | 'prep' | 'recover' | 'dodge' | 'withdrawing' | 'withdrawn' | 'down';

export interface BattleUnitView {
  id: string;
  side: 'ally' | 'enemy';
  kind: 'player' | 'npc' | 'monster';
  role: RoleId | null;
  nameKo: string;
  partyId: string | null;
  /** allies only; enemy HP is shown as an observable fraction */
  maxHp: number | null;
  isMe: boolean;
  /** R1.5 presentation: the weapon an ally visibly carries (drives the shared articulated renderer) */
  weapon?: WeaponType | null;
  /** R1.5 presentation: what an enemy looks like on sight — appearance only, never stats or abilities */
  sprite?: MonsterSprite | null;
  /** R1.5 presentation: a floor boss is drawn at boss scale (its presence is plain to anyone in the room) */
  boss?: boolean;
  /** Illfang Stage 3 presentation: a unit's body radius on the ground (m; its size is plain to see). The stage draws
   *  its footprint and ground rings at this size so where bodies and blades meet matches the engine's contact */
  body?: number;
}

/** [unitId, x×10, y×10, hp (allies) or hp‰ rounded to 5% (enemies), phase, facing×100] */
export type BattleFrameUnit = [string, number, number, number, BattlePhase, number];
export interface BattleFrame { t: number; u: BattleFrameUnit[] }

export interface BattleAreaView {
  shape: 'circle' | 'cone' | 'line';
  x: number;
  y: number;
  dir: number;
  radius: number;
  angle?: number;
  width?: number;
}

/** Observable event. Ability names only when the viewer's account knows the ability. */
export interface BattleEventView {
  /** Revealed when the boss visibly changes weapons. Older replays carry only the phase name. */
  weaponChange?: 'spear';
  /** Absolute index in the shared encounter log, stable across overlapping 'since' reads. */
  seq?: number;
  /** Authoritative source of a down event, if any; absent in older public replays. */
  by?: string | null;
  skillId?: string;
  t: number;
  k: string;
  u?: string;
  target?: string;
  partner?: string;
  dmg?: number;
  /** the way of fighting whose moment this blow was (A67) */
  way?: MomentId;
  amount?: number;
  overMs?: number;
  res?: string;
  act?: string;
  /** Sword Skill or ability display name */
  nameKo?: string;
  until?: number;
  area?: BattleAreaView;
  category?: DirectiveCategoryId;
  directiveKo?: string;
  applyAt?: number;
  outcome?: string;
  /** first time this account has seen this ability */
  discovery?: boolean;
  /** raid operation (combat-0.9): mission transitions and live orders */
  party?: string;
  mission?: string;
  missionKind?: MissionKind;
  missionState?: MissionState;
  reason?: string;
  /** combat-1.4 defensive clash: the members who met the blow together */
  participants?: string[];
  /** combat-1.7 directional attack: the weapon's path and its three stages (what the warning shows) */
  traj?: BattleTrajectoryView;
  /** combat-1.7: the fractional tick a weapon contact happened, and its place in the swing's contact order */
  at?: number;
  order?: number;
  /** combat-1.7: a Sword Skill hit that landed inside the boss's counter vulnerability */
  vuln?: boolean;
  /** combat-1.7: path progress (0–1) where a decisive clash stopped the swing */
  p?: number;
  /** combat-1.8: a Sword Skill preparation that is held once armed (`until` ends the pre-motion; `commit` gives the impact) */
  held?: boolean;
  /** combat-1.9: a raid boss's bound (from, to, ms in the air; `crash`: fighters it landed among). `target` is the
   * defender whose line stopped it short, when one did */
  bound?: { x: number; y: number; tx: number; ty: number; ms: number; crash?: number; radius?: number; /** a thrown fighter stopped by a wall */ wall?: boolean };
  /** Already resolved landing area, in world metres. */
  impact?: { x:number; y:number; radius:number };
  /** combat-1.9 relief: the party the raid commander sent in */
  byParty?: string;
}

/**
 * combat-1.7 attack trajectory as the engine defines it (packages/game-engine trajectory.ts TrajectoryView): kind, the
 * boss's local frame (origin, facing), the blade's start angle and signed sweep, cone half-width, radii, motion curve and
 * the stage boundaries in ticks (start → unfolded → warned → end).
 */
export interface BattleTrajectoryView {
  kind: 'sweepRL' | 'sweepLR' | 'spin' | 'radial' | 'thrust';
  x: number;
  y: number;
  dir: number;
  a0: number;
  sweep: number;
  half: number;
  r0: number;
  r1: number;
  curve: 'smoothstep' | 'linear' | 'easeOut' | 'easeIn';
  start: number;
  unfolded: number;
  warned: number;
  end: number;
}

export interface BattleUnitReport {
  id: string;
  nameKo: string;
  role: RoleId | null;
  kind: 'player' | 'npc';
  state: 'active' | 'withdrawing' | 'withdrawn' | 'down';
  dmgDealt: number;
  dmgTaken: number;
  healed: number;
  kills: number;
  skillsUsed: number;
  /** Sword Skills broken off during startup */
  skillsCut: number;
  switches: number;
  dodges: number;
  hitByTelegraph: number;
  counterHitsTaken: number;
  guarded: number;
  potionsUsed: number;
  /** role-based evaluation lines */
  notesKo: string[];
  /** R1.6 boss combat records (combat-1.0 and later battles), kept for the contribution system (R6) */
  bossCombat?: BossCombatRecord;
  /** floor boss raids: this member's part (1 = an even share) */
  contribution?: number;
  /** what this player had said on the eve of it (A71) */
  saidKo?: string;
}

export interface BossCombatRecord {
  parryAttempts: number;
  parrySuccesses: number;
  /** damage of the boss's blows kept off the raid by this unit's share of successful parries */
  impactMitigated: number;
  /** counter windows this unit's deflections helped open */
  counterWindowsOpened: number;
  counterAttempts: number;
  /** Sword Skill counters that turned a window into the major stagger */
  staggerCounters: number;
  /** major staggers that followed a deflection this unit took part in */
  staggerAssists: number;
  /** evasions chosen against a boss attack */
  evadeDecisions: number;
}

export interface BattleView {
  version?: 1;
  id: string;
  encounterNameKo: string;
  areaNameKo: string;
  status: 'running' | 'won' | 'lost' | 'withdrawn' | 'timeout';
  startedAt: string;
  serverTime: string;
  tickMs: number;
  maxTicks: number;
  /** last tick included in this response */
  currentTick: number;
  field: { w: number; h: number };
  /** R1.5 presentation: ground art of the area, shared with the hunting stage */
  scene?: FieldScene;
  /** the viewer was not in it: the fight that opened a floor may be looked back at by anybody (A65) */
  onlooker?: true;
  units: BattleUnitView[];
  frames: BattleFrame[];
  events: BattleEventView[];
  isLeader: boolean;
  /** the viewer's party in this battle */
  partyId: string | null;
  /** categories the viewer cannot change, with the reason (raid leader / party leader / battle over) */
  lockReasons: Partial<Record<DirectiveCategoryId, string>>;
  raid: { nameKo: string; isRaidLeader: boolean; parties: { id: string; name: string; isMine: boolean }[] } | null;
  directives: DirectiveCategoryView[];
  /** raid operation (combat-0.9 raids); absent/null for battles without a plan */
  operation?: BattleOperationView | null;
  report: {
    outcome: string;
    causes: string[];
    /** floor boss raids: how many went in, of how many it is made for */
    headcount?: { people: number; full: number };
    units: BattleUnitReport[];
    /** floor boss raids: who ended it */
    lastAttack?: { nameKo: string; kind: 'player' | 'npc'; mine: boolean } | null;
    mine: { xp: number; col: number; items: { nameKo: string; quantity: number }[]; died: boolean } | null;
  } | null;
}

/* ------------------------------------------------------------ M5: quests, raids, presets */

export const advanceQuestSchema = z.object({ branch: z.string().max(32).optional() });
/** Going after a named monster can kill: the risk is accepted here. Giving it up takes nothing. */
export const pursueQuestSchema = z.union([z.object({ seek: z.literal(true), acknowledgeRisk: z.literal(true) }), z.object({ seek: z.literal(false) })]);
/** Opening a sealed chest can kill, too (A68). */
export const decideChestSchema = z.union([z.object({ go: z.literal(true), acknowledgeRisk: z.literal(true) }), z.object({ go: z.literal(false) })]);
export const createRaidSchema = z.object({ name: z.string().trim().min(1).max(24) });
export const climbQuerySchema = z.object({ floor: z.coerce.number().int().min(1).max(100).optional() });
export const travelSchema = z.object({ floor: z.number().int().min(1).max(100) });
export const lastAttackSchema = z.object({ seek: z.boolean() });
/** A line left on the eve of a raid (A71), or none after all */
export const eveWordsSchema = z.object({ line: z.string().min(1).max(32).nullable() });
/** the raid sets out by itself at that hour, so booking is where the risk is accepted */
export const bookRaidSchema = z.object({ startsAt: z.iso.datetime(), acknowledgeRisk: z.literal(true) });
/** A town asked along to the boss's door, or let stay (A64) */
export const raidTownSchema = z.object({ town: z.string().max(40), along: z.boolean() });
export const raidDirectiveSchema = z.object({ category: z.enum(DIRECTIVE_CATEGORY_IDS), directiveId: z.string().max(32) });
export const createPresetSchema = z.object({ name: z.string().trim().min(1).max(20) });
export const applyPresetSchema = z.object({ presetId: z.string().uuid(), encounterId: z.string().max(32).optional() });

export interface QuestRequirementView {
  labelKo: string;
  met: boolean;
  progressKo: string | null;
  /** what fills it, also while the player is away: ordinary hunts, time spent on a ground (with a creature there to spare), or time */
  fills?: 'hunt' | 'look' | 'spare' | 'time' | 'strike';
  strike?: StrikeView;
  /** how far that has come, 0 to 1 */
  share?: number;
}
export interface QuestBranchView {
  id: string;
  nameKo: string;
  textKo: string;
  requirement: QuestRequirementView | null;
  rewardKo: string | null;
  /** where it is known to end, for whoever has the information */
  endsKo?: string;
}
export interface QuestStepView {
  id: string;
  nameKo: string;
  textKo: string;
  state: 'done' | 'current' | 'upcoming';
  /** for a done branching step: the branch taken */
  chosenKo: string | null;
  requirement: QuestRequirementView | null;
  rewardKo: string | null;
  branches: QuestBranchView[] | null;
  /** opened since the player last read this story */
  isNew?: boolean;
  /** what the button says, for a step that waits for the player */
  actionKo?: string;
  /** it is gone through as a scene on a page of its own (A72) */
  scene?: 'meeting';
}
export interface QuestEndingView { nameKo: string; textKo: string; rewardKo: string }
export interface QuestView {
  id: string;
  floor: number;
  nameKo: string;
  summaryKo: string;
  status: 'available' | 'active' | 'done';
  unlocksBossRaid: boolean;
  /** Upcoming steps of the floor's main quest are listed by name; those of a story only as far as one has been told. */
  steps: QuestStepView[];
  /** absent for the floor's main quest, which everybody knows and which has no giver */
  story?: QuestStoryView;
}
/** The meeting before the first boss (A72), as one player comes to it; null while the floor's main quest has not got there. */
export interface MeetingResponse { meeting: MeetingView | null }
export interface MeetingView {
  questId: string;
  over: boolean;
  /** the boss has fallen already */
  opened: boolean;
  /** why it cannot be finished from here */
  awayKo: string | null;
  /** played one after the other; none once it is over */
  acts: { id: string; titleKo: string; sceneKo: string; lines: { who: string; textKo: string }[]; afterKo?: string }[];
  speakers: { chair: string; bold: string; wary: string };
  /** what this account knows of how the boss fights, and nothing about how much more there is */
  board: { key: string; labelKo: string; valueKo: string; state: FragmentState }[];
  /** what one may say; one can also only listen */
  answers: { id: string; textKo: string }[];
  /** who sits on the steps: one's own party (by its name, if there is one, and without oneself) and the people of the towns */
  benches: { nameKo: string | null; mine?: true; people: string[] }[];
  result: { saidKo: string | null; titleKo: string | null; textKo: string; closeKo: string } | null;
  /** raids that are gathering now */
  gathering: number;
}
/** What a story has beyond its steps (A46). */
export interface QuestStoryView {
  /** how one came to hear of it */
  leadKo: string;
  arcKo: string | null;
  /** the level it is meant for, and how many it takes at that level (null: one will do) */
  level: number | null;
  party: number | null;
  giver: { nameKo: string; townKo: string } | null;
  /** why it cannot be taken up, or taken further, from here */
  awayKo: string | null;
  /** the companion whose word this is; without them it is out of sight again */
  toldBy: string | null;
  /** heard of since the player last looked, or this many scenes unread */
  isNew: boolean;
  unread: number;
  /** a choice to make, something to hand over or tell, or a named monster nobody is after yet */
  ready: boolean;
  /** hours it allows, and when they run out */
  limitHours: number | null;
  deadline: string | null;
  /** the open step is a named monster: whether one is out after it, and what is known of it */
  quarry: { seeking: boolean; areaKo: string; monsterKo: string } | null;
  ending: QuestEndingView | null;
  /** the town that will go along to the boss's door for this (A64), while there is a boss there */
  standsKo: string | null;
  /** ways it can end that are known without having been lived in this telling */
  otherEndings: { nameKo: string; rewardKo: string }[];
  /** pieces of information about it in the player's own record, and how many of them are on the notice board */
  record: number;
  posted: number;
}
/** What players have put up about one story, for anybody to copy. */
export interface QuestNoticeView {
  questId: string;
  nameKo: string;
  giver: { nameKo: string; townKo: string } | null;
  steps: number;
  endings: number;
  authors: string[];
  /** pieces the player does not have */
  fresh: number;
}
export interface QuestsResponse {
  quests: QuestView[];
  floorCleared: boolean;
  /** the town the character stands in; null out in the field */
  townKo: string | null;
  /** whether there are stories to come upon on this floor at all */
  toldHere: boolean;
  notices: QuestNoticeView[];
  /** the errands one has been told of or has taken on, and whether anybody asks for one on this floor at all */
  errands: ErrandView[];
  askedHere: boolean;
}
export interface QuestAdvanceResult { quests: QuestsResponse; rewardKo: string | null; completed: boolean }

/** One story under way, wherever it is only mentioned: the dashboard, a hunting ground, a town. */
export interface QuestMarkView { questId: string; nameKo: string; stepKo: string; progressKo: string | null; share: number | null }
export interface QuestGlanceView {
  /** Those that stand still until the player does something come first; `waitsIn`: the town that has to be done in, elsewhere. */
  going: (QuestMarkView & { ready: boolean; waitsIn: string | null; unread: number })[];
  /** stories heard of and not taken up, and how many of them are new */
  leads: number;
  newLeads: number;
  /** the errands taken on, those that can be handed over here and now first, then the full ones, and how many one has newly been told of */
  errands: ErrandMarkView[];
  newErrands: number;
}

/** What a lot of an errand takes, and how much of it lies in the pack (A49). */
export interface ErrandItemView { itemId: string; nameKo: string; have: number; need: number }
/** One errand, wherever it is only mentioned: the dashboard, a hunting ground, a town, the pack. */
export interface ErrandMarkView {
  id: string;
  nameKo: string;
  giver: { nameKo: string; townKo: string };
  items: ErrandItemView[];
  /** full lots in the pack: all of them are handed over at once */
  lots: number;
  /** there is one, and the errand is taken on and asked for in this very town */
  ready: boolean;
}
export interface ErrandView extends ErrandMarkView {
  taken: boolean;
  /** what they said when one last brought something, and what they say now */
  thanksKo: string | null;
  asksKo: string;
  /** what a lot is repaid with, and all the full ones together if there are several */
  payKo: string;
  payAllKo: string | null;
  /** the grounds on which the player knows it to be found */
  foundKo: string[];
  /** where one has to go to take it on or hand it over; null: one is there */
  awayKo: string | null;
  /** the companion whose word this is; the player has not been asked */
  toldBy: string | null;
  isNew: boolean;
}

/** The people of a town who would go along to the boss's door, or do (A64) */
export interface RaidCompanyView {
  town: string;
  nameKo: string;
  coming: boolean;
  /** somebody out of the story that was seen through there */
  word: { who: string; textKo: string };
  /** `trade`: of whoever is no adventurer for hire */
  people: { nameKo: string; trade: string | null }[];
}
export interface RaidPartyView {
  /** the people of a town (A64): nobody's party, and led by the raid leader's orders */
  company?: true;
  id: string;
  name: string;
  leaderName: string;
  members: number;
  /** why this party would be left behind if the raid set out now, or null */
  notReadyKo: string | null;
  isMine: boolean;
  isRaidLeaderParty: boolean;
}
/** How many would go in now, of how many the fight is made for (A61). `lostAlike`: raids no larger than this that have gone in against this boss; all of them lost. */
export interface RaidStrength { people: number; full: number; thin: boolean; lostAlike: number }
/** The night before a raid sets out (A71): who sits by which fire, and what has been said there */
export interface RaidEveView {
  /** a fire to each party, in the order they will line up; the viewer comes first at their own. `word`: who speaks for a town that comes along */
  fires: {
    id: string; name: string; isMine: boolean; company?: true;
    people: { nameKo: string; isMe: boolean; saidKo: string | null }[];
    word?: { who: string; textKo: string };
  }[];
  /** what the viewer could say: only what is true of them */
  lines: { id: string; textKo: string }[];
  /** the line they have left */
  mine: string | null;
  /** players who did not come back from this raid's last fight, with what they had said before it */
  missing: { name: string; saidKo: string | null }[];
}
/**
 * An attack of the boss this account knows, and what it takes from this character when it is neither guarded nor avoided. `share`:
 * % of full HP, null as long as the attack has only been seen; `over`: more than is left at one's own line for turning back.
 */
export interface KnownBlowView { nameKo: string; share: number | null; band: 'light' | 'hurts' | 'half'; over: boolean }
export interface RaidView {
  id: string;
  name: string;
  floor: number;
  status: 'forming' | 'in_battle' | 'disbanded';
  isRaidLeader: boolean;
  /** the viewer leads a party in this raid */
  isPartyLeader: boolean;
  parties: RaidPartyView[];
  maxParties: number;
  /** the towns that stand by somebody in this raid, those that come along first */
  companies: RaidCompanyView[];
  /** towns the viewer knows that stand by nobody here yet */
  aloof: string[];
  strength: RaidStrength;
  encounter: EncounterView;
  /** the heaviest first */
  blows: { retreatAt: number; known: KnownBlowView[] };
  /** raid-wide categories, editable by the raid leader only */
  directives: DirectiveCategoryView[];
  battleId: string | null;
  /** the hour this raid has booked: it sets out by itself then (null: none booked, or already out) */
  startsAt: string | null;
  /** party missions for the boss fight (null when the encounter has no operation map or the feature is off) */
  operation: RaidOperationView | null;
  /** the viewer's own choice for their own character: go for the Last Attack (A38) */
  seeksLast: boolean;
  /** null until the hour it sets out is near */
  eve: RaidEveView | null;
}
export interface OpenRaidView { id: string; name: string; leaderName: string; parties: number; maxParties: number; startsAt: string | null }
/** One slot of a boss that is spoken for */
export interface RaidBookingView { raidId: string; raidName: string; leaderName: string; startsAt: string; parties: number; maxParties: number; fighting: boolean }
/** The boss room's timetable: one raid a slot, so no two raids ever fight the same boss at the same time (A41) */
export interface RaidTimetable {
  slotMinutes: number;
  /** the shortest notice; hunting members walk home in it */
  noticeMinutes: number;
  /** the first and the last slot that can be booked now */
  from: string; to: string;
  booked: RaidBookingView[];
}
export interface RaidResponse {
  /** the floor all of this is about: the raid's own, else the one the viewer stands on */
  floor: number;
  /** false while this floor's boss raid is not in the game yet */
  hasBoss: boolean;
  raid: RaidView | null;
  openRaids: OpenRaidView[];
  /** why the viewer cannot form a raid, or null */
  createBlockedKo: string | null;
  /** why the viewer cannot join a raid, or null */
  joinBlockedKo: string | null;
  floorCleared: boolean;
  /** null once the boss has fallen: it is never fought again */
  timetable: RaidTimetable | null;
}

export type RaidPathStepId = 'hunt' | 'gear' | 'explore' | 'growth' | 'quest' | 'party' | 'raid';
export interface RaidPathStepView { id: RaidPathStepId; /** needed to form a raid (the rest makes it safer) */ required: boolean; done: boolean; factKo: string; /** the quest goes on as a scene on a page of its own (A72) */ scene?: 'meeting' }
/** How the character's hunting, exploration and growth lead to this floor's boss raid */
export interface RaidPathResponse {
  floor: number;
  /** highest floor open for hunting */
  openFloor: number;
  cleared: boolean;
  next: RaidPathStepId | null;
  steps: RaidPathStepView[];
}

/** Growth limits of one floor: they are why climbing is the way to keep growing */
export interface FloorLimitsView {
  floor: number;
  /** hunting gives no XP from this level on */
  levelCap: number;
  /** the level this floor is meant for: from here XP starts to thin out (half at +5, a tenth at +10) */
  reference: number;
  /** what hunting can add to one attribute */
  attributes: number;
  /** combat understanding (0–20) reachable */
  understanding: number;
  /** what this floor's shop has for the character's weapon type, and the level it takes to wear it (null: nothing yet) */
  gear: { atk: number; def: number; level: number } | null;
}
export interface ClimbAttemptView {
  raidName: string; leaderName: string; status: 'running' | 'won' | 'lost' | 'withdrawn' | 'timeout'; startedAt: string; durationMs: number | null;
  /** % of the boss's health left (null: still fighting, or fought before this was recorded) */
  bossHpLeft: number | null;
  /** players who died there */
  fallen: number;
}
/** A name on the monument: struck through once its bearer has died */
export interface MonumentNameView { name: string; party: string; raidLeader: boolean; /** a hired adventurer */ npc: boolean; fallen: boolean; isMe: boolean }
export interface MonumentView {
  floor: number; clearedAt: string;
  record: {
    /** the fight itself, for anybody to look back at (A65) */
    battleId: string | null;
    raidName: string; attempts: number; openedAt: string | null; durationMs: number;
    /** how many parties fought: of several only the leaders are named, a lone party is named whole */
    parties: number;
    names: MonumentNameView[];
    lastAttack: { name: string; kind: 'player' | 'npc'; fallen: boolean; isMe: boolean } | null;
  } | null;
}
/** A floor as a place to go: the gates in the towns link every open one (C08, A43) */
export interface FloorPlaceView {
  floor: number;
  cleared: boolean;
  /** whether its boss raid is in the game */
  hasBoss: boolean;
  /** the level from which hunting there gives no XP */
  levelCap: number;
  /** the level it takes to wear what its shop sells (null: nothing of its own yet) */
  gearLevel: number | null;
  /** living players standing there right now */
  players: number;
}
/** Open floors only, highest first */
export interface FloorsResponse { here: number; floors: FloorPlaceView[] }
/** One floor of the climb: what growing here comes to, the raids that tried its boss, and who broke through the floors behind (A39, A40) */
export interface ClimbResponse {
  /** open floors, highest first */
  floors: { floor: number; cleared: boolean }[];
  frontier: { floor: number; openedAt: string | null; cleared: boolean; hasBoss: boolean };
  growth: { level: number; /** % of hunting XP this character still gets on this floor */ xpRate: number; here: FloorLimitsView; next: FloorLimitsView | null };
  attempts: ClimbAttemptView[];
  /** slots spoken for from now on, soonest first */
  booked: RaidBookingView[];
  monument: MonumentView[];
}

export interface PresetView { id: string; name: string; tactics: Record<DirectiveCategoryId, string> }
export interface PresetsResponse { presets: PresetView[]; max: number }
export interface PresetApplyResult { applied: DirectiveCategoryId[]; skipped: { category: DirectiveCategoryId; reasonKo: string }[] }
