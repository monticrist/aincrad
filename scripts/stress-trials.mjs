// What hunting does to the nerves (A48, A87): how much strain one fight and one hour of hunting bring, how long a hunt goes on
// until the first break, and what share of the time is spent resting. Nobody grows here, so that an hour is like the next one.
// node --import tsx scripts/stress-trials.mjs [hours per cell] [ground id part…]     default 12
// CASES=lv2,lv5,lv5:3   hunters (`:n` = with companions)   SET='{"concentration":{"perSecond":0.1}}'   tried out in BALANCE.psyche
// SEED=8   other dice   RULES=hunt-3   as hunts went before every fight was a strain of its own
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS, getItem, gearLevel, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, simulateHunting, stressOf } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const hours = Number(process.argv[2] ?? 12), wanted = process.argv.slice(3), HOUR = 3600 / BALANCE.hunting.boutSeconds, G = BALANCE.gear;
for (const [part, set] of Object.entries(JSON.parse(process.env.SET ?? '{}'))) typeof set === 'object' ? Object.assign(BALANCE.psyche[part], set) : (BALANCE.psyche[part] = set);
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => NPC_ADVENTURERS.find((n) => n.id === id));
const extra = JSON.parse(process.env.POLICY ?? '{}');
const hunter = (level, floor) => liveState({ level, prof: Math.min(400, 24 * level), potions: 5, weapon: shopWeapon('oneHandedSword', level < 3 ? 1 : Math.min(floor, 5)).id, armorDef: level < 3 ? 0 : G.firstArmor + G.armorPerFloor * (floor - 1) });
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);

function run(area, level, size, seed) {
  const fresh = () => ({ ...hunter(level, area.floor), ...(process.env.RULES && { combatRules: process.env.RULES }), ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1).map((n) => structuredClone(npcAlly(n))) } }) });
  let state = fresh(), rng = seed * 104729, first = null, since = 0;
  const maxHp = state.maxHp, sum = { fights: 0, hunted: 0, field: 0, strain: 0, xp: 0, col: 0, breaks: 0, home: 0, dead: 0, firsts: [], shocks: 0 };
  for (let i = 0; i < hours * HOUR; i++) {
    const r = simulateHunting(state, area, { ...STARTING_POLICY, ...extra }, 1, rng), c = r.camp;
    rng = r.rngState; since++;
    sum.fights += total(r.kills); sum.hunted += c.hunted; sum.field++; sum.strain += r.psyche.stressGained; sum.breaks += c.breaks;
    sum.shocks += total(r.psyche.shocks); sum.xp += r.xpGained; sum.col += r.col + Object.entries(r.drops).reduce((a, [id, k]) => a + k * getItem(id).sell, 0);
    if ((c.breaks || r.stopReason === 'limit') && first === null) { first = since; sum.firsts.push(since / HOUR * 60); }
    if (r.outcome !== 'continue') { if (r.outcome === 'dead') sum.dead++; else sum.home++; state = fresh(); first = null; since = 0; continue; }
    state = { ...r.state, level, xp: 0, maxHp, potions: 5, weaponDurability: 100 };
  }
  return sum;
}
const cases = (process.env.CASES ?? 'lv2,lv5,lv8,lv5:3,lv8:6').split(',').map((c) => { const [l, n = '1'] = c.slice(2).split(':'); return [Number(l), Number(n)]; });
const f = (v, w = 6, d = 1) => (v === undefined || Number.isNaN(v) ? '–' : v.toFixed(d)).padStart(w);
console.log('ground                who   | kills/h  strain/kill  strain/h hunted  shocks/h | first break min | hunting % of field | breaks/h  xp/h  col/h | dead home');
for (const area of Object.values(HUNTING_AREAS).filter((a) => (wanted.length ? wanted.some((w) => a.id.includes(w)) : a.floor === 1))) for (const [level, size] of cases) {
  const s = run(area, level, size, Number(process.env.SEED ?? 7)), h = s.hunted / HOUR, all = s.field / HOUR, firsts = s.firsts.sort((a, b) => a - b);
  console.log(`${area.id.padEnd(21)} lv${level}×${size} | ${f(s.fights / h)}    ${f(s.strain / s.fights, 6, 2)}        ${f(s.strain / h)}         ${f(s.shocks / h)}   | ${f(firsts[Math.floor(firsts.length / 2)], 6, 0)}          | ${f(100 * s.hunted / s.field, 5, 0)}              | ${f(s.breaks / all, 5, 2)}  ${f(s.xp / all, 6, 0)} ${f(s.col / all, 6, 0)} | ${s.dead} ${s.home}`);
}
