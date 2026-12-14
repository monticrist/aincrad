import {
  CHAIN_BASIC, CHAIN_WAIT, ko, type DefenseStyle, type HuntingPolicy, type MemberTimelineView, type NpcHireView, type NpcPlan, type RoleId,
  type SwordMasteryView, type TimelineStepView, type WeaponType,
} from '@aincrad/shared';
import {
  BALANCE, POSITIONS, getSwordSkill, positionFor, styleFor, type PositionDef, type StyleDef, type SwordSkillEffect,
} from '@aincrad/game-data/public';
import { stepMs, type PlanHunter } from '@aincrad/game-engine/public';

/** Presentation of weapon styles, positions and technique side effects (A32), from public game data only. */
const K = ko.kit;
const L = K.line;
const pct = (x: number) => Math.round(Math.abs(x) * 100);
export const secs = (ms: number) => String(Number((ms / 1000).toFixed(2)));

export function effectLine(e: SwordSkillEffect): string {
  switch (e.kind) {
    case 'stagger': return K.fxLine.stagger(secs(e.ms));
    case 'armorBreak': return K.fxLine.armorBreak(pct(e.pct), secs(e.ms));
    case 'bleed': return K.fxLine.bleed(pct(e.pct), secs(e.ms));
    case 'pierce': return K.fxLine.pierce(pct(e.pct));
    case 'evade': return K.fxLine.evade(pct(e.pct), secs(e.ms));
    case 'taunt': return K.fxLine.taunt(e.hate);
    case 'vanish': return K.fxLine.vanish(pct(e.pct));
    case 'crush': return K.fxLine.crush;
    case 'quickSwitch': return K.fxLine.quickSwitch(secs(e.ms));
    case 'opener': return K.fxLine.opener(pct(e.pct));
    case 'guardStance': return K.fxLine.guardStance(pct(e.pct));
  }
}

/** a technique's effect, by id (null for basic attacks and holds) */
export function effectOf(id: string): SwordSkillEffect | null {
  return getSwordSkill(id)?.effect ?? null;
}

export function styleLines(s: StyleDef): string[] {
  const out: string[] = [];
  const b = s.base;
  if (b.dmg) out.push(L.dmg(Math.round(b.dmg * 100)));
  if (b.interval) out.push(L.interval(Math.round(b.interval * 100)));
  if (b.evade) out.push(L.evade(pct(b.evade)));
  if (b.guard) out.push(L.guard(pct(b.guard)));
  if (b.parry) out.push(L.parry(pct(b.parry)));
  if (b.hit) out.push(L.hit(pct(b.hit)));
  if (b.hate) out.push(L.hate(String(b.hate)));
  if (s.alone?.evade) out.push(L.aloneEvade(pct(s.alone.evade)));
  if (s.alone?.interval) out.push(L.aloneInterval(pct(s.alone.interval)));
  if (s.notTargeted?.dmg) out.push(L.notTargetedDmg(pct(s.notTargeted.dmg)));
  if (s.opener) out.push(L.opener(pct(s.opener)));
  if (s.switchIn?.dmg) out.push(L.switchInDmg(pct(s.switchIn.dmg)));
  if (s.switchIn?.startup) out.push(L.switchInStartup(pct(s.switchIn.startup)));
  if (s.switchIn?.guard) out.push(L.switchInGuard);
  if (s.switchIn?.crush) out.push(L.switchInCrush);
  if (s.switchOut?.post) out.push(L.switchOutPost(pct(s.switchOut.post)));
  if (s.switchOut?.stagger) out.push(L.switchOutStagger(secs(s.switchOut.stagger)));
  if (s.switchOut?.counter) out.push(L.switchOutCounter(pct(s.switchOut.counter)));
  if (s.boost?.bleed) out.push(L.boostBleed(pct(s.boost.bleed)));
  if (s.boost?.stagger) out.push(L.boostStagger(pct(s.boost.stagger)));
  if (s.boost?.armorBreak) out.push(L.boostArmor(pct(s.boost.armorBreak)));
  if (s.riposte) out.push(L.riposte(pct(s.riposte)));
  if (s.cover) out.push(L.cover(pct(s.cover)));
  return out;
}

/** turn in the Switch rotation, 1-based, among all positions */
export function positionTurn(p: PositionDef): number {
  return [...POSITIONS].sort((a, b) => a.order - b.order).indexOf(p) + 1;
}

export function positionLines(p: PositionDef): string[] {
  const out: string[] = [K.opening(secs(p.openMs), positionTurn(p))];
  if (p.firstSkill) out.push(L.firstSkill(pct(p.firstSkill)));
  if (p.startHate) out.push(L.startHate(p.startHate));
  if (p.guardTargeted) out.push(L.guardTargeted(pct(p.guardTargeted)));
  if (p.keepHate) out.push(L.keepHate(pct(p.keepHate)));
  if (p.switchInDmg) out.push(L.switchInDmg(pct(p.switchInDmg)));
  if (p.windowMs) out.push(L.windowMs(secs(p.windowMs)));
  if (p.notTargeted?.hit) out.push(L.notTargetedHit(pct(p.notTargeted.hit)));
  if (p.notTargeted?.dmg) out.push(L.notTargetedDmg(pct(p.notTargeted.dmg)));
  if (p.hate) out.push(L.hate(String(p.hate)));
  if (p.aidCooldown) out.push(L.aidCooldown(pct(p.aidCooldown)));
  if (p.coverBelow) out.push(L.coverBelow(pct(p.coverBelow)));
  return out;
}

/** A member's timeline as the planner runs it (rules from the shared timetable module). */
export function planHunter(tl: MemberTimelineView): PlanHunter {
  const pos = positionFor(tl.position);
  const style = styleFor(tl.weapon, tl.style);
  return {
    openMs: tl.openMs, order: pos.order, windowMs: pos.windowMs ?? 0, switch: tl.switch, intervalMs: tl.basicMs,
    switchInStartup: style.switchIn?.startup, switchOutPost: style.switchOut?.post,
    steps: tl.steps.map((s) => {
      const fx = s.kind === 'skill' ? effectOf(s.id) : null;
      return { kind: s.kind, startupMs: s.startupMs, postMs: s.postMs, ...(fx?.kind === 'quickSwitch' ? { quickMs: fx.ms } : {}) };
    }),
  };
}

const step = (id: string, nameKo: string, startupMs: number, postMs: number, basicMs: number): TimelineStepView => {
  if (id === CHAIN_WAIT) return { id, kind: 'wait', nameKo: ko.doctrine.timeline.wait, ms: BALANCE.hunting.wait.ms, startupMs: 0, postMs: 0 };
  if (!nameKo) return { id: CHAIN_BASIC, kind: 'basic', nameKo: ko.doctrine.timeline.basic, ms: Math.round(basicMs), startupMs: 0, postMs: 0 };
  return { id, kind: 'skill', nameKo, ms: Math.round(stepMs('skill', startupMs, postMs, basicMs)), startupMs, postMs };
};

/** A hired (or candidate) adventurer's timeline under a plan, as the field simulation will run it. */
export function npcTimeline(n: NpcHireView, plan: NpcPlan = n.plan): MemberTimelineView {
  const style = styleFor(n.weapon, plan.style, n.role);
  const pos = positionFor(plan.position, n.role, true);
  const basicMs = n.intervalMs * (1 + (style.base.interval ?? 0));
  return {
    weapon: n.weapon, style: style.id, position: pos.id, openMs: pos.openMs + plan.delayMs, switch: 'mutual', basicMs: Math.round(basicMs),
    steps: plan.steps.map((id) => {
      const s = n.skills.find((x) => x.id === id);
      return step(id, s?.nameKo ?? '', s?.startupMs ?? 0, s?.postMotionDelayMs ?? 0, basicMs);
    }),
  };
}

/**
 * The character's own timeline under a doctrine draft: the timetable in timeline mode, otherwise the techniques the
 * rotation would reach for, each followed by a basic attack (as a companion's stand-in would run it).
 */
export function myTimeline({ policy, weapon, weaponIntervalMs, agility, moves, role }: {
  policy: HuntingPolicy; weapon: WeaponType; weaponIntervalMs: number; agility: number; moves: SwordMasteryView[]; role: RoleId | null;
}): MemberTimelineView {
  const style = styleFor(weapon, policy.style, role);
  const pos = positionFor(policy.position, role ?? undefined);
  const stance = BALANCE.hunting.defenseStyle[(policy.defenseStyle ?? 'balanced') as DefenseStyle];
  const basicMs = weaponIntervalMs * Math.max(0.5, Math.min(1.4, 1 - 0.02 * (agility - BALANCE.creation.baseAttribute))) * stance.interval
    * (1 + (style.base.interval ?? 0));
  const usable = moves.filter((m) => (policy.swordSkillWeights?.[m.id] ?? 'sometimes') !== 'never');
  const chain = policy.chain?.length ? policy.chain
    : policy.swordSkills === 'none' || usable.length === 0 ? [CHAIN_BASIC] : usable.slice(0, 3).flatMap((m) => [m.id, CHAIN_BASIC]);
  return {
    weapon, style: style.id, position: pos.id, openMs: pos.openMs, switch: policy.switch ?? 'mutual', basicMs: Math.round(basicMs),
    steps: chain.map((id) => {
      const m = moves.find((x) => x.id === id);
      return step(id, m?.nameKo ?? '', m?.startupMs ?? 0, m?.postMotionDelayMs ?? 0, basicMs);
    }),
  };
}
