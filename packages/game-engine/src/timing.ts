import { BALANCE } from '@aincrad/game-data/public';
import { TABLE_SLOTS, type SwitchMode, type Attributes, type SpeciesTables, type SpeciesTimetable } from '@aincrad/shared';

/**
 * Timetable arithmetic shared by the field simulation and the planners (A32). Pure and public: it needs no monster
 * data, so the client can draw exactly the rhythm the server will run.
 */
const H = BALANCE.hunting;

/** Evaluate once, on contact. A more specific trigger wins over the ordinary opener. */
export function selectSpeciesTable(tables: SpeciesTables, context: {
  ambushed: boolean; hpFraction: number; pack: number; party: boolean;
}) {
  const priority: SpeciesTimetable['when'][] = [];
  if (context.ambushed) priority.push('ambush');
  if (context.hpFraction <= 0.5) priority.push('lowHp');
  if (context.pack >= 3) priority.push('surrounded');
  priority.push(context.pack > 1 ? 'group' : 'single', context.party ? 'party' : 'solo', 'default');
  for (const trigger of priority) {
    const slot = TABLE_SLOTS.find(id => tables[id] && (tables[id]!.when ?? 'default') === trigger);
    if (slot) return { slot, plan: tables[slot]! };
  }
  return undefined;
}

/** Probability of starting a scheduled action on its first available field tick.
 * Timing a practiced movement and identifying a monster's tell are separate skills. */
export function timetablePrecision(a:Attributes, mastery?:number) {
  const timing=.4*a.combination+.25*a.reaction+.2*a.composure+.15*a.judgment;
  const practice=mastery===undefined ? 0 : (mastery-8)*.012;
  return Math.min(.98,Math.max(.38,.70+(timing-8)*.023+practice));
}
export function executionDelay(a:Attributes,mastery:number|undefined,roll:number){
  const onTime=timetablePrecision(a,mastery);
  return roll<onTime ? 0 : roll<onTime+(1-onTime)*.8 ? H.tickMs : 2*H.tickMs;
}

/** basic swing interval for a weapon's base interval and the hunter's agility (before stance and style) */
export function swingMs(weaponIntervalMs: number, agility: number): number {
  return weaponIntervalMs * Math.max(0.5, Math.min(1.4, 1 - 0.02 * (agility - BALANCE.creation.baseAttribute)));
}

/**
 * Time from the start of a step to the hunter's next step: a basic swing takes one interval, a hold its fixed time, a
 * technique its startup and post-motion plus a short recovery (never less than one swing).
 */
export function stepMs(kind: 'skill' | 'basic' | 'wait', startupMs: number, postMs: number, intervalMs: number): number {
  if (kind === 'wait') return H.wait.ms;
  if (kind === 'basic') return intervalMs;
  return Math.max(intervalMs, startupMs + postMs + intervalMs * H.swordSkillRecovery);
}

/** First unambushed attack in a field encounter. The client supplies only learned timings. */
export function openingWindow(interval: number, windup: number, openMs: number, startup: number) {
  const tick = (ms: number) => Math.ceil(ms / H.tickMs) * H.tickMs;
  const start = tick(interval * H.field.openingRatio);
  const end = start + tick(windup);
  const land = Math.max(H.tickMs, tick(openMs)) + tick(startup);
  const waits = Math.max(0, Math.floor((start - land) / H.wait.ms) + 1);
  // At the instant the enemy starts preparing, our action has already resolved.
  return { start, end, land, waits: land + waits * H.wait.ms < end ? waits : null };
}

export interface PlanStep {
  kind: 'skill' | 'basic' | 'wait';
  startupMs: number;
  postMs: number;
  /** quick-Switch effect: post-motion cut when this technique hands over */
  quickMs?: number;
}

export interface PlanHunter {
  openMs: number;
  /** Switch rotation turn (position order) */
  order: number;
  /** extra Switch window of the position */
  windowMs: number;
  switch: SwitchMode;
  intervalMs: number;
  steps: PlanStep[];
  /** style: startup change on a technique stepped in with (−0.3 = 30 % quicker) */
  switchInStartup?: number;
  /** style: post-motion change on hand-over (−0.25 = 25 % shorter) */
  switchOutPost?: number;
}

export interface PlannedAction {
  hunter: number;
  step: number;
  kind: PlanStep['kind'];
  start: number;
  /** a technique lands (start + startup) */
  land: number;
  /** end of post-motion (techniques) or of the swing / hold */
  stiffEnd: number;
  /** stepped in with on a Switch */
  switchedIn: boolean;
  /** post-motion shortened by a Switch at this time */
  handedOver: boolean;
}

/** Schedule one pair without advancing either cooldown or changing either chain.
 * Both starts are rounded to combat ticks. The second skill should already be
 * winding up at impact, and land before the first stagger expires. */
export type RelaySlot = { due: number; startup: number; mode: SwitchMode; window: number };
export function planRelay(now: number, rotation: number[], slot: (index: number) => RelaySlot | null) {
  const tick = H.tickMs;
  const round = (ms: number) => Math.ceil(ms / tick) * tick;
  const ready = rotation.map(i => slot(i));
  for (let j = 0; j < ready.length; j++) {
    const lead = ready[j];
    if (!lead || lead.due > now || lead.mode === 'off') continue;
    for (let k = 1; k < ready.length; k++) {
      const idx = (j + k) % ready.length;
      const follow = ready[idx];
      if (!follow || follow.mode !== 'mutual') continue;
      const gap = Math.min(H.switch.relayGapMs, Math.max(tick, round(follow.startup) - tick));
      const offset = round(lead.startup) + gap - round(follow.startup);
      const first = Math.max(now, round(follow.due) - offset, now - offset);
      const second = first + offset;
      if (first - now > H.switch.windowMs + lead.window ||
          second - Math.max(now, round(follow.due)) > H.switch.windowMs + follow.window) continue;
      return { from: rotation[j]!, to: rotation[idx]!, first, second, until: second + round(follow.startup) };
    }
  }
  return null;
}

export interface PlannedSwitch { at: number; from: number; to: number; prepared: boolean }

export interface Timetable {
  actions: PlannedAction[];
  switches: PlannedSwitch[];
  /** post-motion time with no Switch to cover it (the monster's blow there is a counter-hit) */
  exposedMs: number;
  /** time when every hunter was locked in a technique at once */
  allLockedMs: number;
}

/**
 * Runs the hunters' timelines against each other with no monster, by the field simulation's rules: each acts when its
 * step is due (on the 250 ms tick), and a technique landing calls a Switch to the next hunter in the rotation whose own
 * next step is a technique due within the window.
 */
export function planTimetable(hunters: PlanHunter[], spanMs: number, tempo: 'efficient' | 'disciplined' = 'efficient'): Timetable {
  const tick = H.tickMs;
  const n = hunters.length;
  const st = hunters.map((h) => ({
    next: h.openMs, stiff: 0, idx: 0, pending: null as null | { land: number; quick: number; action: PlannedAction }, switchIn: false,
  }));
  const actions: PlannedAction[] = [];
  const switches: PlannedSwitch[] = [];
  const rotation = hunters.map((_, i) => i).sort((x, y) => hunters[x]!.order - hunters[y]!.order || x - y);
  const stepOf = (i: number) => hunters[i]!.steps[st[i]!.idx % hunters[i]!.steps.length]!;
  let allLocked = 0;
  let reservedUntil = 0;
  for (let t = tick; t <= spanMs; t += tick) {
    if (tempo === 'disciplined' && n > 1 && t > reservedUntil) {
      const pair = planRelay(t, rotation, i => {
        const h = hunters[i]!, s = st[i]!, step = stepOf(i);
        return s.pending || step?.kind !== 'skill' ? null
          : { due: Math.max(s.next, s.stiff), startup: step.startupMs, mode: h.switch, window: h.windowMs };
      });
      if (pair) {
        reservedUntil = pair.until;
        for (const [who, when] of [[pair.from, pair.first], [pair.to, pair.second]] as const) {
          const s = st[who]!;
          const start = Math.max(t, s.next, s.stiff);
          if (start < when) actions.push({ hunter: who, step: s.idx, kind: 'wait', start, land: start, stiffEnd: when, switchedIn: false, handedOver: false });
          s.next = when;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const s = st[i]!;
      const h = hunters[i]!;
      if (s.pending && t >= s.pending.land) {
        const p = s.pending;
        s.pending = null;
        // the Switch call, as in the field
        if (n > 1 && h.switch !== 'off') {
          const k0 = rotation.indexOf(i);
          for (let k = 1; k < n; k++) {
            const to = rotation[(k0 + k) % n]!;
            const r = st[to]!;
            if (hunters[to]!.switch !== 'mutual') continue;
            if (r.pending) {
              if (r.pending.land <= t || r.pending.land - t > H.switch.staggerMs || r.pending.action.switchedIn) continue;
              r.pending.action.switchedIn = true;
            } else {
              if (t < r.stiff || stepOf(to)?.kind !== 'skill') continue;
              if (r.next - t > H.switch.windowMs + hunters[to]!.windowMs) continue;
              r.next = Math.max(t, r.next);
              r.switchIn = true;
            }
            const prepared = !!r.pending;
            const cut = Math.min(Math.max(0, s.stiff - t), p.quick + (!prepared ? 0 : tempo === 'disciplined' ? Infinity : H.switch.relayCutMs)
              + Math.max(0, s.stiff - t) * -(h.switchOutPost ?? 0));
            s.stiff -= cut;
            s.next -= cut;
            p.action.stiffEnd = s.stiff;
            p.action.handedOver = true;
            switches.push({ at: t, from: i, to, prepared });
            break;
          }
        }
      }
      if (t < s.next || t < s.stiff || s.pending) continue;
      const step = stepOf(i);
      const idx = s.idx;
      s.idx += 1;
      if (step.kind === 'wait') {
        s.next = t + H.wait.ms;
        actions.push({ hunter: i, step: idx, kind: 'wait', start: t, land: t, stiffEnd: s.next, switchedIn: false, handedOver: false });
        continue;
      }
      if (step.kind === 'basic') {
        s.next = t + h.intervalMs;
        actions.push({ hunter: i, step: idx, kind: 'basic', start: t, land: t, stiffEnd: t, switchedIn: false, handedOver: false });
        continue;
      }
      const startup = step.startupMs * (s.switchIn ? 1 + (h.switchInStartup ?? 0) : 1);
      const action: PlannedAction = {
        hunter: i, step: idx, kind: 'skill', start: t, land: t + startup, stiffEnd: t + startup + step.postMs, switchedIn: s.switchIn, handedOver: false,
      };
      s.switchIn = false;
      s.stiff = action.stiffEnd;
      s.next = Math.max(t + h.intervalMs, s.stiff + h.intervalMs * H.swordSkillRecovery);
      s.pending = { land: action.land, quick: step.quickMs ?? 0, action };
      actions.push(action);
    }
    if (st.every((s, i) => s.pending || t < s.stiff || (hunters[i]!.steps.length === 0))) allLocked += tick;
  }
  const exposedMs = actions.filter((a) => a.kind === 'skill' && !a.handedOver)
    .reduce((sum, a) => sum + Math.max(0, Math.min(a.stiffEnd, spanMs) - a.land), 0);
  return { actions, switches, exposedMs, allLockedMs: allLocked };
}
