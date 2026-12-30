import { BALANCE, type BossPatternDef } from '@aincrad/game-data';
import type { Act, CombatEvent, CombatInit, CombatState, Unit } from './combat.ts';
import { angDiff, angleTo, dist, type Area, type Vec } from './geometry.ts';
import { guardContribution } from './guardClash.ts';
import { waySoftened } from './ways.ts';
import { bodyRadius } from './occupancy.ts';
import { clashDamage, guardMult, noteHeavyBlow, noteHeavyFail } from './calibration.ts';
import { heavyParryRating, parryWindowMs, weaponParry } from './parryRules.ts';
import type { Rng } from './rng.ts';
import { contactProgress, contactTick, curveInverse, curveRate, isSweep, strikeProgress, sweepAngles, type TrajectoryView } from './trajectory.ts';

/**
 * Illfang Stage 4 (rules combat-1.7): directional attacks resolved by the weapon's real path.
 *
 *   trajectory      an authored pattern carries a path (trajectory.ts); the telegraph unfolds, a warning line previews
 *                   the path, then the weapon follows it. Nothing is reserved by the warning: whoever the weapon meets
 *                   is struck, in order of real contact (sub-tick contact times), at most once per attack.
 *   momentum        the first body met takes the full blow; each contact spends momentum by what it met (a hit, a
 *                   guard, a Sword Skill clash of some quality); bodies that got out of the way spend nothing.
 *   active defence  a defender who meets the blade with a Sword Skill timed to its own contact clashes: failed (little
 *                   mitigated, its technique cut), partial (much mitigated, the swing loses extra momentum) or full
 *                   (a small residue; a decisive one stops the rest of the swing). An ordinary guard only reduces.
 *   vulnerability   a full clash puts the boss off balance once its committed swing has ended: Sword Skills landing in
 *                   that window deal double; it never stacks and a refractory period follows (no stagger-lock).
 *   attention       the boss fights whoever holds its attention: confronting it in its front, guarding, clashing,
 *                   damage, distance, its current commitment; attention fades when a fighter leaves.
 *
 * Pure and deterministic: rolls only from the battle's own stream, at fixed points in a fixed order.
 */
export const SWEEP_RULES_VERSION = 'combat-1.7';

const C = BALANCE.combat;
const S = C.sweep;
const P = C.boss.parry;
const TICK = C.tickMs;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A defender's prepared answer to one attack instance (what it chose from what it perceived). */
export interface SweepDefense {
  inst: number;
  caster: string;
  mode: 'clash' | 'guard';
  /** clash: the moment it means to meet the blade (ms, its own reading of the warning) and the technique */
  atMs: number;
  skill?: string;
  started?: boolean;
  /** when the technique actually completes its startup (ms): its timing against the real contact */
  releaseMs?: number;
}

/** One contact of a weapon with a body (the attack's ordered record). */
export interface ContactRecord {
  order: number;
  u: string;
  /** contact time (fractional tick) and path progress */
  at: number;
  p: number;
  /** blade angle relative to the committed facing (deg, + = the boss's right) and angular speed (deg/s) at contact */
  angle: number;
  angVel: number;
  spentBefore: number;
  mult: number;
  base: number;
  dmg: number;
  res: 'hit' | 'guard' | 'counter' | 'clashFull' | 'clashPartial' | 'clashFailed';
  ratio?: number;
  /** combat-1.9 laboratory breakdown: the damage multiplier of the defence (guard, clash, exposure) and the armour taken off */
  mitig?: number;
  armor?: number;
}

/** A trajectory attack under way (on the boss's act). */
export interface SweepRun {
  tr: TrajectoryView;
  /** path progress already resolved */
  p: number;
  spent: number;
  hit: string[];
  log: ContactRecord[];
  full: string[];
  stopped?: number;
}

export interface VulnState { from: number; until: number; inst: number; openers: string[] }

/** The engine surface these rules use. */
export interface SweepSim {
  /** combat-1.9 damage calibration */
  readonly v19?: boolean;
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly rng: Rng;
  readonly t: number;
  ev(e: CombatEvent): void;
  unit(id: string | null): Unit | null;
  allies(): Unit[];
  damage(target: Unit, dmg: number, by: Unit): void;
  recover(u: Unit, ms: number): void;
  allyStrike(u: Unit, act: Act, target: Unit | null, clash?: boolean | 'group'): void;
  reachOf(u: Unit, t: Unit): number;
}

/* ------------------------------------------------------------ building the path */

/** The path of an authored pattern starting now, in the committed direction (`area.dir`). */
export function trajectoryFor(p: BossPatternDef, area: Area, t: number): TrajectoryView | null {
  const d = p.trajectory;
  if (!d) return null;
  const half = area.shape === 'cone' ? ((area.angle ?? 60) * Math.PI) / 360 : area.shape === 'line' ? (area.width ?? 1.5) / 2 : 0;
  const { a0, sweep } = sweepAngles(d.kind, area.dir, half);
  const unfolded = t + ticks(d.unfoldMs);
  const warned = unfolded + ticks(d.warnMs);
  return {
    kind: d.kind, x: area.x, y: area.y, dir: area.dir, a0, sweep, half, r0: d.innerM, r1: area.radius, curve: d.curve,
    start: t, unfolded, warned, end: warned + ticks(d.strikeMs),
  };
}

/** Total time from the telegraph to the end of the strike (ms). */
export function trajectoryMs(p: BossPatternDef): number {
  const d = p.trajectory!;
  return (ticks(d.unfoldMs) + ticks(d.warnMs) + ticks(d.strikeMs)) * TICK;
}

/** When the weapon would reach a body standing at `pos` (absolute ms), or null when its path misses that spot. */
export function contactMsAt(tr: TrajectoryView, pos: Vec, rb: number): number | null {
  const p = contactProgress(tr, pos, rb);
  return p === null ? null : contactTick(tr, p) * TICK;
}

/** Damage multiplier after `spent` contacts' worth of momentum (interpolated). */
export function momentumMult(spent: number): number {
  const m = S.momentum;
  if (spent <= 0) return m[0]!;
  const i = Math.floor(spent);
  if (i >= m.length - 1) return m[m.length - 1]!;
  return m[i]! + (m[i + 1]! - m[i]!) * (spent - i);
}

/** An ordinary guard's reduction against a heavy swing: the weapon, the body behind it, a defender's training. */
export function sweepGuardReduction(u: Unit): number {
  return Math.min(S.guard.max, S.guard.reduction * weaponParry(u) * heavyParryRating(u.attributes) * (u.role === 'tank' ? 1 + P.tankBonus : 1));
}

/* ------------------------------------------------------------ vulnerability */

export function vulnerable(e: Unit, t: number): VulnState | null {
  const v = e.boss?.vuln;
  return v && t >= v.from && t < v.until ? v : null;
}

/* ------------------------------------------------------------ contacts, tick by tick */

const liveAlly = (u: Unit) => u.side === 'ally' && (u.state === 'active' || u.state === 'withdrawing');

/**
 * Resolves every contact of the boss's weapon between the previous tick and this one, in order of real contact time.
 * Runs before any unit acts this tick, on the positions everyone ended the previous tick at.
 */
export function sweepTick(sim: SweepSim, e: Unit) {
  const act = e.act;
  const run = act?.sweep;
  if (!act || !run || act.phase !== 'prep' || run.stopped !== undefined) return;
  const t = sim.t;
  const tr = run.tr;
  if (t <= tr.warned) return;
  const p1 = strikeProgress(tr, t);
  const p0 = run.p;
  const pattern = act.boss!;
  const def = pattern.trajectory!;
  const cands: { u: Unit; p: number; d: number }[] = [];
  for (const u of sim.s.units) {
    if (!liveAlly(u) || run.hit.includes(u.id)) continue;
    const p = contactProgress(tr, u.pos, bodyRadius(u));
    if (p === null || p < p0 || p > p1) continue;
    cands.push({ u, p, d: dist(u.pos, { x: tr.x, y: tr.y }) });
  }
  // real contact order: path progress, then (same blade angle) nearer the hand first, then the stable id
  cands.sort((a, b) => a.p - b.p || a.d - b.d || (a.u.id < b.u.id ? -1 : a.u.id > b.u.id ? 1 : 0));
  for (let i = 0; i < cands.length; i++) {
    // the swing is over (stopped, the boss down, or its action replaced: a phase change in the middle of the swing)
    if (run.stopped !== undefined || e.state !== 'active' || e.act !== act) break;
    const c = cands[i]!;
    const at = contactTick(tr, c.p);
    const defense = c.u.sweepDefense?.inst === act.instance && c.u.sweepDefense?.caster === e.id ? c.u.sweepDefense : undefined;
    if (defense?.mode === 'clash' && def.clash && clashing(c.u, e)) {
      // defenders whose contacts come within the cooperation window meet the swing together
      const group = [c];
      while (i + 1 < cands.length) {
        const n = cands[i + 1]!;
        const nd = n.u.sweepDefense;
        if (!(nd?.mode === 'clash' && nd.inst === act.instance && clashing(n.u, e)) || (contactTick(tr, n.p) - at) * TICK > S.clash.coopMs) break;
        group.push(n);
        i++;
      }
      resolveClash(sim, e, run, group.map((g) => ({ u: g.u, p: g.p })));
      continue;
    }
    strike(sim, e, run, c.u, c.p, defense?.mode === 'guard' ? 'guard' : null);
  }
  run.p = run.stopped !== undefined ? run.p : p1;
}

/** Holding a Sword Skill aimed at the boss in its startup (or in the bind): able to meet the blade. */
function clashing(u: Unit, e: Unit) {
  return u.state === 'active' && u.act?.kind === 'skill' && u.act.phase === 'prep' && u.act.target === e.id && Boolean(u.act.skill);
}

/** Momentum left after this much was spent (combat-1.9: never under the floor while the swing goes on). */
export function momentumLeft(sim: SweepSim, spent: number): number {
  const m = momentumMult(spent);
  return sim.v19 ? Math.max(BALANCE.combat.calibration.momentumFloor, m) : m;
}

function record(run: SweepRun, u: Unit, p: number, base: number, dmg: number, res: ContactRecord['res'], spentBefore: number, ratio?: number, mitig?: { m: number; armor: number }, mult = momentumMult(spentBefore)) {
  const tr = run.tr;
  const tf = curveInverse(tr.curve, p);
  const durS = ((tr.end - tr.warned) * TICK) / 1000;
  const angVel = isSweep(tr.kind) ? (Math.abs(tr.sweep) * curveRate(tr.curve, tf)) / durS * (180 / Math.PI) : 0;
  const blade = isSweep(tr.kind) ? tr.a0 + tr.sweep * p : tr.dir;
  run.log.push({
    order: run.log.length + 1, u: u.id, at: r2(contactTick(tr, p)), p: r2(p),
    angle: Math.round((Math.atan2(Math.sin(blade - tr.dir), Math.cos(blade - tr.dir)) * 180) / Math.PI), angVel: Math.round(angVel),
    spentBefore: r2(spentBefore), mult: r2(mult), base: Math.round(base), dmg, res, ...(ratio !== undefined ? { ratio: r2(ratio) } : {}),
    ...(mitig ? { mitig: r2(mitig.m), armor: r2(mitig.armor) } : {}),
  });
}

function baseBlow(sim: SweepSim, e: Unit, u: Unit, power: number, spent: number) {
  return e.atk * power * (0.85 + sim.rng.next() * 0.3) * momentumLeft(sim, spent);
}

/** The pattern's first-contact power under these rules (combat-1.9: the calibrated power of a heavy attack). */
const powerOf = (sim: SweepSim, def: NonNullable<BossPatternDef['trajectory']>) => (sim.v19 && def.calibratedPower !== undefined ? def.calibratedPower : def.power);

/** combat-1.9: what a heavy blow cost a defender (its expectation of the next one) and the laboratory's breakdown. */
function afterContact(sim: SweepSim, e: Unit, run: SweepRun, u: Unit, def: NonNullable<BossPatternDef['trajectory']>, n: number) {
  if (!sim.v19) return;
  if (def.heavy) {
    noteHeavyBlow(u, n);
    const c = run.log.at(-1)!;
    if (c.res === 'hit' || c.res === 'clashFailed') noteHeavyFail(u, n);
  }
  if (!sim.init.lab?.contacts) return;
  const c = run.log.at(-1)!;
  (sim.s.contactLog ??= []).push({
    t: sim.t, inst: e.act?.instance ?? -1, pattern: e.act?.boss?.id ?? '', heavy: Boolean(def.heavy), u: u.id, role: u.role ?? null,
    weapon: u.weaponType ?? null, order: c.order, res: c.res, ...(c.ratio !== undefined ? { ratio: c.ratio } : {}),
    base: c.base, momentum: c.mult, mitig: c.mitig ?? 1, armor: c.armor ?? 0, dmg: n, hpBefore: u.hp, maxHp: u.maxHp,
  });
}

/** A plain contact: a hit, or a guard the defender chose. */
function strike(sim: SweepSim, e: Unit, run: SweepRun, u: Unit, p: number, mode: 'guard' | null) {
  const t = sim.t;
  const act = e.act!;
  const pattern = act.boss!;
  const def = pattern.trajectory!;
  const spentBefore = run.spent;
  const base = baseBlow(sim, e, u, powerOf(sim, def), def.momentum ? spentBefore : 0);
  let dmg = base;
  let res: ContactRecord['res'] = 'hit';
  let m = 1;
  const exposed = u.act?.kind === 'skill';
  const facing = angDiff(u.facing, angleTo(u.pos, e.pos)) <= (P.facingDeg * Math.PI) / 180;
  if (mode === 'guard' && pattern.guardable && !exposed && facing && t >= u.holdUntil) {
    m = sim.v19 ? guardMult(u) : 1 - sweepGuardReduction(u);
    dmg *= m;
    res = 'guard';
    u.stats.guarded++;
  } else if (exposed) {
    m = u.act!.phase === 'prep' ? BALANCE.hunting.startupHitMult : BALANCE.hunting.counterHitMult;
    dmg *= m;
    res = 'counter';
    u.stats.counterHitsTaken++;
  }
  const n = waySoftened(u, Math.max(1, Math.round(dmg - u.def)));
  if (def.momentum) run.spent += res === 'guard' ? S.spend.guard : S.spend.hit;
  run.hit.push(u.id);
  record(run, u, p, base, n, res, spentBefore, undefined, sim.v19 ? { m, armor: u.def } : undefined, sim.v19 ? (def.momentum ? momentumLeft(sim, spentBefore) : 1) : undefined);
  u.stats.hitByTelegraph++;
  afterContact(sim, e, run, u, def, n);
  sim.damage(u, n, e);
  sim.ev({ t, k: 'hit', u: e.id, target: u.id, dmg: n, res: res === 'guard' ? 'guard' : res === 'counter' ? 'counter' : 'hit', ability: pattern.id, at: run.log.at(-1)!.at, order: run.log.length });
  if (res !== 'guard' && u.state === 'active') u.holdUntil = Math.max(u.holdUntil, t + ticks(BALANCE.hunting.hitStaggerMs));
  if (u.state === 'active' && u.act?.kind === 'skill' && u.act.phase === 'prep' && u.act.skill) {
    sim.ev({ t, k: 'cut', u: u.id, skill: u.act.skill.id });
    u.stats.skillsCut = (u.stats.skillsCut ?? 0) + 1;
    u.act = null;
  }
  u.sweepDefense = undefined;
}

/** One or more defenders meeting the blade with Sword Skills at (nearly) the same moment. */
function resolveClash(sim: SweepSim, e: Unit, run: SweepRun, group: { u: Unit; p: number }[]) {
  const t = sim.t;
  const act = e.act!;
  const pattern = act.boss!;
  const def = pattern.trajectory!;
  const tr = run.tr;
  const spentBefore = run.spent;
  const momentum = def.momentum ? momentumLeft(sim, spentBefore) : 1;
  const need = def.clash!.need * momentum;
  // each defender judged on its own: timing against its own contact, weapon, facing, balance
  const judged = group.map(({ u, p }) => {
    const contactMs = contactTick(tr, p) * TICK;
    const errMs = (u.sweepDefense?.releaseMs ?? u.sweepDefense?.atMs ?? contactMs) - contactMs;
    const w = parryWindowMs(u.attributes);
    const facing = angDiff(u.facing, angleTo(u.pos, e.pos)) <= (P.facingDeg * Math.PI) / 180;
    const able = t >= u.holdUntil && weaponParry(u) >= P.minWeapon && facing && Math.abs(errMs) <= w;
    const quality = able ? 1 - (1 - P.edgeQuality) * (Math.abs(errMs) / w) : 0;
    return { u, p, errMs, c: able ? guardContribution(u, u.act!.skill!, quality) : 0 };
  });
  const ok = judged.filter((x) => x.c > 0);
  const BASEA = BALANCE.creation.baseAttribute;
  const coop = ok.length ? ok.reduce((n, x) => n + ((x.u.attributes?.cooperation ?? BASEA) - BASEA), 0) / ok.length : 0;
  const synergy = 1 + clamp(P.synergyPerPartner * Math.max(0, ok.length - 1) + P.synergyPerCooperation * coop, 0, P.synergyMax);
  // meeting one blade together: the strongest contribution counts in full, each further one less (bodies get in each
  // other's way at one point of contact); synergy rewards the coordination itself
  const total = [...ok].sort((a, b) => b.c - a.c).reduce((n, x, i) => n + x.c * S.clash.coopFalloff ** i, 0) * synergy;
  const ratio = total / need;
  const outcome: 'clashFull' | 'clashPartial' | 'clashFailed' = ratio >= 1 ? 'clashFull' : ratio >= S.clash.partialAt ? 'clashPartial' : 'clashFailed';
  const interrupt = outcome === 'clashFull' && ratio >= (def.clash?.interruptAt ?? S.clash.interruptAt);
  for (const x of judged) {
    const u = x.u;
    const base = baseBlow(sim, e, u, powerOf(sim, def), def.momentum ? spentBefore : 0);
    let dmg: number;
    let res: ContactRecord['res'] = outcome;
    const closeness = clamp((ratio - S.clash.partialAt) / (1 - S.clash.partialAt), 0, 1);
    // combat-1.9: a technique that never met the blade, or a failed clash, mitigates nothing
    if (sim.v19) { if (x.c <= 0) res = 'clashFailed'; dmg = clashDamage(base, u.def, res as 'clashFull' | 'clashPartial' | 'clashFailed', closeness); }
    else if (x.c <= 0) { dmg = base * S.clash.failedDamage; res = 'clashFailed'; }
    else if (outcome === 'clashFull') dmg = base * S.clash.fullResidual - u.def * 0.5;
    else if (outcome === 'clashPartial') {
      const m = S.clash.partialMin + (S.clash.partialMax - S.clash.partialMin) * clamp((ratio - S.clash.partialAt) / (1 - S.clash.partialAt), 0, 1);
      dmg = base * (1 - m) - u.def;
    } else dmg = base * S.clash.failedDamage - u.def;
    const n = waySoftened(u, Math.max(1, Math.round(dmg)));
    run.hit.push(u.id);
    record(run, u, x.p, base, n, res, spentBefore, ratio, sim.v19 ? { m: (n + (res === 'clashFull' ? u.def * 0.5 : u.def)) / Math.max(1, base), armor: res === 'clashFull' ? u.def * 0.5 : u.def } : undefined, sim.v19 ? momentum : undefined);
    afterContact(sim, e, run, u, def, n);
    u.stats.clashAttempts = (u.stats.clashAttempts ?? 0) + 1;
    const key = res === 'clashFull' ? 'clashFull' : res === 'clashPartial' ? 'clashPartial' : 'clashFailed';
    u.stats[key] = (u.stats[key] ?? 0) + 1;
    sim.ev({ t, k: 'clash', u: u.id, target: e.id, inst: act.instance!, res: res === 'clashFull' ? 'full' : res === 'clashPartial' ? 'partial' : 'failed', at: run.log.at(-1)!.at, errMs: Math.round(x.errMs), ratio: r2(ratio) });
    sim.damage(u, n, e);
    sim.ev({ t, k: 'hit', u: e.id, target: u.id, dmg: n, res: res === 'clashFailed' ? 'hit' : 'deflect', ability: pattern.id, at: run.log.at(-1)!.at, order: run.log.length });
    u.stats.impactMitigated = (u.stats.impactMitigated ?? 0) + Math.max(0, Math.round(base - u.def - n));
    // attention: meeting the boss's swing is the strongest claim on it
    addAttention(e, u, res === 'clashFull' ? S.attention.clashFull : res === 'clashPartial' ? S.attention.clashPartial : 0);
    u.sweepDefense = undefined;
    if (u.state !== 'active') continue;
    if (res === 'clashFailed') {
      // the technique is knocked aside: cut, and the defender is off balance
      if (u.act?.skill) {
        sim.ev({ t, k: 'cut', u: u.id, skill: u.act.skill.id });
        u.stats.skillsCut = (u.stats.skillsCut ?? 0) + 1;
        u.skillReady[u.act.skill.id] = t + ticks((u.act.skill.startupMs + u.act.skill.postMs) * C.swordSkillCooldownFactor);
      }
      u.act = null;
      u.holdUntil = Math.max(u.holdUntil, t + ticks(S.clash.brokenMs));
      continue;
    }
    // a technique that met the blade lands as a clash on the boss (its own damage, no window bonus: none is open yet)
    sim.allyStrike(u, u.act!, e, 'group');
    if (u.act) sim.recover(u, res === 'clashFull' ? S.clash.cleanMs : S.clash.shakenMs);
  }
  if (def.momentum) run.spent += interrupt ? 0 : outcome === 'clashFull' ? S.spend.clashFull : outcome === 'clashPartial' ? S.spend.clashPartial : S.spend.clashFailed;
  if (outcome === 'clashFull') {
    for (const x of ok) if (!run.full.includes(x.u.id)) run.full.push(x.u.id);
    if (interrupt) {
      run.stopped = r2(contactTick(tr, group[0]!.p));
      run.p = group[0]!.p;
      sim.ev({ t, k: 'sweepStop', u: e.id, inst: act.instance!, at: run.stopped, p: r2(run.p) });
    }
  }
}

/* ------------------------------------------------------------ the end of the swing */

/**
 * Called when the trajectory attack is over (its end, or a decisive clash stopped it). Opens the counter vulnerability
 * when a full clash met it and no refractory period holds. Returns the boss's recovery (ms) or 0 when it reels instead.
 */
export function endSweep(sim: SweepSim, e: Unit, act: Act): number {
  const run = act.sweep!;
  const t = sim.t;
  const st = e.boss!;
  // allies who got out of the weapon's way
  for (const a of sim.allies()) if (a.dodging === e.id) {
    a.dodging = null;
    if (!run.hit.includes(a.id)) {
      a.stats.dodges++;
      sim.ev({ t, k: 'avoid', u: e.id, target: a.id, res: 'dodge' });
    }
  }
  for (const a of sim.s.units) if (a.sweepDefense?.inst === act.instance && a.sweepDefense?.caster === e.id) a.sweepDefense = undefined;
  sim.ev({ t, k: 'sweepEnd', u: e.id, inst: act.instance!, contacts: run.log.length, full: run.full.length, spent: r2(run.spent) });
  if (!run.full.length || e.state !== 'active') return act.boss!.recoverMs;
  return openVulnerability(sim, e, act.instance!, run.full) ? 0 : act.boss!.recoverMs;
}

/**
 * The boss loses its balance after a full deflection (a trajectory clash, or the signature's cooperative parry): it
 * cannot act, and Sword Skills that land in the window deal more. Refused inside the refractory period (no chaining).
 */
export function openVulnerability(sim: SweepSim, e: Unit, inst: number, openers: string[]): boolean {
  const t = sim.t;
  const st = e.boss!;
  if (t < (st.vulnReadyAt ?? 0)) {
    sim.ev({ t, k: 'vulnerable', u: e.id, res: 'refractory', openers: [...openers] });
    return false;
  }
  const V = S.vulnerability;
  // combat-1.9: the raid's break window (the Switch moment) is longer than before; refractory unchanged
  const lasts = sim.v19 ? BALANCE.combat.calibration.pacing.vulnerabilityMs : V.durationMs;
  st.vuln = { from: t, until: t + ticks(lasts), inst, openers: [...openers] };
  st.vulnReadyAt = st.vuln.until + ticks(V.refractoryMs);
  e.staggerUntil = Math.max(e.staggerUntil, st.vuln.until);
  e.nextAttack = Math.max(e.nextAttack, st.vuln.until);
  sim.ev({ t, k: 'stagger', u: e.id, until: st.vuln.until, kind: 'counter' });
  sim.ev({ t, k: 'vulnerable', u: e.id, res: 'open', until: st.vuln.until, openers: [...openers] });
  for (const id of openers) {
    const o = sim.unit(id);
    if (o) o.stats.vulnOpened = (o.stats.vulnOpened ?? 0) + 1;
  }
  return true;
}

/* ------------------------------------------------------------ attention */

export function addAttention(e: Unit, u: Unit, v: number) {
  if (v <= 0) return;
  const a = (e.attention ??= {});
  a[u.id] = Math.min(S.attention.cap, (a[u.id] ?? 0) + v);
}

/**
 * Once per tick for a boss: attention grows for those confronting it in its front within reach (more when guarding or
 * meeting its blows, more for a defender's stance), and fades for everyone (fast for those who left the fight).
 */
export function attentionTick(sim: SweepSim, e: Unit) {
  const A = S.attention;
  const a = (e.attention ??= {});
  const dt = TICK / 1000;
  for (const u of sim.s.units) {
    if (u.side !== 'ally') continue;
    const cur = a[u.id] ?? 0;
    if (u.state !== 'active') { if (cur) a[u.id] = cur * Math.exp(-(TICK) / A.awayDecayMs); continue; }
    const d = dist(u.pos, e.pos);
    const reach = sim.reachOf(u, e);
    const away = d > reach + A.awayBeyondM;
    let v = cur * Math.exp(-TICK / (away ? A.awayDecayMs : A.decayMs));
    const inFront = angDiff(e.facing, angleTo(e.pos, u.pos)) <= (A.frontDeg * Math.PI) / 180;
    const facingBoss = angDiff(u.facing, angleTo(u.pos, e.pos)) <= Math.PI / 3;
    if (d <= reach + 0.3 && inFront && facingBoss) {
      const guarding = u.sweepDefense?.caster === e.id;
      v += A.frontPerSec * dt * (u.role === 'tank' ? A.tankMult : 1) * (guarding ? A.guardMult : 1);
    }
    a[u.id] = Math.min(A.cap, v);
  }
}

/**
 * Whom the boss fights: attention, distance beyond reach, and the commitment it already has (hysteresis). A pure read:
 * anyone may ask (what the boss is going for is visible); only the boss's own decision commits it (`commitAttention`).
 */
export function attentionTarget(sim: SweepSim, e: Unit, pool: Unit[], extra?: (u: Unit) => number): Unit | null {
  if (!pool.length) return null;
  const A = S.attention;
  const a = e.attention ?? {};
  const score = (u: Unit) => (a[u.id] ?? 0) - A.perMetre * Math.max(0, dist(e.pos, u.pos) - sim.reachOf(e, u)) + (e.attnTarget === u.id ? A.commitBonus : 0)
    + (extra ? extra(u) : 0);
  let best = pool[0]!;
  let bs = score(best);
  for (const u of pool.slice(1)) {
    const s = score(u);
    if (s > bs || (s === bs && u.id < best.id)) { best = u; bs = s; }
  }
  return best;
}

/** The boss commits to the fighter it decided to fight (its attention follows; the change is visible). */
export function commitAttention(sim: SweepSim, e: Unit, target: Unit) {
  if (e.attnTarget === target.id) return;
  e.attnTarget = target.id;
  sim.ev({ t: sim.t, k: 'attention', u: e.id, target: target.id });
}
