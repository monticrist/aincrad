import { BALANCE } from '@aincrad/game-data';
import type { CombatEvent, CombatInit, CombatState, Unit } from './combat.ts';
import { bodyRadius, reachTo, swingRoom } from './occupancy.ts';

/**
 * Illfang Stage 3 instrumentation: spatial behaviour of the allies around one boss, measured on the real engine state
 * tick by tick (observation only: it reads the state before and after each step and never changes it). Shared by the
 * raid lab and the engine tests; `scripts/illfang-audit.mjs` measures the same quantities on its own sweep.
 *
 *   heading reversals   walking direction turning by more than 120° between consecutive moving ticks (no action
 *                       running), with the reason that came with it (a reconsidered place and why, an evasion, a
 *                       target change, the older rules' wait toggles and place shifts, or none: same intent)
 *   claims              attack places (engagement claims) the claimer is still trying to reach (not acting, not
 *                       there yet) while another body stands on them (it did not move this tick), and pairs of
 *                       attack places whose swing room overlaps
 *   blocked             ticks a fighter could not move, by what it was doing
 *   contact             every melee blow on the boss: surface distance and how far beyond its reach, at the moment
 *                       it was struck (positions before the tick's movement)
 *   neutral             free (no action, no evasion) and outside its own reach of the boss: standing or moving
 *   modes, replans      combat-1.6 front modes over time, and reconsidered places by reason
 *   boss                time within 3 m of a wall (half its front cut off) and how far it walks per minute
 */
export interface SpatialMetrics {
  allyMinutes: number;
  headingReversalsPerAllyMin: number;
  headingCause: Record<string, number>;
  replansPerAllyMin: Record<string, number>;
  modesPct: Record<string, number>;
  claimTicks: number;
  claimOnStandingPct: number;
  doubleClaimPct: number;
  blockedPct: number;
  blockedBy: Record<string, number>;
  contactHits: number;
  contactSurfaceMedian: number | null;
  contactSurfaceP90: number | null;
  contactBeyondPct: number;
  contactByRole: Record<string, { n: number; median: number | null; p90: number | null }>;
  neutralHoldPct: number;
  positioningPct: number;
  skillsPerAllyMin: number;
  basicsPerAllyMin: number;
  bossNearWallPct: number;
  bossPathPerMin: number;
}

/** `held`: the place is the ground the fighter stands on (the one the boss fights, holding against it) */
export interface IntentTrace { t: number; u: string; mode: string; theta: number; r: number; reason: string; held: boolean }

const TURN = 2.1;
const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const r2 = (x: number) => Math.round(x * 100) / 100;
const quant = (a: number[], q: number) => (a.length ? r2([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))]!) : null);
const hyp = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Snap { x: number; y: number; dodge: boolean; out: boolean; madeWay: number; aim: string | null; blocked: number; claim: { theta: number; wait: boolean } | null; replans: Record<string, number>; act: boolean }

export function spatialObserver(init: CombatInit, state: CombatState, bossId: string) {
  const tol = BALANCE.combat.occupancy.connectTolerance;
  const m = {
    allyTicks: 0, heading: 0, headingCause: {} as Record<string, number>, replans: {} as Record<string, number>, modes: {} as Record<string, number>,
    claimTicks: 0, claimOnStanding: 0, doubleClaim: 0, blocked: 0, blockedBy: {} as Record<string, number>,
    contact: [] as number[], contactBeyond: 0, byRole: {} as Record<string, number[]>, neutralHold: 0, positioning: 0, skills: 0, basics: 0, ticks: 0,
    nearWall: 0, bossPath: 0,
  };
  const intents: IntentTrace[] = [];
  const head = new Map<string, number>();
  const lastReplan = new Map<string, { k: string; t: number }>();
  let snap = new Map<string, Snap>();
  let done = false;
  const units = () => state.units;
  const boss = () => state.units.find((u) => u.id === bossId);
  const count = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; };

  return {
    intents,
    /** call before each step */
    before() {
      snap = new Map(units().map((u) => [u.id, {
        x: u.pos.x, y: u.pos.y, dodge: Boolean(u.dodgeTo), out: Boolean(u.flow?.outUntil), madeWay: u.stats.madeWay ?? 0, aim: u.flow?.aim?.target ?? null,
        blocked: u.stats.blockedTicks ?? 0, claim: u.flow?.claim ? { theta: u.flow.claim.theta, wait: u.flow.claim.wait } : null,
        replans: { ...(u.stats.replans ?? {}) }, act: Boolean(u.act),
      }]));
    },
    /** call after each step with its events */
    after(events: CombatEvent[]) {
      if (done) return;
      const b = boss();
      if (!b || b.state !== 'active') { done = true; return; }
      const t = state.tick - 1;
      const bs = snap.get(b.id);
      for (const e of events) {
        if (e.k === 'prep' && e.target === b.id && units().find((x) => x.id === e.u)?.side === 'ally') {
          if (e.skill) m.skills++;
          else if (e.act === 'attack') m.basics++;
        }
        if (e.k !== 'hit' || e.target !== b.id || e.ability) continue;
        const u = units().find((x) => x.id === e.u);
        const us = snap.get(e.u);
        if (!u || u.side !== 'ally' || !us || !bs) continue;
        const at = { ...u, pos: { x: us.x, y: us.y } } as Unit, bb = { ...b, pos: { x: bs.x, y: bs.y } } as Unit;
        const centre = hyp(at.pos, bb.pos);
        const surface = Math.max(0, centre - bodyRadius(at) - bodyRadius(bb));
        m.contact.push(surface);
        (m.byRole[u.role ?? '-'] ??= []).push(surface);
        if (centre - reachTo(at, bb) > tol + 1e-6) m.contactBeyond++;
      }
      m.ticks++;
      if (Math.min(b.pos.x, b.pos.y, init.field.w - b.pos.x, init.field.h - b.pos.y) < 3) m.nearWall++;
      if (bs) m.bossPath += hyp(b.pos, bs);
      const solid = units().filter((u) => u.state === 'active' || u.state === 'withdrawing');
      for (const u of units()) {
        if (u.side !== 'ally' || u.state !== 'active') continue;
        const s0 = snap.get(u.id);
        if (!s0) continue;
        m.allyTicks++;
        const step = hyp(u.pos, s0);
        const re = Object.entries(u.stats.replans ?? {}).find(([k, v]) => v > (s0.replans[k] ?? 0));
        const it = u.flow?.intent;
        if (re) {
          lastReplan.set(u.id, { k: re[0], t });
          count(m.replans, re[0]);
          if (it) {
            const place = { x: b.pos.x + Math.cos(it.theta) * it.r, y: b.pos.y + Math.sin(it.theta) * it.r };
            intents.push({ t, u: u.id, mode: it.mode, theta: r2(it.theta), r: r2(it.r), reason: re[0], held: hyp(place, u.pos) < 0.05 });
          }
        }
        if (it?.target === b.id) count(m.modes, it.mode);
        if ((u.stats.blockedTicks ?? 0) > s0.blocked) {
          m.blocked++;
          count(m.blockedBy, s0.dodge || u.dodgeTo ? 'evade' : it?.target === b.id ? `front:${it.mode}` : u.flow?.claim?.target === b.id ? (u.flow.claim.wait ? 'bossWait' : 'bossPlace') : 'adds/other');
        }
        const free = !u.act && !u.dodgeTo;
        if (free && hyp(u.pos, b.pos) > reachTo(u, b) + tol) { if (step < 0.02) m.neutralHold++; else m.positioning++; }
        if (!u.act && step > 0.05) {
          const h = Math.atan2(u.pos.y - s0.y, u.pos.x - s0.x);
          const ph = head.get(u.id);
          head.set(u.id, h);
          if (ph !== undefined && Math.abs(wrap(h - ph)) > TURN) {
            m.heading++;
            const lr = lastReplan.get(u.id);
            const c = u.flow?.claim;
            const cause = s0.dodge || u.dodgeTo ? 'evade' : lr && t - lr.t <= 3 ? `replan:${lr.k}` : s0.out || u.flow?.outUntil ? 'stepOut'
              : (u.stats.madeWay ?? 0) > s0.madeWay ? 'makeWay' : s0.aim && s0.aim !== (u.flow?.aim?.target ?? null) ? 'targetChange'
                : Boolean(s0.claim?.wait) !== Boolean(c?.wait) ? 'waitToggle'
                  : s0.claim && c && Math.abs(wrap(c.theta - s0.claim.theta)) > 0.3 ? 'claimShift'
                    : it?.target === b.id ? `sameIntent:${it.mode}` : c?.target === b.id ? `sameClaim:${c.wait ? 'wait' : 'attack'}` : 'other';
            count(m.headingCause, cause);
          }
        } else head.delete(u.id);
        const c = u.flow?.claim;
        if (c && c.target === b.id && !c.wait) {
          m.claimTicks++;
          const p = { x: b.pos.x + Math.cos(c.theta) * c.r, y: b.pos.y + Math.sin(c.theta) * c.r };
          // a claimer already striking, or standing on its place, holds it: a body pressed against it is a neighbour
          const reaching = !u.act && hyp(u.pos, p) > BALANCE.combat.front.attackArrive;
          const standing = reaching && solid.some((o) => {
            if (o.id === u.id || o.id === b.id || hyp(o.pos, p) >= bodyRadius(u) + bodyRadius(o) - 0.02) return false;
            const q = snap.get(o.id);
            return q !== undefined && hyp(o.pos, q) < 0.02;
          });
          if (standing) m.claimOnStanding++;
          const room = swingRoom(u, init.tactics[u.partyId ?? '']?.formation);
          for (const o of units()) {
            if (o.id <= u.id || o.side !== 'ally' || o.state !== 'active') continue;
            const oc = o.flow?.claim;
            if (!oc || oc.target !== b.id || oc.wait || t - oc.t > 1 || t - c.t > 1) continue;
            if (Math.abs(oc.r - c.r) < 0.8 && Math.abs(wrap(oc.theta - c.theta)) * Math.min(c.r, oc.r) < (room + swingRoom(o, init.tactics[o.partyId ?? '']?.formation)) / 2 - 0.05) m.doubleClaim++;
          }
        }
      }
    },
    summary(): SpatialMetrics {
      const allies = units().filter((u) => u.side === 'ally').length || 1;
      const min = (m.ticks * BALANCE.combat.tickMs) / 60000 || 1;
      const per = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort().map(([k, v]) => [k, r2(v / allies / min)]));
      return {
        allyMinutes: r2(allies * min),
        headingReversalsPerAllyMin: r2(m.heading / allies / min), headingCause: per(m.headingCause), replansPerAllyMin: per(m.replans),
        modesPct: Object.fromEntries(Object.entries(m.modes).sort().map(([k, v]) => [k, pct(v, m.allyTicks)])),
        claimTicks: m.claimTicks, claimOnStandingPct: pct(m.claimOnStanding, m.claimTicks), doubleClaimPct: pct(m.doubleClaim, m.claimTicks),
        blockedPct: pct(m.blocked, m.allyTicks), blockedBy: Object.fromEntries(Object.entries(m.blockedBy).sort().map(([k, v]) => [k, pct(v, m.allyTicks)])),
        contactHits: m.contact.length, contactSurfaceMedian: quant(m.contact, 0.5), contactSurfaceP90: quant(m.contact, 0.9), contactBeyondPct: pct(m.contactBeyond, m.contact.length),
        contactByRole: Object.fromEntries(Object.entries(m.byRole).sort().map(([k, a]) => [k, { n: a.length, median: quant(a, 0.5), p90: quant(a, 0.9) }])),
        neutralHoldPct: pct(m.neutralHold, m.allyTicks), positioningPct: pct(m.positioning, m.allyTicks),
        skillsPerAllyMin: r2(m.skills / allies / min), basicsPerAllyMin: r2(m.basics / allies / min),
        bossNearWallPct: pct(m.nearWall, m.ticks), bossPathPerMin: r2(m.bossPath / min),
      };
    },
  };
}
