import { attackCycle, FIELD_STROKE, recoil, strikePose, strokeAround, withTechnique, type Pose, type Strike } from './combatMotion.ts';
import { SWORD_SKILL_CATALOG } from '../../choreography/catalog.ts';

/**
 * The practice loop of the training ground. It is a picture of what the character is doing, not a record: it names no
 * hit, no number and no outcome, and nothing of it reaches the server.
 */
export const DRILL = { readyMs: 380, chargeMs: 480, restMs: 420 } as const;

export interface Drill { stroke: Strike; chargeFrom: number | null; contacts: number[]; ms: number }

/** One practised stroke from guard to guard; a Sword Skill is gathered first, as in a fight. */
export function drillOf(technique: string | undefined): Drill {
  const skill = Boolean(technique);
  const floor = DRILL.readyMs + (skill ? DRILL.chargeMs : 0);
  const at = floor + (skill ? FIELD_STROKE.skill : FIELD_STROKE.basic).lead;
  const stroke = withTechnique(strokeAround(at, floor, skill, 0, false, FIELD_STROKE), technique);
  const hits = (stroke.skillId && SWORD_SKILL_CATALOG[stroke.skillId]?.supportedHits) || 1;
  const span = hits > 1 ? Math.min(540, (hits - 1) * 155, Math.max(0, stroke.hold - stroke.at - 50)) : 0;
  return {
    stroke, chargeFrom: skill ? DRILL.readyMs : null,
    contacts: Array.from({ length: hits }, (_, i) => stroke.at + (hits > 1 ? span * i / (hits - 1) : 0)),
    ms: stroke.end + DRILL.restMs,
  };
}

export interface DrillFrame { t: number; charge: number | null; pose: Pose; cycle: ReturnType<typeof attackCycle> | undefined; struck: number }

/** Where the loop is `now` ms after it began. `struck` = how far what is struck sways, 0…1. */
export function drillAt(d: Drill, now: number): DrillFrame {
  const t = ((now % d.ms) + d.ms) % d.ms, s = d.stroke;
  const live = t >= s.start && t < s.end;
  return {
    t,
    charge: d.chargeFrom !== null && t >= d.chargeFrom && t < s.dash ? (t - d.chargeFrom) / (s.dash - d.chargeFrom) : null,
    pose: strikePose(live ? s : undefined, t),
    cycle: live ? attackCycle(s, t) : undefined,
    struck: Math.max(0, ...d.contacts.map((c) => (t >= c ? recoil(t - c, 320) : 0))),
  };
}
