import { z } from 'zod';
import { ACTIVITY_TYPES, WEAPON_TYPES } from './enums.ts';
import type { Attributes, AttributeKey } from './attributes.ts';
import type { ActivityType, CharacterStatus, FloorState, GrowthArchetype, RiskLevel, WeaponType } from './enums.ts';

/* ---------- requests (client intents; server computes all outcomes) ---------- */

/** Hangul, Latin letters, digits; 2–16 chars. No spaces to keep names unambiguous. */
export const CHARACTER_NAME_RE = /^[\p{Script=Hangul}A-Za-z0-9]{2,16}$/u;

export const createCharacterSchema = z.object({
  name: z.string().trim().regex(CHARACTER_NAME_RE),
  startingWeapon: z.enum(WEAPON_TYPES),
});
export type CreateCharacterRequest = z.infer<typeof createCharacterSchema>;

export const chooseGrowthSchema = z.object({
  choiceId: z.string().uuid(),
  optionIndex: z.number().int().min(0).max(2),
});
export type ChooseGrowthRequest = z.infer<typeof chooseGrowthSchema>;

export const startActivitySchema = z.object({
  type: z.enum(ACTIVITY_TYPES),
  /** skill to practise (must be slotted) */
  skillId: z.string().min(1).max(64),
});
export type StartActivityRequest = z.infer<typeof startActivitySchema>;

export const slotSkillSchema = z.object({
  skillId: z.string().min(1).max(64),
  slot: z.number().int().min(0).max(31).nullable(),
});
export type SlotSkillRequest = z.infer<typeof slotSkillSchema>;

/* ---------- responses ---------- */

export interface MeResponse {
  account: { id: string; displayName: string; role: 'player' | 'admin' } | null;
  devLoginAvailable: boolean;
  googleLoginAvailable: boolean;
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
  options: GrowthPackage[];
}

export interface SkillView {
  skillId: string;
  proficiency: number;
  slot: number | null;
  unlockedSwordSkills: string[];
  nextSwordSkill: { id: string; at: number } | null;
}

export interface ActivityView {
  type: ActivityType;
  skillId: string;
  startedAt: string;
  checkpointAt: string;
  risk: RiskLevel;
  location: string;
  /** totals since start */
  totals: { xp: number; proficiency: number; bouts: number };
  /** why XP is not being gained, if applicable */
  xpCapped: boolean;
}

export interface CharacterEventView {
  id: number;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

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
  startingWeapon: WeaponType;
  attributes: Attributes;
  skillSlots: number;
  skills: SkillView[];
  pendingChoices: PendingChoiceView[];
  activity: ActivityView | null;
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
}

export interface DashboardResponse {
  character: CharacterView | null;
  world: { frontier: number; floors: WorldFloorView[] };
  knowledge: KnowledgeSummaryView;
}

export interface ApiError {
  error: string;
  message: string;
}
