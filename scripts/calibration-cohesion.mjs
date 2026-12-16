// Usage: node --import tsx scripts/calibration-cohesion.mjs 1,2,3 [rules]
// How much a raid moves as one body: after the boss starts walking, when do waiting fighters start walking?
// Reports, while the boss walks, the share of waiting fighters within 12 m that shadow it (moving with its heading,
// cos > 0.9, at 0.7–1.3 × its speed), the spread (sd, ms) of their start delays per boss move, and the raid result.
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
const seeds = (process.argv[2] ?? '1,2,3').split(',').map(Number);
const rules = process.argv[3] ?? 'combat-1.9';
for (const seed of seeds) {
  const init = bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: 'observed', rules, maxTicks: 7200 });
  const s = initCombat(init);
  const boss = () => s.units.find((u) => u.monsterId === 'koboldLord');
  let prevB = null, bossMoving = false, moveStart = -1;
  const last = new Map(), moving = new Map();
  const sds = []; let same = 0, total = 0; let starts = [];
  const close = () => {
    if (starts.length >= 4) {
      const m = starts.reduce((a, b) => a + b, 0) / starts.length;
      sds.push(Math.sqrt(starts.reduce((a, b) => a + (b - m) ** 2, 0) / starts.length) * 100);
      const first = Math.min(...starts);
      same += starts.filter((x) => x === first).length; total += starts.length;
    }
    starts = [];
  };
  let shadow = 0, shadowN = 0;
  const dsum = {}, dn = {};
  const ev = [];
  while (s.tick < init.maxTicks && !s.outcome) {
    ev.push(...stepCombat(init, s, [], s.tick + 1));
    const b = boss(); if (!b || b.state !== 'active') break;
    const bm = prevB && Math.hypot(b.pos.x - prevB.x, b.pos.y - prevB.y) > 0.05;
    if (bm && !bossMoving) { close(); moveStart = s.tick; }
    const bv = prevB ? { x: b.pos.x - prevB.x, y: b.pos.y - prevB.y } : null;
    bossMoving = bm; prevB = { ...b.pos };
    for (const u of s.units) {
      if (u.side !== 'ally' || u.state !== 'active') continue;
      const mode = u.flow?.intent?.target === b.id && (u.flow.claim?.t ?? -9) >= s.tick - 2 ? u.flow.intent.mode : null;
      if (mode) {
        const g = mode === 'attack' ? (u.role === 'tank' ? 'defending' : 'attackingIn') : mode === 'ready' ? (u.role === 'tank' ? 'defStandby' : 'attackReady') : 'waiting';
        dsum[g] = (dsum[g] ?? 0) + Math.hypot(u.pos.x - b.pos.x, u.pos.y - b.pos.y); dn[g] = (dn[g] ?? 0) + 1;
      }
      const p = last.get(u.id);
      const mv = p && Math.hypot(u.pos.x - p.x, u.pos.y - p.y) > 0.05;
      if (bm && p && u.flow?.intent?.mode !== 'attack' && Math.hypot(u.pos.x - b.pos.x, u.pos.y - b.pos.y) <= 12) {
        const v = { x: u.pos.x - p.x, y: u.pos.y - p.y };
        const sb = Math.hypot(bv.x, bv.y), su = Math.hypot(v.x, v.y);
        shadowN++;
        if (su > 0 && (v.x * bv.x + v.y * bv.y) / (sb * su) > 0.9 && su / sb > 0.7 && su / sb < 1.3) shadow++;
      }
      if (mv && !moving.get(u.id) && moveStart >= 0 && s.tick - moveStart <= 40 && u.flow?.intent?.mode !== 'attack') starts.push(s.tick - moveStart);
      moving.set(u.id, mv); last.set(u.id, { ...u.pos });
    }
  }
  close();
  const downs = ev.filter((e) => e.k === 'down' && s.units.find((u) => u.id === e.u)?.side === 'ally').length;
  const heeded = s.units.reduce((a, u) => a + (u.stats.callsHeeded ?? 0), 0), ignored = s.units.reduce((a, u) => a + (u.stats.callsIgnored ?? 0), 0);
  const morale = s.cohesion ? Object.values(s.cohesion.morale).map((m) => m.toFixed(2)).join(' ') : '-';
  const basics = ev.filter((e) => e.k === 'telegraph' && e.ability === 'lordSlash').length;
  const knocks = ev.filter((e) => e.k === 'knock').length;
  const slashDmg = ev.filter((e) => e.k === 'hit' && e.ability === 'lordSlash').reduce((a, e) => a + e.dmg, 0);
  const distM = Object.fromEntries(Object.keys(dsum).sort().map((g) => [g, +(dsum[g] / dn[g]).toFixed(1)]));
  const nerve = { held: 0, shaken: 0, panicked: 0 }; for (const e of ev) if (e.k === 'nerve') nerve[e.res]++;
  console.log(JSON.stringify({ seed, rules, nerve, distM, basics, perMin: +(basics / (s.tick / 600)).toFixed(1), knocks, slashDmg, out: s.outcome, min: +(s.tick / 600).toFixed(1), downs, shadow: +(shadow / Math.max(1, shadowN)).toFixed(3), moves: sds.length, startSdMs: Math.round(sds.reduce((a, b) => a + b, 0) / Math.max(1, sds.length)), sameTick: +(same / Math.max(1, total)).toFixed(2), heeded, ignored, morale }));
}
