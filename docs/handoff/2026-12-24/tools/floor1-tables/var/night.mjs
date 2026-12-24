// How a hunt goes while the player is away (A48): the same character hunts on for hours, learning as it goes. Whoever ends
// up in a town stays there until the player comes back, so the hunt is over; REHUNT=60 sends it out again an hour later.
// It fights by the rules the server gives every new hunt (startActivity, combat-1.4); without them a hunt runs on older ones.
// node --import tsx scripts/endurance-trials.mjs [hours per life] [lives per row] [ground id part…]
// CASES=lv2,lv5,lv5:3   hunters (`:n` = with companions, n in all)    POLICY='{"breakAt":45}'   added to the starting policy
// RESTS=40,60,90   one row for each of these rest lines    PACK=10,1   potions and teleport crystals taken along
// LIFE='{"cooking":100}'   slotted life skills    MEALS=3   carried ember skewers
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS, getItem, shopWeapon } from '@aincrad/game-data';
import { GUARD_RULES_VERSION, STARTING_POLICY, npcAlly, simulateHunting, stressOf } from '@aincrad/game-engine';
import { makeState } from './packages/game-engine/test/hunting-helpers.ts';

const [hours = 8, lives = 40] = process.argv.slice(2, 4).map(Number);
const wanted = process.argv.slice(4);
const HOUR = 3600 / BALANCE.hunting.boutSeconds, G = BALANCE.gear, pack = process.env.PACK?.split(',').map(Number);
const extra = JSON.parse(process.env.POLICY ?? '{}'), life = JSON.parse(process.env.LIFE ?? 'null'), rehunt = process.env.REHUNT === undefined ? null : Number(process.env.REHUNT) * 60 / BALANCE.hunting.boutSeconds;
const rests = (process.env.RESTS ?? '').split(',').filter(Boolean).map(Number);
const iron = (level, prof) => makeState({ level, weapon: shopWeapon('oneHandedSword', 1).id, prof, armorDef: G.firstArmor, potions: 5 });
const HUNTERS = {
  lv1: () => makeState({ level: 1, potions: 3 }), lv2: () => makeState({ level: 2, prof: 30, potions: 5 }),
  lv3: () => makeState({ level: 3, prof: 60, armorDef: G.firstArmor, potions: 5 }), lv5: () => iron(5, 120), lv7: () => iron(7, 170), lv9: () => iron(9, 230), lv12: () => iron(12, 300),
};
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const cases = (process.env.CASES ?? 'lv2,lv5,lv5:3').split(',').flatMap((c) => {
  const [hunter, size = '1'] = c.split(':');
  return (rests.length ? rests : [undefined]).map((restAt) => ({ hunter, size: Number(size), restAt }));
});
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);

function run(area, { hunter, size, restAt }, seed) {
  let state = { ...HUNTERS[hunter](), combatRules: GUARD_RULES_VERSION, ...(pack && { potions: pack[0], crystals: pack[1] ?? 0 }), knowledge: {}, knowledgeCounts: {}, pantry: process.env.MEALS ? { emberSkewer: Number(process.env.MEALS) } : {}, ...(life && { life }),
    ...(size > 1 && { party: { role: 'striker', leader: true, allies: structuredClone(TEAM.slice(0, size - 1)) } }) };
  const policy = { ...STARTING_POLICY, ...(restAt !== undefined && { restAt }), ...extra };
  let left = hours * HOUR, rng = seed * 104729;
  const sum = { hunted: 0, settled: 0, rested: 0, road: 0, town: 0, xp: 0, col: 0, kills: 0, potions: 0, homes: 0, dead: 0, peak: 0, first: null, rests: 0, breaks: 0, found: 0, meals: 0, caught: 0, rings: 0, limit: 0, crystal: 0 };
  while (left > 0) {
    const r = simulateHunting(state, area, policy, 1, rng);
    rng = r.rngState; left--;
    const c = r.camp;
    for (const k of ['hunted', 'settled', 'rested', 'rests', 'breaks', 'found']) sum[k] += c[k];
    if (r.state.phase !== 'hunting') sum.road++;
    sum.rings += c.ringsSlipped; sum.limit += +(r.stopReason === 'limit'); sum.crystal += +(r.outcome === 'escaped');
    sum.meals += total(c.eaten); sum.caught += total(c.caught); sum.kills += total(r.kills);
    sum.xp += r.xpGained; sum.potions += r.potionsUsed; sum.col += r.col + Object.entries(r.drops).reduce((a, [id, k]) => a + k * getItem(id).sell, 0);
    sum.peak = Math.max(sum.peak, stressOf(r.state.familiarity.psyche));
    if (r.outcome === 'dead') { sum.dead = 1; sum.first ??= hours * HOUR - left; return sum; }
    state = { ...r.state, ...(state.party && { party: { ...state.party, allies: state.party.allies.map((a) => ({ ...a, hp: r.allyHp[a.key] ?? a.hp, ...(a.mind && { mind: { ...a.mind, stress: r.allyStress[a.key] ?? a.mind.stress } }) })) } }) };
    if (r.outcome === 'continue') continue;
    sum.homes++; sum.first ??= hours * HOUR - left;
    if (rehunt === null) return sum;
    const rest = Math.min(left, rehunt); left -= rest; sum.town += rest;
    state.familiarity = { ...state.familiarity, psyche: { stress: Math.max(0, stressOf(state.familiarity.psyche) - 24 * rest / HOUR) } };
    state = { ...state, hp: state.maxHp, potions: 5, phase: 'hunting', returnLeft: 0, weaponDurability: 100, hotMs: 0, allyRecovery: undefined,
      ...(state.party && { party: { ...state.party, allies: state.party.allies.map((a) => ({ ...a, hp: a.maxHp })) } }) };
  }
  return sum;
}
const n = (v, d = 0) => v.toFixed(d).padStart(5);
console.log(`${hours} h away, ${lives} times a row${Object.keys(extra).length ? `; policy +${JSON.stringify(extra)}` : ''}${life ? `; life ${JSON.stringify(life)}` : ''}${pack ? `; pack ${pack}` : ''}`);
console.log(`${'ground'.padEnd(19)} hunter rest | died home(crystal,limit) after min | hunt% settle% rest% |  xp/h  col/h kills/h potions/h | per h: rests found breaks meals  fish rings | peak stress`);
for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && (!wanted.length || wanted.some((w) => a.id.includes(w))))) for (const c of cases) {
  const rows = Array.from({ length: lives }, (_, i) => run(area, c, i + 1));
  const s = (k) => rows.reduce((a, r) => a + r[k], 0), field = s('hunted') + s('settled') + s('rested'), h = (field + s('road') + s('town')) / HOUR;
  const first = rows.map((r) => r.first ?? hours * HOUR).sort((a, b) => a - b)[Math.floor(lives / 2)] / HOUR * 60;
  console.log(`#mean ${(h / lives).toFixed(2)} h, ${(s('xp') / lives).toFixed(0)} xp, ${(s('potions') / lives).toFixed(1)} potions a night`);
  console.log(`${area.id.slice(3).padEnd(19)} ${`${c.hunter}${c.size > 1 ? `×${c.size}` : ''}`.padEnd(6)} ${n(c.restAt ?? STARTING_POLICY.restAt ?? 90)}|${n(100 * s('dead') / lives)}%${n(100 * s('homes') / lives)}%(${n(100 * s('crystal') / lives)},${n(100 * s('limit') / lives)}) ${n(first)}    |${n(100 * s('hunted') / field)}%${n(100 * s('settled') / field)}%${n(100 * s('rested') / field)}% | ${n(s('xp') / h)} ${n(s('col') / h)} ${n(s('kills') / h)}   ${n(s('potions') / h, 1)}     |${n(s('rests') / h, 1)} ${n(s('found') / h, 1)} ${n(s('breaks') / h, 1)} ${n(s('meals') / h, 1)} ${n(s('caught') / h, 1)} ${n(s('rings') / h, 1)} |${n(rows.reduce((a, r) => a + r.peak, 0) / lives)}`);
}
