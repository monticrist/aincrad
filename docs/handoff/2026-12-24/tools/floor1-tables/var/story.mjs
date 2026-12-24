// What a floor's stories take and give (A46, A47): the hunter each of them is meant for plays it through, every fork of it,
// with the walks between towns and grounds. Whoever comes home hurt goes out again; whoever dies is counted and replaced.
// All of it by the rules the server gives every new hunt (startActivity, combat-1.4).
// node --import tsx scripts/story-trials.mjs [lives per row] [story id part…]
// SIZES=1,3   alone, and with companions (n in all)    LEVEL=+1   above the level a story is meant for    SCOUT=1   search by looking
// DUEL=400    instead: how that many single meetings with each named monster end, at first sight and with all of it known
// PACK=5,0    potions and teleport crystals taken along    POLICY='{"restAt":60}'   added to the starting policy
// ERRANDS=5:1,5:3,8:6 [hours per row] [ground id part…]   instead: what errands (A49) come to for hunters of those levels, so many
// in all, who just hunt on: how long a lot takes on each ground, and what being repaid adds to everything the hour brings
import { BALANCE, ERRANDS, HUNTING_AREAS, NPC_ADVENTURERS, QUESTS, getItem, getMonster, shopWeapon } from '@aincrad/game-data';
import { GUARD_RULES_VERSION, Rng, STARTING_POLICY, applyGrowth, characterFeatures, generateGrowthOptions, maxHpFor, startingAttributes, beginQuest, boutsTo, boutsToGround, cellFragment, goalOf, leadsTo, npcAlly, openStep, passTime, questStep, setOut, simulateHunting,
  stressOf, throughHunt, townFragment, townRoutes, turnTo } from '@aincrad/game-engine';
import { makeState } from './packages/game-engine/test/hunting-helpers.ts';

const lives = Number(process.argv[2] ?? 60), wanted = process.argv.slice(3);
const sizes = (process.env.SIZES ?? '1,3').split(',').map(Number), above = Number(process.env.LEVEL ?? 0), duel = Number(process.env.DUEL ?? 0);
const [potions, crystals] = (process.env.PACK ?? '5,0').split(',').map(Number), extra = JSON.parse(process.env.POLICY ?? '{}');
const H = BALANCE.hunting, G = BALANCE.gear, BOUT = H.boutSeconds * 1000, MIN = 60_000, PER_HOUR = 3600 / H.boutSeconds;
/** what one has of a weapon skill by a level, as endurance-trials has it */
const PROF = [0, 0, 30, 60, 90, 120, 145, 170, 200, 230, 260];
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const known = (floor) => Object.fromEntries([...new Set(Object.values(HUNTING_AREAS).filter((a) => a.floor === floor).flatMap((a) => a.roads.map((r) => r.town)))].map((t) => [townFragment(t), 'verified']));
/** whoever sets out, fighting by the rules the server gives every new hunt (startActivity): without them a hunt runs on older ones */
/** GROWN=1: somebody else every life, as the server makes them: a start of their own, one of three growth packages taken at random a level, two innate traits */
let born = 0;
const person = (level) => {
  const rng = new Rng(++born * 7919);
  let attributes = startingAttributes('oneHandedSword', rng);
  for (let l = 2; l <= level; l++) attributes = applyGrowth(attributes, rng.pick(generateGrowthOptions(rng)));
  const maxHp = maxHpFor(level, attributes);
  return { attributes, hp: maxHp, maxHp, features: characterFeatures(born) };
};
const hunter = (level, size, floor) => ({
  ...makeState({ level, prof: PROF[Math.min(level, 10)], potions: level < 2 ? Math.min(3, potions) : potions, crystals,
    ...(level >= 3 && { armorDef: G.firstArmor }), ...(level >= 5 && { weapon: shopWeapon('oneHandedSword', 1).id }) }),
  ...(process.env.GROWN && person(level)),
  combatRules: GUARD_RULES_VERSION, knowledge: known(floor), knowledgeCounts: {},
  ...(size > 1 && { party: { role: 'striker', leader: true, allies: structuredClone(TEAM.slice(0, size - 1)) } }),
});
const routes = (floor, here) => townRoutes(floor, here, () => true, () => true);
/** bouts from the middle of a ground to any town */
const homeTo = (area, town) => boutsTo(area, town) ?? Math.min(...area.roads.map((r) => r.bouts + (routes(area.floor, r.town).get(town)?.bouts ?? Infinity)));
/** where a material comes from: the least dangerous ground on which a kill in twenty or more brings it (null: it is caught or made) */
const RISK = ['safeZone', 'low', 'uncertain', 'high', 'immediate'], share = (a, itemId) => a.spawns.reduce((n, s) => n + s.weight * (getMonster(s.monsterId).drops.find((d) => d.itemId === itemId)?.chance ?? 0), 0);
const meanLevel = (a) => a.spawns.reduce((n, s) => n + s.weight * getMonster(s.monsterId).level, 0);
const source = (itemId, floor) => Object.values(HUNTING_AREAS).filter((a) => a.floor === floor && share(a, itemId) >= 0.05)
  .sort((a, b) => RISK.indexOf(a.risk) - RISK.indexOf(b.risk) || meanLevel(a) - meanLevel(b))[0] ?? null;
const sold = (drops) => Object.entries(drops).reduce((n, [id, k]) => n + k * getItem(id).sell, 0);
/** the state after a bout, with the companions as the bout left them */
const after = (r, state) => ({ ...r.state, ...(state.party && { party: { ...state.party, allies: state.party.allies.map((a) => ({ ...a, hp: r.allyHp[a.key] ?? a.hp,
  ...(a.mind && { mind: { ...a.mind, stress: r.allyStress[a.key] ?? a.mind.stress } }) })) } }) });
const rested = (s, fresh) => ({ ...s, hp: s.maxHp, potions: fresh.potions, crystals: fresh.crystals, phase: 'hunting', returnLeft: 0, walk: undefined, camp: undefined, weaponDurability: 100, hotMs: 0, allyRecovery: undefined,
  familiarity: { ...s.familiarity, psyche: { stress: Math.max(0, stressOf(s.familiarity.psyche) - 24) } }, ...(s.party && { party: { ...s.party, allies: structuredClone(fresh.party.allies) } }) });

/** every way through a story: what is chosen at each fork */
function ways(q, stepId = q.steps[0].id, chosen = {}) {
  const step = questStep(q, stepId), via = step.branches?.map((b) => b.id) ?? [undefined];
  return via.flatMap((c) => {
    const next = leadsTo(q, stepId, c), now = c ? { ...chosen, [stepId]: c } : chosen;
    return next && 'step' in next ? ways(q, next.step, now) : [{ chosen: now, ending: next?.ending ?? null }];
  });
}

function live(q, way, level, size, seed) {
  const fresh = hunter(level, size, q.floor), sum = { field: 0, road: 0, wait: 0, xp: 0, col: 0, dead: 0, homes: 0, steps: {}, gather: 0, lost: 0 };
  let state = fresh, rng = seed * 104729, now = 0, run = beginQuest(q, 0);
  /** a town, or the ground one stands on */
  let at = { town: q.giver?.town ?? q.lead?.town ?? null, area: q.giver || q.lead?.town ? null : HUNTING_AREAS[q.lead?.map?.areaId] ?? null };
  at.town ??= at.area ? null : HUNTING_AREAS[q.lead?.map?.areaId ?? 'f1-west-field'].roads[0].town;
  const cells = q.lead?.map ? { [q.lead.map.areaId]: q.lead.map.cells } : {};
  for (const [id, n] of Object.entries(cells)) for (let i = 0; i < n; i++) state = { ...state, knowledge: { ...state.knowledge, [cellFragment(id, i % 8, Math.floor(i / 8))]: 'observed' } };
  const walk = (bouts) => { sum.road += bouts; now += bouts * BOUT; };
  const goto = (town) => { walk(at.area ? homeTo(at.area, town) : at.town === town ? 0 : routes(q.floor, at.town).get(town).bouts); if (at.area) state = rested(state, fresh); at = { town, area: null }; };
  /** hunts on `area` until `done(result)` says so */
  const hunt = (area, scouting, done) => {
    const policy = { ...STARTING_POLICY, ...(scouting && { engage: 'scout', scoutFocus: 'mixed' }), ...extra };
    const leave = () => { walk(at.area === area ? 0 : at.area ? homeTo(at.area, area.roads[0].town) + boutsToGround(area, area.roads[0].town, routes(q.floor, area.roads[0].town)) : boutsToGround(area, at.town, routes(q.floor, at.town))); at = { town: null, area }; };
    leave();
    for (let guard = 0; guard < 60 * PER_HOUR; guard++) {
      const goal = goalOf(q, run), r = simulateHunting({ ...state, quarry: goal?.kind === 'quarry' && goal.areaId === area.id ? [goal.monsterId] : undefined, spare: goal?.spare && goal.areaId === area.id ? [goal.spare] : undefined }, area, policy, 1, rng, { deeds: true });
      rng = r.rngState; now += BOUT;
      if (r.state.phase === 'hunting') sum.field++; else sum.road++;
      sum.xp += r.xpGained; sum.col += r.col + sold(r.drops);
      const end = done(r, scouting);
      state = after(r, state);
      if (r.outcome === 'dead') { sum.dead++; state = { ...hunter(level, size, q.floor), knowledge: state.knowledge, knowledgeCounts: state.knowledgeCounts }; }
      else if (r.outcome !== 'continue') { sum.homes++; state = rested(state, fresh); }
      if (r.outcome !== 'continue') { at = { town: r.arrivedAt ?? area.roads[0].town, area: null }; if (!end) leave(); }
      if (end) return;
    }
    throw new Error(`${q.id} ${run.step}: not done after 60 hours`);
  };
  for (let guard = 0; guard < 40; guard++) {
    const step = questStep(q, run.step), goal = goalOf(q, run), began = now, id = run.step;
    let next = null;
    if (goal?.kind === 'wait') { sum.wait += goal.minutes * MIN / BOUT; now += goal.minutes * MIN; run = passTime(q, run, (a) => cells[a] ?? 0, now); }
    else if (goal) hunt(HUNTING_AREAS[goal.areaId], process.env.SCOUT === '1' && goal.kind === 'search', (r, scouting) => {
      const areaId = goal.areaId, mapped = cells[areaId] ?? 0;
      run = throughHunt(q, run, { areaId, deeds: r.deeds, from: now - BOUT, boutMs: BOUT, until: now, scouting, cells: { ...cells } });
      cells[areaId] = mapped + r.deeds.reduce((n, d) => n + (d.cells ?? 0), 0);
      return run.step !== id;
    });
    else {
      const ask = step.requirement, from = ask?.kind === 'deliver' ? source(ask.itemId, q.floor) : null;
      if (from) { // counted apart: most of it lies in the bag already when one hears of the story
        const { field, road, xp, col, dead, homes } = sum;
        let have = 0;
        hunt(from, false, (r) => (have += r.drops[ask.itemId] ?? 0) >= ask.quantity);
        Object.assign(sum, { gather: sum.gather + sum.field - field, lost: sum.lost + sum.dead - dead, field, road, xp, col, dead, homes });
        now = began; at = { town: ask.town ?? at.town, area: null }; state = rested(state, fresh);
      }
      if (ask?.town) goto(ask.town);
      next = leadsTo(q, id, way.chosen[id]);
    }
    sum.steps[id] = (now - began) / MIN;
    if (!next) continue; // the goal has opened the next step by itself
    if ('ending' in next) return { ...sum, ending: next.ending };
    run = openStep(run, next.step, now);
  }
  throw new Error(`${q.id}: never ends`);
}

/** one meeting with a named monster, by a hunter who has rested as the starting policy has it */
function meet(goal, level, size, seed, told) {
  const area = HUNTING_AREAS[goal.areaId], mon = getMonster(goal.monsterId), fresh = hunter(level, size, area.floor);
  const lore = !told ? {} : Object.fromEntries([mon.id, ...area.spawns.map((s) => s.monsterId), ...(mon.named.company ? [mon.named.company] : [])].flatMap((id) =>
    ['sighted', 'attack', 'interval', 'defense', ...(getMonster(id).abilities ?? []).map((a) => `ability:${a.id}`)].map((f) => [`monster:${id}:${f}`, 'verified'])));
  let state = { ...fresh, knowledge: { ...fresh.knowledge, ...lore }, hp: Math.round(fresh.maxHp * (0.8 + 0.2 * ((seed * 0.618) % 1))), quarry: [mon.id] }, rng = seed * 7919;
  for (let i = 0; i < 40; i++) {
    const r = simulateHunting(state, area, { ...STARTING_POLICY, ...extra }, 1, rng, { traceBouts: 1 });
    rng = r.rngState;
    if (r.trace.some((b) => b.ev.some((e) => e.k === 'enc' && e.mon === mon.id))) {
      const lost = 100 * (1 - r.minHpFraction);
      return { won: +!!r.kills[mon.id], dead: +(r.outcome === 'dead'), crystal: +(r.outcome === 'escaped'), lost, potions: r.potionsUsed };
    }
    state = { ...after(r, state), hp: fresh.maxHp };
  }
  return null;
}

/**
 * What an hour on a ground brings the same hunter over and over, the roads from the town nearest to it included. Rested in the
 * field as the starting policy has it, one comes home when hurt, and after four hours to empty the pack (as ground-trials has it).
 * Settled every five minutes, as a party is while its player is away.
 */
function haul(area, level, size, hours) {
  const fresh = hunter(level, size, area.floor), home = area.roads.reduce((a, b) => (b.bouts < a.bouts ? b : a)).town, sum = { col: 0, dead: 0, drops: {} };
  const leave = (town) => { const bouts = boutsToGround(area, town, routes(area.floor, town)); return bouts > 0 ? { ...fresh, phase: 'approach', walk: setOut(town, bouts) } : fresh; };
  let state = leave(home), rng = 1, out = 0;
  for (let used = 0; used < hours * PER_HOUR;) {
    const r = simulateHunting(state, area, { ...STARTING_POLICY, ...extra }, 20, rng);
    rng = r.rngState; used += r.boutsUsed; out += r.boutsUsed; sum.col += r.col;
    for (const [id, k] of Object.entries(r.drops)) sum.drops[id] = (sum.drops[id] ?? 0) + k;
    if (r.outcome !== 'continue') { sum.dead += +(r.outcome === 'dead'); out = 0; state = leave(r.arrivedAt ?? home); continue; }
    // the ground is measured, not what a long hunt teaches
    state = { ...after(r, state), level, xp: 0, maxHp: fresh.maxHp, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill, weaponDurability: 100,
      familiarity: { patterns: {}, weapons: {}, psyche: r.state.familiarity.psyche }, ...(out >= 4 * PER_HOUR && r.state.phase === 'hunting' && { ...turnTo(area, home, r.state), camp: undefined }) };
  }
  return { col: sum.col / hours, sold: sold(sum.drops) / hours, dead: 100 * sum.dead / hours, drops: Object.fromEntries(Object.entries(sum.drops).map(([id, k]) => [id, k / hours])) };
}
/** what a lot is worth to whoever makes use of it: what the shop sells at its price, meals at what the shop pays for them */
const repaid = ({ col = 0, items = {} }) => Object.entries(items).reduce((v, [id, k]) => v + k * (getItem(id).buy ?? getItem(id).sell), col);

const n = (v, d = 0) => v.toFixed(d).padStart(5), mean = (rows, f) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
const mid = (rows, f, p = 0.5) => rows.map(f).sort((a, b) => a - b)[Math.floor(rows.length * p)];
const stories = QUESTS.filter((q) => q.endings && (!wanted.length || wanted.some((w) => q.id.includes(w))));
if (process.env.ERRANDS) {
  const cases = process.env.ERRANDS.split(',').map((c) => c.split(':').map(Number));
  console.log(`${lives} hours a row, potions ${potions}. Hours a lot takes; Col an hour: from kills + everything sold = in all, and what errands add to it; deaths per 100 h`);
  for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && (!wanted.length || wanted.some((w) => a.id.includes(w))))) {
    for (const [level, size = 1] of cases) {
      const h = haul(area, level, size, lives), lots = ERRANDS.map((e) => ({ e, perHour: Math.min(...Object.entries(e.wants).map(([id, k]) => (h.drops[id] ?? 0) / k)) })).filter((l) => l.perHour > 0);
      const more = lots.reduce((v, { e, perHour }) => v + perHour * (repaid(e.gives) - sold(e.wants)), 0), all = h.col + h.sold;
      console.log(`${area.id.slice(3).padEnd(21)} lv${level}×${size} | col${n(h.col)} + ${n(h.sold)} = ${n(all)}  errands +${n(more, 1)} (${n(100 * more / all, 1)}%) | dead${n(h.dead, 1)} | ${lots.map(({ e, perHour }) => `${e.id.slice(3)} ${(1 / perHour).toFixed(1)}h`).join(' · ')}`);
    }
  }
  if (!wanted.length) for (const e of ERRANDS) console.log(`${e.id.slice(3).padEnd(10)} ${Object.entries(e.wants).map(([id, k]) => `${k} ${id}`).join(' + ').padEnd(16)} sold${n(sold(e.wants))}  repaid${n(repaid(e.gives))}  ×${(repaid(e.gives) / sold(e.wants)).toFixed(2)}`);
} else if (duel) {
  BALANCE.quest.quarryChance = 1;
  console.log(`${duel} meetings a row, potions ${potions}, crystals ${crystals}: % won, died, left by crystal, got away; HP lost at the worst, potions drunk`);
  for (const q of stories) for (const goal of new Map(q.steps.filter((s) => s.requirement?.kind === 'quarry').map((s) => [s.requirement.monsterId, s.requirement])).values()) {
    for (const size of sizes) for (const level of [q.level + above, q.level + above + 1, q.level + above + 2]) for (const told of [false, true]) {
      const rows = Array.from({ length: duel }, (_, i) => meet(goal, level, size, i + 1, told)).filter(Boolean), s = (k) => mean(rows, (r) => r[k]);
      console.log(`${goal.monsterId.padEnd(12)} lv${level}×${size} ${told ? 'known  ' : 'unknown'} | won${n(100 * s('won'))}  died${n(100 * s('dead'), 1)}  crystal${n(100 * s('crystal'))}  away${n(100 * (1 - s('won') - s('dead') - s('crystal')))} | HP −${n(s('lost'))}%  potions${n(s('potions'), 1)}`);
    }
  }
} else {
  console.log(`${lives} times a row, potions ${potions}, crystals ${crystals}${Object.keys(extra).length ? `, policy +${JSON.stringify(extra)}` : ''}${process.env.SCOUT === '1' ? ', searching by looking' : ''}. Minutes are medians (90 %); a share is the reward against what the same hours of hunting brought.`);
  for (const q of stories) for (const way of ways(q)) for (const size of sizes) {
    const level = (q.level ?? 1) + above, rows = Array.from({ length: lives }, (_, i) => live(q, way, level, size, i + 1));
    const reward = q.endings.find((e) => e.id === way.ending)?.reward ?? {}, xp = mean(rows, (r) => r.xp), col = mean(rows, (r) => r.col), out = (r) => (r.field + r.road) * H.boutSeconds / 60;
    const steps = Object.keys(rows[0].steps).map((id) => `${id} ${mid(rows, (r) => r.steps[id] ?? 0).toFixed(0)}`).join(' · ');
    console.log(`${q.id.slice(3).padEnd(11)} ${Object.values(way.chosen).join('+').padEnd(6) || '-'} → ${(way.ending ?? '-').padEnd(8)} lv${level}×${size} | out${n(mid(rows, out))} (${n(mid(rows, out, 0.9))}) road${n(mean(rows, (r) => r.road) * H.boutSeconds / 60)} wait${n(mean(rows, (r) => r.wait) * H.boutSeconds / 60)}`
      + ` gather${n(mid(rows, (r) => r.gather) * H.boutSeconds / 60)} (died${n(100 * mean(rows, (r) => +(r.lost > 0)))}%) | died${n(100 * mean(rows, (r) => +(r.dead > 0)))}%  homes${n(mean(rows, (r) => r.homes), 1)} | xp${n(xp)} + ${n(reward.xp ?? 0)} (${n(100 * (reward.xp ?? 0) / xp)}%)  col${n(col)} + ${n(reward.col ?? 0)} (${n(100 * (reward.col ?? 0) / col)}%) | ${steps}`);
  }
}
