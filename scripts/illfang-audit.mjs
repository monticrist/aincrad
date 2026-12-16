// Illfang spatial combat audit (Stage 1 baseline of the Illfang combat redesign).
// Measures, per tick and on fixed seeds, where allies stand relative to the boss (surface distance bands), how Sword
// Skills start and land (distance, lunge, gap between them), obstruction, engagement claims on occupied spots,
// waiting fighters' openings, telegraphs whose attack was abandoned, support strike distances and defence outcomes.
// Observation only: it reads the state after each tick and never changes it.
// Usage: node --import tsx scripts/illfang-audit.mjs [config|all] [seeds] [out.json]
//   configs: solo (1 striker, no sentinels), trio (3, no sentinels), party6 (1×6), raid48 (8×6, default lab raid)
import { writeFileSync } from 'node:fs';
import { initCombat, stepCombat, WITHDRAW_RULES_VERSION } from '@aincrad/game-engine';
import { bossRaid, PARTY6 } from '../packages/game-engine/src/raidLabFixture.ts';
import { bodyRadius, reachTo } from '../packages/game-engine/src/occupancy.ts';
import { BALANCE } from '@aincrad/game-data';
import { skillMotion } from '../packages/game-engine/src/coordination.ts';
import { SWORD_SKILLS } from '@aincrad/game-data';

const TICK = 100;
const BANDS = [['close', 1.5], ['prepare', 4], ['neutral', 7], ['rotation', 12], ['rear', Infinity]];
const band = (s) => BANDS.find(([, hi]) => s < hi)[0];
const pct = (n, d) => (d ? +(100 * n / d).toFixed(1) : 0);
const r2 = (x) => (Number.isFinite(x) ? +x.toFixed(2) : null);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const mean = (a) => (a.length ? a.reduce((n, x) => n + x, 0) / a.length : null);
const stat = (a) => ({ n: a.length, mean: r2(mean(a)), median: r2(median(a)), p10: r2(a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.1)] : null), p90: r2(a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)] : null) });

export const CONFIGS = {
  solo: { parties: 1, npcs: [], sentinels: false, operation: false },
  trio: { parties: 1, npcs: ['npc-tank-1', 'npc-striker-2'], sentinels: false, operation: false },
  party6: { parties: 1, npcs: PARTY6, sentinels: true, operation: true },
  raid48: { parties: 8, npcs: PARTY6, sentinels: true, operation: true },
};

/** Same rules as production boss battles and the raid lab (combat-1.5) unless RULES overrides them. */
export function buildInit(cfg, seed, rules = process.env.RULES ?? WITHDRAW_RULES_VERSION) {
  const init = bossRaid({ parties: cfg.parties, npcs: cfg.npcs, seed, knowledge: 'verified', operation: cfg.operation, rules });
  if (!cfg.sentinels) {
    init.combatants = init.combatants.filter((c) => c.monsterId !== 'ruinKoboldSentinel');
    init.summons = {};
  }
  return init;
}

function audit(init) {
  const state = initCombat(init);
  const byId = () => new Map(state.units.map((u) => [u.id, u]));
  const surf = (a, b) => Math.max(0, Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) - bodyRadius(a) - bodyRadius(b));
  const centre = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
  const m = {
    allyTicks: 0, bands: Object.fromEntries(BANDS.map(([k]) => [k, 0])), surface: [], byWeapon: {},
    skillStart: [], skillLunge: [], skillContact: [], skillGapMs: [], basicPerMin: 0, basics: 0, skills: 0,
    disengage: [], attackersPerBossTick: [], maxAttackers: 0,
    claimOnBody: 0, claimTicks: 0, claimNoGap: 0,
    waitingInRecovery: 0, waitingFeasible: 0, recoveryWindows: 0, recoveryWindowsUsed: 0,
    telegraphs: 0, telegraphsAbandoned: 0, staleTelegraphMs: 0,
    supportHits: 0, supportFarHits: 0, supportHitSurface: [],
    hitInPost: 0, hitsOnAllies: 0, cuts: 0, switches: 0, guard: {}, parry: {}, bossHits: 0, bossAvoided: {},
    overlapBossTicks: 0, stationaryClose: 0, oscillation: 0,
  };
  const lastSkillAt = new Map();
  const startPos = new Map(); // u -> {pos, t} at a skill's prep
  const impactAt = new Map(); // u -> {surface, t} last skill impact (for disengagement distance 1.5 s later)
  const prevPos = new Map();
  const prevDir = new Map();
  const telegraph = []; // active { u, ability, inst, t, until, dead }
  let recWin = null; // current boss recovery window { until, waiting:Set, used:boolean }
  const boss0 = state.units.find((u) => u.monsterId === 'koboldLord');
  const Sp = BALANCE.combat.boss.spacing;
  while (!state.outcome && state.tick < init.maxTicks) {
    const before = byId();
    const snap = new Map(state.units.map((u) => [u.id, { phase: u.act?.phase, kind: u.act?.kind, skill: Boolean(u.act?.skill), claim: u.flow?.claim ? { ...u.flow.claim } : null }]));
    const evs = stepCombat(init, state, [], state.tick + 1);
    const t = state.tick;
    const units = byId();
    const boss = units.get(boss0.id);
    const bossAlive = boss && boss.state === 'active';
    for (const e of evs) {
      if (e.k === 'prep' && e.skill && e.target === boss0.id) {
        const u = units.get(e.u);
        if (u && boss) {
          m.skillStart.push(surf(u, boss));
          startPos.set(u.id, { x: u.pos.x, y: u.pos.y });
          const last = lastSkillAt.get(u.id);
          if (last !== undefined) m.skillGapMs.push((e.t - last) * TICK);
          lastSkillAt.set(u.id, e.t);
          m.skills++;
        }
      } else if (e.k === 'prep' && !e.skill && e.act === 'attack' && e.target === boss0.id && units.get(e.u)?.side === 'ally') m.basics++;
      if ((e.k === 'hit' || e.k === 'avoid') && e.skill && e.target === boss0.id) {
        const u = units.get(e.u);
        const p0 = startPos.get(e.u);
        if (u && boss) {
          m.skillContact.push(surf(u, boss));
          if (p0) m.skillLunge.push(Math.hypot(u.pos.x - p0.x, u.pos.y - p0.y));
          impactAt.set(u.id, { t: e.t });
        }
      }
      if (e.k === 'hit' && e.target === boss0.id) {
        const u = units.get(e.u);
        if (u?.role === 'support' && boss) {
          m.supportHits++;
          const s = surf(u, boss);
          m.supportHitSurface.push(s);
          if (centre(u, boss) > reachTo(u, boss) + BALANCE.combat.occupancy.connectTolerance) m.supportFarHits++;
        }
      }
      if (e.k === 'hit' && units.get(e.target)?.side === 'ally' && units.get(e.u)?.side === 'enemy') {
        m.hitsOnAllies++;
        const s = snap.get(e.target);
        if (s?.kind === 'skill' && s.phase === 'recover') m.hitInPost++;
      }
      if (e.k === 'hit' && e.u === boss0.id && e.ability) m.bossHits++;
      if (e.k === 'avoid' && e.u === boss0.id) m.bossAvoided[e.res] = (m.bossAvoided[e.res] ?? 0) + 1;
      if (e.k === 'cut') m.cuts++;
      if (e.k === 'switch') m.switches++;
      if (e.k === 'guardClash') m.guard[e.res] = (m.guard[e.res] ?? 0) + 1;
      if (e.k === 'parryResolve') m.parry[e.res] = (m.parry[e.res] ?? 0) + 1;
      if (e.k === 'telegraph' && e.u === boss0.id) {
        m.telegraphs++;
        telegraph.push({ u: e.u, ability: e.ability, t: e.t, until: e.until, inst: boss?.act?.instance, dead: false });
      }
    }
    // telegraphs still drawn (t <= tick < until) whose wind-up the boss is no longer performing
    for (const tg of telegraph) {
      if (tg.until <= t) continue;
      const live = bossAlive && boss.act && boss.act.phase === 'prep' && (boss.act.boss?.id === tg.ability || boss.act.ability?.id === tg.ability)
        && (tg.inst === undefined || boss.act.instance === tg.inst);
      if (!live) {
        if (!tg.dead) { tg.dead = true; m.telegraphsAbandoned++; }
        m.staleTelegraphMs += TICK;
      }
    }
    // the boss down ends the measurement (Sentinels left standing are not part of it)
    if (!bossAlive) { m.bossDown = true; break; }
    // boss recovery windows after an authored attack: did a fighter waiting outside use it?
    if (boss.act?.phase === 'recover' && boss.act.boss && !recWin) {
      const waiting = state.units.filter((u) => u.side === 'ally' && u.state === 'active' && u.flow?.claim?.wait && u.flow.claim.target === boss.id);
      recWin = { until: boss.act.until, waiting: new Set(waiting.map((u) => u.id)), used: false };
      m.recoveryWindows++;
      for (const u of waiting) {
        m.waitingInRecovery++;
        const travel = Math.max(0, centre(u, boss) - reachTo(u, boss)) / u.speed * 1000;
        if ((boss.act.until - t) * TICK >= travel + BALANCE.combat.basicPrepMs + BALANCE.combat.basicFollowMs) m.waitingFeasible++;
      }
    }
    if (recWin) {
      for (const e of evs) if (e.k === 'prep' && e.target === boss.id && recWin.waiting.has(e.u)) recWin.used = true;
      if (t >= recWin.until || boss.act?.phase !== 'recover') { if (recWin.used) m.recoveryWindowsUsed++; recWin = null; }
    }
    let attackers = 0;
    const solid = state.units.filter((u) => u.state === 'active' || u.state === 'withdrawing');
    for (const u of state.units) {
      if (u.side !== 'ally' || u.state !== 'active') continue;
      m.allyTicks++;
      const s = surf(u, boss);
      m.bands[band(s)]++;
      m.surface.push(s);
      const w = (m.byWeapon[u.weaponType ?? '?'] ??= { ticks: 0, surface: [], close: 0 });
      w.ticks++; w.surface.push(s); if (s < 1.5) w.close++;
      if (centre(u, boss) < bodyRadius(u) + bodyRadius(boss) - 0.05) m.overlapBossTicks++;
      if (u.act && u.act.target === boss.id && (u.act.kind === 'attack' || u.act.kind === 'skill') && u.act.phase === 'prep') attackers++;
      const p0 = prevPos.get(u.id);
      const step = p0 ? Math.hypot(u.pos.x - p0.x, u.pos.y - p0.y) : 0;
      if (s < 1.5 && step < 0.02) m.stationaryClose++;
      // oscillation: radial direction toward/away from the boss reverses within consecutive moving ticks
      if (p0 && step > 0.05 && !u.act) {
        const dir = Math.sign(centre(u, boss) - Math.hypot(p0.x - boss.pos.x, p0.y - boss.pos.y));
        const pd = prevDir.get(u.id);
        if (pd && dir && pd !== dir) m.oscillation++;
        if (dir) prevDir.set(u.id, dir);
      }
      prevPos.set(u.id, { ...u.pos });
      // a claimed place at the boss that another body already stands on (or that breaks the swing gap)
      const c = u.flow?.claim;
      if (c && c.target === boss.id && !c.wait) {
        m.claimTicks++;
        const p = { x: boss.pos.x + Math.cos(c.theta) * c.r, y: boss.pos.y + Math.sin(c.theta) * c.r };
        if (solid.some((b) => b.id !== u.id && b.id !== boss.id && Math.hypot(b.pos.x - p.x, b.pos.y - p.y) < bodyRadius(u) + bodyRadius(b) - 0.02)) m.claimOnBody++;
      }
      const imp = impactAt.get(u.id);
      if (imp && t - imp.t === 15) { m.disengage.push(s); impactAt.delete(u.id); }
    }
    m.attackersPerBossTick.push(attackers);
    m.maxAttackers = Math.max(m.maxAttackers, attackers);
  }
  const allies = state.units.filter((u) => u.side === 'ally');
  const S = (k) => allies.reduce((n, u) => n + (u.stats[k] ?? 0), 0);
  const minutes = state.tick * TICK / 60000;
  return {
    outcome: state.outcome ?? (m.bossDown ? 'bossDown' : 'timeout'), seconds: +(state.tick / 10).toFixed(1), allies: allies.length,
    bandsPct: Object.fromEntries(Object.entries(m.bands).map(([k, v]) => [k, pct(v, m.allyTicks)])),
    surface: stat(m.surface),
    byWeapon: Object.fromEntries(Object.entries(m.byWeapon).map(([k, w]) => [k, { closePct: pct(w.close, w.ticks), surface: stat(w.surface) }])),
    skillStart: stat(m.skillStart), skillLunge: stat(m.skillLunge), skillContact: stat(m.skillContact), skillGapMs: stat(m.skillGapMs),
    disengage15s: stat(m.disengage),
    skillsPerAllyMin: r2(m.skills / allies.length / minutes), basicsPerAllyMin: r2(m.basics / allies.length / minutes),
    attackersMean: r2(mean(m.attackersPerBossTick)), attackersMax: m.maxAttackers,
    stationaryClosePct: pct(m.stationaryClose, m.allyTicks), oscillationsPerAllyMin: r2(m.oscillation / allies.length / minutes),
    overlapBossTicks: m.overlapBossTicks,
    claimOnBodyPct: pct(m.claimOnBody, m.claimTicks), claimTicks: m.claimTicks,
    blockedTickPct: pct(S('blockedTicks'), m.allyTicks), rethinks: S('rethinks'), lungesBlocked: S('lungesBlocked'), lunges: S('lunges'), obstructed: S('obstructed'), lineBlocked: S('lineBlocked'),
    waitTickPct: pct(S('waitTicks'), m.allyTicks),
    recoveryWindows: m.recoveryWindows, recoveryWindowsUsedPct: pct(m.recoveryWindowsUsed, m.recoveryWindows),
    waitingInRecovery: m.waitingInRecovery, waitingFeasiblePct: pct(m.waitingFeasible, m.waitingInRecovery),
    telegraphs: m.telegraphs, telegraphsAbandoned: m.telegraphsAbandoned, staleTelegraphMs: m.staleTelegraphMs,
    supportHits: m.supportHits, supportFarHitsPct: pct(m.supportFarHits, m.supportHits), supportHitSurface: stat(m.supportHitSurface),
    hitsOnAllies: m.hitsOnAllies, hitInPostPct: pct(m.hitInPost, m.hitsOnAllies), cuts: m.cuts, switches: m.switches,
    guard: m.guard, parry: m.parry, bossPatternHits: m.bossHits, bossAvoided: m.bossAvoided, dodges: S('dodges'), hitByTelegraph: S('hitByTelegraph'),
  };
}

function aggregate(rows) {
  const out = { runs: rows.length, outcomes: {} };
  for (const r of rows) out.outcomes[r.outcome] = (out.outcomes[r.outcome] ?? 0) + 1;
  const num = (f) => r2(mean(rows.map(f).filter((x) => x !== null && x !== undefined)));
  out.seconds = num((r) => r.seconds);
  out.bandsPct = Object.fromEntries(BANDS.map(([k]) => [k, num((r) => r.bandsPct[k])]));
  for (const k of ['surface', 'skillStart', 'skillLunge', 'skillContact', 'skillGapMs', 'disengage15s', 'supportHitSurface']) {
    out[k] = { mean: num((r) => r[k].mean), median: num((r) => r[k].median), p10: num((r) => r[k].p10), p90: num((r) => r[k].p90), n: rows.reduce((n, r) => n + r[k].n, 0) };
  }
  const weapons = [...new Set(rows.flatMap((r) => Object.keys(r.byWeapon)))];
  out.byWeapon = Object.fromEntries(weapons.map((w) => [w, { closePct: num((r) => r.byWeapon[w]?.closePct), surfaceMedian: num((r) => r.byWeapon[w]?.surface.median) }]));
  for (const k of ['skillsPerAllyMin', 'basicsPerAllyMin', 'attackersMean', 'stationaryClosePct', 'oscillationsPerAllyMin', 'claimOnBodyPct', 'blockedTickPct', 'waitTickPct', 'recoveryWindowsUsedPct', 'waitingFeasiblePct', 'supportFarHitsPct', 'hitInPostPct']) out[k] = num((r) => r[k]);
  out.attackersMax = Math.max(...rows.map((r) => r.attackersMax));
  for (const k of ['overlapBossTicks', 'claimTicks', 'rethinks', 'lungesBlocked', 'lunges', 'obstructed', 'lineBlocked', 'recoveryWindows', 'waitingInRecovery', 'telegraphs', 'telegraphsAbandoned', 'staleTelegraphMs', 'supportHits', 'hitsOnAllies', 'cuts', 'switches', 'bossPatternHits', 'dodges', 'hitByTelegraph']) out[k] = rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  for (const k of ['guard', 'parry', 'bossAvoided']) out[k] = rows.reduce((o, r) => { for (const [x, v] of Object.entries(r[k])) o[x] = (o[x] ?? 0) + v; return o; }, {});
  return out;
}

/** Static geometry of the boss engagement ring per weapon (finding F2/F3) and each technique's authored lunge (F8). */
export function staticGeometry() {
  const boss = { id: 'b', side: 'enemy', pos: { x: 0, y: 0 }, monsterId: 'koboldLord', reach: 2 };
  const floor = bodyRadius({ side: 'ally', monsterId: null }) + bodyRadius(boss) + 0.05;
  const ring = Object.fromEntries(Object.entries(BALANCE.combat.reach).filter(([k]) => k !== 'monster').map(([type, reach]) => {
    const w = { type, reach };
    const a = { id: 'a', side: 'ally', pos: { x: 0, y: 0 }, monsterId: null, weaponType: w.type, reach: w.reach };
    const R = reachTo(a, boss);
    return [type, { reach: w.reach, reachToBoss: r2(R), ring: r2(R * 0.85), ringLowJudgement: r2(R * 0.85 * 0.85), bodyFloor: r2(floor), surfaceReach: r2(R - floor + 0.05), rawPriorityInPlace: r2(w.reach + 0.2) }];
  }));
  const lunge = Object.fromEntries(SWORD_SKILLS.map((s) => {
    const w = BALANCE.combat.reach[s.weaponSkillId];
    const mo = skillMotion(s.weaponSkillId, w, s.reach, true);
    return [s.id, { unlockAt: s.unlockAt, reach: s.reach, startupMs: s.startupMs, postMs: s.postMotionDelayMs, legacyCooldownMs: (s.startupMs + s.postMotionDelayMs) * BALANCE.combat.swordSkillCooldownFactor, lunge: r2(mo.lunge), recoil: mo.recoil }];
  }));
  return { ring, lunge };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const which = process.argv[2] ?? 'all';
  const seeds = Number(process.argv[3] ?? 6);
  const out = process.argv[4];
  const names = which === 'all' ? Object.keys(CONFIGS) : which.split(',');
  const result = { generatedBy: 'scripts/illfang-audit.mjs', rules: process.env.RULES ?? WITHDRAW_RULES_VERSION, seeds: Array.from({ length: seeds }, (_, i) => i + 1), configs: {} };
  for (const name of names) {
    const cfg = CONFIGS[name];
    const n = name === 'raid48' ? Math.min(seeds, 4) : seeds;
    const rows = [];
    for (let s = 1; s <= n; s++) rows.push(audit(buildInit(cfg, s)));
    result.configs[name] = { config: { ...cfg, npcs: cfg.npcs.length }, ...aggregate(rows) };
    console.log(`\n== ${name} (${n} seeds)`);
    console.log(JSON.stringify(result.configs[name]));
  }
  result.static = staticGeometry();
  console.log('\n== static'); console.log(JSON.stringify(result.static, null, 1));
  if (out) writeFileSync(out, JSON.stringify(result, null, 2));
}
