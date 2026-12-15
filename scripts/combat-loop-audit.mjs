// Combat loop audit (spatial engine): where allies' time goes, how often they use a Sword Skill when one is available,
// why they do not, how impacts are spaced, how crowded the engagement ring is, and how often Switch happens.
// Usage: node --import tsx scripts/combat-loop-audit.mjs [seeds] [out.json]
import { writeFileSync } from 'node:fs';
import { initCombat, stepCombat, OPERATION_RULES_VERSION, BOSS_RULES_VERSION, FLOW_RULES_VERSION } from '@aincrad/game-engine';
import { bossRaid, FULL_PARTY, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
import { bodyRadius, reachTo } from '../packages/game-engine/src/occupancy.ts';

const SEEDS = Number(process.argv[2] ?? 6);
const OUT = process.argv[3];
const TICK = 100;

function audit(init) {
  const state = initCombat(init);
  const side = Object.fromEntries(init.combatants.map((c) => [c.id, c.side]));
  const phase = {};
  const bump = (k) => (phase[k] = (phase[k] ?? 0) + 1);
  const basicWithSkill = {};
  let basics = 0, skills = 0, switches = 0, engagedTicks = 0, engagedSamples = 0, stationaryEngaged = 0, activeAllyTicks = 0;
  const impacts = []; // { t, u, target, skill }
  const occupancy = [];
  const events = [];
  let prev = new Map(state.units.map((u) => [u.id, { ...u.pos }]));
  const openAt = new Set();
  const occRules = init.rulesVersion === 'combat-1.2';
  let overlapPairTicks = 0, overlapMax = 0;
  while (!state.outcome && state.tick < init.maxTicks) {
    const before = new Map(state.units.map((u) => [u.id, { ready: { ...u.skillReady }, reserve: u.reserve, plan: u.npcPlan ? 1 : 0, skills: u.skills.map((s) => s.id) }]));
    const t0 = state.tick;
    const evs = stepCombat(init, state, [], t0 + 1);
    events.push(...evs);
    const enemies = state.units.filter((u) => u.side === 'enemy' && u.state === 'active');
    let engagedNow = 0;
    for (const u of state.units) {
      if (u.side !== 'ally') continue;
      if (u.state !== 'active') { bump(u.state); continue; }
      activeAllyTicks++;
      const p0 = prev.get(u.id);
      const moved = p0 ? Math.hypot(u.pos.x - p0.x, u.pos.y - p0.y) : 0;
      const near = enemies.reduce((b, e) => { const d = Math.hypot(e.pos.x - u.pos.x, e.pos.y - u.pos.y) - (e.radius ?? 0); return d < b.d ? { d, e } : b; }, { d: Infinity, e: null });
      // striking distance under the battle's own rules (combat-1.2 counts body sizes)
      const engaged = near.e && near.d <= (occRules ? reachTo(u, near.e) : u.reach) + 0.3;
      if (engaged) engagedNow++;
      let k;
      if (u.dodgeTo) k = 'evade';
      else if (u.act?.kind === 'parry') k = 'parryStance';
      else if (u.act) k = `${u.act.kind}:${u.act.phase}`;
      else if (u.staggerUntil > state.tick) k = 'staggered';
      else if (moved > 0.02) k = engaged ? 'reposition' : 'approach';
      else k = engaged ? 'idleEngaged' : 'idleAway';
      bump(k);
      if (engaged && moved <= 0.02) stationaryEngaged++;
    }
    // physical overlap of bodies, measured with the same body sizes for every rules version
    const solid = state.units.filter((u) => u.state === 'active' || u.state === 'withdrawing');
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const depth = bodyRadius(solid[i]) + bodyRadius(solid[j]) - Math.hypot(solid[i].pos.x - solid[j].pos.x, solid[i].pos.y - solid[j].pos.y);
      if (depth > 0.05) { overlapPairTicks++; overlapMax = Math.max(overlapMax, depth); }
    }
    engagedTicks += engagedNow;
    engagedSamples++;
    occupancy.push(engagedNow);
    for (const e of evs) {
      if (side[e.u] !== 'ally') continue;
      if (e.k === 'prep' && e.act === 'attack') {
        basics++;
        const b = before.get(e.u);
        const u = state.units.find((x) => x.id === e.u);
        const avail = b && b.skills.some((s) => (b.ready[s] ?? 0) <= t0);
        if (avail) {
          const tac = state.tactics[u.partyId] ?? {};
          const why = b.reserve !== undefined ? 'reserved for counter' : tac.swordSkill === 'finisher' ? 'finisher doctrine'
            : b.plan ? 'npc plan / doctrine: no opening' : 'doctrine: no opening';
          basicWithSkill[why] = (basicWithSkill[why] ?? 0) + 1;
        }
      }
      if (e.k === 'prep' && e.act === 'skill') skills++;
      if (e.k === 'switch') switches++;
      if (e.k === 'hit' && side[e.target] === 'enemy') impacts.push({ t: e.t, u: e.u, target: e.target, skill: e.skill ?? null });
    }
    for (const u of state.units) if (u.side === 'enemy' && (u.staggerUntil > state.tick || u.act?.phase === 'recover')) openAt.add(`${u.id}@${state.tick}`);
    prev = new Map(state.units.map((u) => [u.id, { ...u.pos }]));
  }
  // spacing of successive impacts on the same target
  const byTarget = {};
  for (const i of impacts) (byTarget[i.target] ??= []).push(i);
  const gaps = [], skillGaps = [];
  let skillImpacts = 0, burst = 0, partyBurst = 0, partyBurstOpen = 0;
  const party = Object.fromEntries(init.combatants.map((c) => [c.id, c.partyId]));
  for (const list of Object.values(byTarget)) {
    list.sort((a, b) => a.t - b.t);
    for (let i = 1; i < list.length; i++) gaps.push((list[i].t - list[i - 1].t) * TICK);
    const sk = list.filter((x) => x.skill);
    // distinct skill impacts (a multi-hit skill counts once per actor per tick)
    const uniq = [...new Map(sk.map((x) => [`${x.u}@${x.t}`, x])).values()];
    skillImpacts += uniq.length;
    for (let i = 0; i < uniq.length; i++) {
      const others = uniq.filter((y) => y.u !== uniq[i].u && Math.abs(y.t - uniq[i].t) <= 2);
      if (others.length) burst++;
      // the same, among the attacker's own party: the chain a party can actually coordinate in a crowded raid
      if (uniq.some((y) => y.u !== uniq[i].u && party[y.u] === party[uniq[i].u] && Math.abs(y.t - uniq[i].t) <= 2)) {
        partyBurst++;
        // a burst into a visible opening (stagger, recovery) is the one the rules allow on purpose
        if (openAt.has(`${uniq[i].target}@${uniq[i].t}`) || openAt.has(`${uniq[i].target}@${uniq[i].t + 1}`)) partyBurstOpen++;
      }
      if (i) skillGaps.push((uniq[i].t - uniq[i - 1].t) * TICK);
    }
  }
  const end = events.find((e) => e.k === 'end');
  const flowStats = { lunges: 0, yields: 0, chainHolds: 0, planDeviations: 0, obstructed: 0, lineBlocked: 0, lungesBlocked: 0, placeChanges: 0, waitTicks: 0, gaveWay: 0, blockedTicks: 0 };
  for (const u of state.units) if (u.side === 'ally') for (const k of Object.keys(flowStats)) flowStats[k] += u.stats[k] ?? 0;
  return { flowStats, overlapPairTicks, overlapMax, outcome: end?.outcome ?? state.outcome, ticks: state.tick, phase, activeAllyTicks, basics, skills, basicWithSkill, switches,
    engagedMean: engagedTicks / engagedSamples, stationaryEngagedShare: stationaryEngaged / Math.max(1, activeAllyTicks),
    gaps, skillGaps, skillImpacts, burstShare: burst / Math.max(1, skillImpacts), partyBurstShare: partyBurst / Math.max(1, skillImpacts), partyBurstClosedShare: (partyBurst - partyBurstOpen) / Math.max(1, skillImpacts), occupancyMax: Math.max(...occupancy) };
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

function scenario(name, make) {
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) rows.push(audit(make(seed)));
  const sum = (f) => rows.reduce((n, r) => n + f(r), 0);
  const phase = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.phase)) phase[k] = (phase[k] ?? 0) + v;
  const active = sum((r) => r.activeAllyTicks);
  const share = Object.fromEntries(Object.entries(phase).filter(([k]) => k !== 'withdrawn' && k !== 'down').sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(100 * v / active).toFixed(1)]));
  const basics = sum((r) => r.basics), skills = sum((r) => r.skills);
  const why = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.basicWithSkill)) why[k] = (why[k] ?? 0) + v;
  const withSkill = Object.values(why).reduce((a, b) => a + b, 0);
  const gaps = rows.flatMap((r) => r.gaps), skillGaps = rows.flatMap((r) => r.skillGaps);
  const res = {
    name, outcomes: rows.map((r) => ({ won: 'W', lost: 'L', withdrawn: 'D', timeout: 'T' })[r.outcome] ?? '?').join(''),
    timeShare: share,
    basicToSkill: +(basics / Math.max(1, skills)).toFixed(2), basics, skills,
    basicWhileSkillReady: +(100 * withSkill / Math.max(1, basics)).toFixed(1), reasons: why,
    switchesPerBattle: +(sum((r) => r.switches) / rows.length).toFixed(1),
    engagedMean: +(sum((r) => r.engagedMean) / rows.length).toFixed(1), occupancyMax: Math.max(...rows.map((r) => r.occupancyMax)),
    stationaryWhileEngaged: +(100 * sum((r) => r.stationaryEngagedShare) / rows.length).toFixed(1),
    impactGapMs: { median: median(gaps), p90: pct(gaps, 0.9) },
    skillImpactGapMs: { median: median(skillGaps), p90: pct(skillGaps, 0.9) },
    skillBurstShare: +(100 * sum((r) => r.burstShare) / rows.length).toFixed(1),
    partyBurstShare: +(100 * sum((r) => r.partyBurstShare) / rows.length).toFixed(1),
    partyBurstClosedShare: +(100 * sum((r) => r.partyBurstClosedShare) / rows.length).toFixed(1),
    perBattle: Object.fromEntries(['lunges', 'yields', 'chainHolds', 'planDeviations', 'obstructed', 'lineBlocked', 'lungesBlocked', 'placeChanges', 'waitTicks', 'gaveWay', 'blockedTicks'].map((k) => [k, +(sum((r) => r.flowStats[k]) / rows.length).toFixed(1)])),
    overlapPerKTick: +(1000 * sum((r) => r.overlapPairTicks) / Math.max(1, sum((r) => r.activeAllyTicks))).toFixed(1),
    overlapMax: +Math.max(...rows.map((r) => r.overlapMax)).toFixed(2),
    downs: +(sum((r) => r.phase.down ? 1 : 0)).toFixed(0),
  };
  console.log(`\n## ${name}  [${res.outcomes}]`);
  console.log(`time %: ${Object.entries(res.timeShare).map(([k, v]) => `${k} ${v}`).join(' | ')}`);
  console.log(`basic:skill ${res.basicToSkill} (${basics}/${skills}) | basic while a skill was ready ${res.basicWhileSkillReady}% ${JSON.stringify(why)}`);
  console.log(`switch/battle ${res.switchesPerBattle} | engaged mean ${res.engagedMean} max ${res.occupancyMax} | stationary while engaged ${res.stationaryWhileEngaged}%`);
  console.log(`per battle: lunges ${res.perBattle.lunges} | places given up ${res.perBattle.yields} | techniques held for a chain ${res.perBattle.chainHolds} | timeline steps adapted ${res.perBattle.planDeviations} | ticks ${(sum((r) => r.ticks) / rows.length).toFixed(0)}`);
  console.log(`occupancy: overlapping pairs per 1000 ally-ticks ${res.overlapPerKTick} (deepest ${res.overlapMax} m) | strikes blocked ${res.perBattle.obstructed} | line blocked at decision ${res.perBattle.lineBlocked} | lunges stopped ${res.perBattle.lungesBlocked} | places taken ${res.perBattle.placeChanges} | wait ticks ${res.perBattle.waitTicks} | gave way ${res.perBattle.gaveWay} | blocked ticks ${res.perBattle.blockedTicks}`);
  console.log(`impact gap ms median ${res.impactGapMs.median} p90 ${res.impactGapMs.p90} | skill impact gap median ${res.skillImpactGapMs.median} | skill impacts within 200 ms of another ally's ${res.skillBurstShare}% (same party ${res.partyBurstShare}%, of which outside a visible opening ${res.partyBurstClosedShare}%)`);
  return res;
}

// AUDIT_SET=flow compares combat-1.0 and combat-1.1 on the same rooms (R1.6b); default = the baseline audit
const results = [];
if (process.env.AUDIT_SET === 'final') {
  // R1.6b Phase E: every shared-rules step against the combat-1.0 and 1.1 baselines, same rooms and seeds
  for (const [label, o] of [['raid 1x4', { parties: 1, npcs: PARTY6.slice(0, 3) }], ['raid 4x6', { parties: 4, npcs: PARTY6 }], ['raid 8x6', { parties: 8, npcs: PARTY6 }]]) {
    for (const rules of [BOSS_RULES_VERSION, FLOW_RULES_VERSION, 'combat-1.2', 'combat-1.3', 'combat-1.4', 'combat-1.5']) results.push(scenario(`${label} ${rules}`, (seed) => bossRaid({ ...o, seed, rules })));
  }
  for (const [tag, competency] of [['novice', -3], ['veteran', 3]]) {
    results.push(scenario(`raid 4x6 combat-1.5 ${tag}`, (seed) => bossRaid({ parties: 4, npcs: PARTY6, seed, competency, rules: 'combat-1.5' })));
  }
} else if (process.env.AUDIT_SET === 'occ') {
  for (const [label, o] of [['raid 1x4', { parties: 1, npcs: PARTY6.slice(0, 3) }], ['raid 4x6', { parties: 4, npcs: PARTY6 }], ['raid 8x6', { parties: 8, npcs: PARTY6 }]]) {
    for (const rules of [FLOW_RULES_VERSION, 'combat-1.2']) results.push(scenario(`${label} ${rules}`, (seed) => bossRaid({ ...o, seed, rules })));
  }
  for (const [tag, competency] of [['novice', -3], ['veteran', 3]]) {
    results.push(scenario(`raid 4x6 combat-1.2 ${tag}`, (seed) => bossRaid({ parties: 4, npcs: PARTY6, seed, competency, rules: 'combat-1.2' })));
  }
} else if (process.env.AUDIT_SET === 'flow') {
  for (const [label, o] of [['raid 4x6', { parties: 4, npcs: PARTY6 }], ['raid 8x6', { parties: 8, npcs: PARTY6 }], ['raid 1x4', { parties: 1, npcs: PARTY6.slice(0, 3) }]]) {
    results.push(scenario(`${label} combat-1.0`, (seed) => bossRaid({ ...o, seed, rules: BOSS_RULES_VERSION })));
    results.push(scenario(`${label} combat-1.1`, (seed) => bossRaid({ ...o, seed, rules: FLOW_RULES_VERSION })));
  }
  // the same rules with matched gear: attributes alone separate novices from veterans
  for (const [tag, competency] of [['novice', -3], ['veteran', 3]]) {
    results.push(scenario(`raid 4x6 combat-1.1 ${tag}`, (seed) => bossRaid({ parties: 4, npcs: PARTY6, seed, competency, rules: FLOW_RULES_VERSION })));
  }
} else {
  results.push(scenario('raid 4x7 combat-1.0', (seed) => bossRaid({ parties: 4, npcs: FULL_PARTY, seed })));
  results.push(scenario('raid 4x7 combat-0.9', (seed) => bossRaid({ parties: 4, npcs: FULL_PARTY, seed, rules: OPERATION_RULES_VERSION })));
  results.push(scenario('raid 4x7 combat-1.0 verified', (seed) => bossRaid({ parties: 4, npcs: FULL_PARTY, seed, knowledge: 'verified' })));
  results.push(scenario('raid 1x4 combat-1.0', (seed) => bossRaid({ parties: 1, npcs: FULL_PARTY.slice(0, 3), seed })));
}
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1));
