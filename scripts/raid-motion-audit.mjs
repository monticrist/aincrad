// R1.5 acceptance: engine-side facts the animated stage must respect at max raid size (impact distances,
// ally overlap, move speed, counts of each observable combat event). Usage: node --import tsx scripts/raid-motion-audit.mjs
import { FLOOR1_ZONES, floor1Template } from '@aincrad/shared';
import { OPERATION_RULES_VERSION, runCombat } from '@aincrad/game-engine';
import { raid } from '../packages/game-engine/test/combat.helpers.ts';
const npcs = ['npc-tank-1','npc-striker-1','npc-support-1','npc-tank-2','npc-striker-2','npc-support-2'];
const base = raid('f1-boss', 4, { seed: 3, level: 9, npcs });
let k = 0;
for (const c of base.combatants) { if (c.side !== 'enemy') continue; k++; c.pos = c.monsterId === 'koboldLord' ? { x: 34, y: 10 } : { x: 29, y: 3 + ((k - 2) * 7) % 16 }; }
const ids = Object.keys(base.tactics);
for (const c of base.combatants) if (c.side === 'ally') { const pi = ids.indexOf(c.partyId), mi = Number(c.id.split('-').pop().replace(/\D/g, '') || 0); c.pos = { x: 3 + (mi % 3) * 1.4, y: 2.5 + pi * 4.6 + Math.floor(mi / 3) * 1.2 }; }
const init = { ...base, rulesVersion: OPERATION_RULES_VERSION, operation: { plan: floor1Template(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss', ruinKoboldSentinel: 'add' } } };
const r = runCombat(init, [], init.maxTicks, 1);
const at = new Map(r.frames.map((f) => [f.t, new Map(f.u.map((u) => [u[0], u]))]));
const side = new Map(r.state.units.map((u) => [u.id, u]));
const ds = { ally: [], enemy: [] };
for (const e of r.events) if (e.k === 'hit' || e.k === 'avoid') {
  const f = at.get(e.t); if (!f) continue; const a = f.get(e.u), b = f.get(e.target); if (!a || !b) continue;
  ds[side.get(e.u).side].push(Math.hypot(a[1]-b[1], a[2]-b[2]) / 10);
}
const q = (xs, p) => { if (!xs.length) return '-'; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))].toFixed(2); };
for (const k2 of ['ally', 'enemy']) console.log(k2, 'impact distance m: n', ds[k2].length, 'p5', q(ds[k2], .05), 'p50', q(ds[k2], .5), 'p95', q(ds[k2], .95), 'max', q(ds[k2], 1));
// overlap: alive ally pairs closer than 0.45 m, sampled every 10 ticks
let pairs = 0, close = 0, samples = 0, worst = 0;
for (const f of r.frames) { if (f.t % 10) continue; samples++; const al = f.u.filter((u) => side.get(u[0]).side === 'ally' && u[4] !== 'down' && u[4] !== 'withdrawn'); let c = 0;
  for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { pairs++; if (Math.hypot(al[i][1]-al[j][1], al[i][2]-al[j][2]) / 10 < 0.45) { close++; c++; } } worst = Math.max(worst, c); }
console.log('ally pairs closer than 0.45 m:', close, 'of', pairs, `(${(100*close/pairs).toFixed(2)}%)`, 'worst sample', worst, 'samples', samples);
// move speeds
const sp = []; for (let i = 1; i < r.frames.length; i++) for (const u of r.frames[i].u) { const p = r.frames[i-1].u.find((x) => x[0] === u[0]); const v = p ? Math.hypot(u[1]-p[1], u[2]-p[2]) : 0; if (p && v > 0) sp.push(Math.hypot(u[1]-p[1], u[2]-p[2]) / 10 * 10); }
console.log('move speed m/s p50', q(sp, .5), 'p95', q(sp, .95));
const cuts = r.events.filter((e) => e.k === 'cut').length, sw = r.events.filter((e) => e.k === 'switch').length, dodge = r.events.filter((e) => e.k === 'avoid').length, st = r.events.filter((e) => e.k === 'stagger').length, guard = r.events.filter((e) => e.k === 'hit' && e.res === 'guard').length, down = r.events.filter((e) => e.k === 'down').length, tg = r.events.filter((e) => e.k === 'telegraph').length;
console.log({ cuts, switches: sw, avoids: dodge, staggers: st, guards: guard, downs: down, telegraphs: tg, outcome: r.state.outcome, tick: r.state.tick });
console.log('avoid kinds', JSON.stringify(r.events.filter((e) => e.k === 'avoid').reduce((m, e) => (m[e.res] = (m[e.res] ?? 0) + 1, m), {})));
// who strikes from far away? (by attacker weapon/kind and target)
const far = {};
for (const e of r.events) if ((e.k === 'hit' || e.k === 'avoid') && side.get(e.u).side === 'ally') {
  const f = at.get(e.t); const a = f?.get(e.u), b = f?.get(e.target); if (!a || !b) continue;
  const d = Math.hypot(a[1]-b[1], a[2]-b[2]) / 10; const key = `${side.get(e.u).weaponType ?? side.get(e.u).kind}→${side.get(e.target).monsterId}${e.skill ? ' skill' : ''}`;
  far[key] ??= []; far[key].push(d);
}
for (const [k3, v] of Object.entries(far)) console.log('impact', k3.padEnd(40), 'n', String(v.length).padStart(4), 'p50', q(v, .5), 'p95', q(v, .95));
// crowding at the boss: allies standing within 2 m of it
const bossId = r.state.units.find((u) => u.monsterId === 'koboldLord').id;
const near = [];
for (const f of r.frames) { const b = f.u.find((u) => u[0] === bossId); if (!b || b[4] === 'down') continue;
  near.push(f.u.filter((u) => side.get(u[0]).side === 'ally' && u[4] !== 'down' && u[4] !== 'withdrawn' && Math.hypot(u[1]-b[1], u[2]-b[2]) / 10 <= 2).length); }
console.log('allies within 2 m of the boss: p50', q(near, .5), 'p95', q(near, .95), 'max', Math.max(...near));
