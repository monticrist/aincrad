// How meetings with the great beasts of the field (A76) end, for hunters in the floor's shop gear with the starting policy (as
// story-trials' DUEL has it, by the server's rules). One wound is one meeting won.
// node --import tsx scripts/beast-trials.mjs [meetings per row] [monster id part…]
// SIZES=1,3,6   so many in all, companions of the floor with them (3,6)     LEVELS=6,8   levels instead of the usual ones
// HP=1.5 ATK=1.2   the beast so many times as strong as it is written down
// KNOWN=1       with everything about it known already                      POLICY='{"disengageAt":30}'   added to the starting policy
import { BALANCE, FIELD_BEASTS, HUNTING_AREAS, NPC_ADVENTURERS, armorTier, getMonster, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, simulateHunting, townFragment } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const times = Number(process.argv[2] ?? 200), wanted = process.argv.slice(3), sizes = (process.env.SIZES ?? '3,6').split(',').map(Number);
const levelsFor = (floor) => process.env.LEVELS?.split(',').map(Number) ?? [[], [5, 7], [8, 10]][floor];
const extra = JSON.parse(process.env.POLICY ?? '{}'), PROF = [0, 0, 30, 60, 90, 120, 145, 170, 200, 230, 260, 290, 320];
const team = (floor) => NPC_ADVENTURERS.filter((n) => n.floor === floor);
BALANCE.quest.quarryChance = 1;
BALANCE.world.beast.least = 1;
const [hp, atk] = [process.env.HP, process.env.ATK].map((v) => Number(v ?? 1));
for (const b of FIELD_BEASTS) for (const { monsterId } of b.stages) { const m = getMonster(monsterId); m.hp *= hp; m.atk *= atk; }
const mean = (rows, f) => rows.reduce((a, r) => a + f(r), 0) / rows.length, n = (v, d = 0) => v.toFixed(d).padStart(5);

function meet(beast, id, level, size, seed) {
  const area = HUNTING_AREAS[beast.grounds[seed % beast.grounds.length]], floor = beast.floor, mon = getMonster(id), folk = team(floor);
  const allies = Array.from({ length: size - 1 }, (_, i) => npcAlly(folk[(seed * 5 + i * 3) % folk.length])).filter((a, i, all) => all.findIndex((b) => b.key === a.key) === i);
  const lore = process.env.KNOWN === '1' ? Object.fromEntries(['sighted', 'attack', 'interval', 'defense', ...mon.abilities.map((a) => `ability:${a.id}`)].map((f) => [`monster:${id}:${f}`, 'verified'])) : {};
  const fresh = liveState({ level, prof: PROF[level], potions: 5, crystals: 0, armorDef: armorTier(floor), weapon: shopWeapon('oneHandedSword', floor).id });
  let state = { ...fresh, knowledge: { ...Object.fromEntries(area.roads.map((r) => [townFragment(r.town), 'verified'])), ...lore }, knowledgeCounts: {}, quarry: [id],
    ...(size > 1 && { party: { role: 'striker', leader: true, allies } }) }, rng = seed * 7919;
  for (let i = 0; i < 40; i++) {
    const r = simulateHunting(state, area, { ...STARTING_POLICY, ...extra }, 1, rng, { traceBouts: 1 });
    rng = r.rngState;
    if (r.met) {
      const ev = r.trace.flatMap((b) => b.ev), last = [...ev].reverse().find((e) => e.m !== undefined);
      return { won: +r.met[0].won, dead: +(r.outcome === 'dead'), home: +(r.outcome !== 'continue' && r.outcome !== 'dead'), left: r.met[0].won ? 0 : 100 * (last?.m ?? 1), lost: 100 * (1 - r.minHpFraction), potions: r.potionsUsed,
        secs: (ev.find((e) => e.k === 'kill')?.t ?? 0) / 1000, down: allies.length ? 100 * allies.filter((a) => (r.allyHp[a.key] ?? 1) <= 0).length / allies.length : 0 };
    }
    state = { ...r.state, hp: fresh.maxHp, quarry: [id] };
  }
  return null;
}

console.log(`${times} meetings a row${process.env.KNOWN === '1' ? ', all of it known' : ', at first sight'}: % won, died, turned home; what was left of it when it was not beaten; HP lost at the worst, potions, seconds it took, companions knocked out`);
for (const b of FIELD_BEASTS) for (const { monsterId } of b.stages) if (!wanted.length || wanted.some((w) => monsterId.includes(w))) for (const size of sizes) for (const level of levelsFor(b.floor)) {
  const rows = Array.from({ length: times }, (_, i) => meet(b, monsterId, level, size, i + 1)).filter(Boolean), s = (k) => mean(rows, (r) => r[k]), beaten = rows.filter((r) => r.won), not = rows.filter((r) => !r.won);
  console.log(`${monsterId.padEnd(18)} lv${String(level).padEnd(2)}×${size} | won${n(100 * s('won'))}  died${n(100 * s('dead'), 1)}  home${n(100 * s('home'))} | left${n(not.length ? mean(not, (r) => r.left) : 0)}% | HP −${n(s('lost'))}%  potions${n(s('potions'), 1)}  ${n(beaten.length ? mean(beaten, (r) => r.secs) : 0)} s  down${n(s('down'))}%`);
}
