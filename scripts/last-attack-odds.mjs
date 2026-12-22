// How often a player who goes for the Last Attack (A38) lands it, and what it costs. Runs a captured raid (raid-live-init)
// until just before the last stretch, then plays only the ending many times over with other dice, with and without the choice.
// Usage: node --import tsx scripts/last-attack-odds.mjs <captured.json> <seed> <endings=10> [who=all|<unit id>]
import { readFileSync, writeFileSync } from 'node:fs';
import { BALANCE } from '@aincrad/game-data';
import { initCombat, stepCombat } from '@aincrad/game-engine';
const [file, seed, endings = '10', who = 'all'] = process.argv.slice(2);
// with SAVE=<file> the state before the last stretch is kept there; given that file instead of a raid, only the endings are played
const given = JSON.parse(readFileSync(file, 'utf8')), raw = given.init;
const START = BALANCE.combat.calibration.lastAttack.below + 0.005;
const init = { ...raw, seed: +seed, crystalRevision: 2 };
const s = given.state ?? initCombat(init);
const boss = s.units.find((u) => u.monsterId === 'koboldLord');
// the choice is noted from the start (it remembers its own blows), and only then switched off for the comparison
const chosen = s.units.filter((u) => u.kind === 'player' && (who === 'all' || u.id === who));
for (const u of chosen) u.seeksLast = true;
while (s.tick < init.maxTicks && !s.outcome && boss.hp > boss.maxHp * START) stepCombat(init, s, [], s.tick + 20);
if (s.outcome || boss.hp > boss.maxHp * START) { console.log(file.split(/[\\/]/).pop(), `s${seed}`, 'never came to the last stretch', s.outcome ?? 'time'); process.exit(0); }
if (process.env.SAVE) { writeFileSync(process.env.SAVE, JSON.stringify({ init, state: s })); process.exit(0); }
const from = structuredClone(s);
const alive = chosen.filter((u) => u.state === 'active').length;
for (const seeks of [false, true]) {
  let won = 0, player = 0, downs = 0;
  for (let i = 0; i < +endings; i++) {
    const e = structuredClone(from);
    e.rng = (from.rng + 7919 * (i + 1)) >>> 0;
    for (const u of e.units) if (u.seeksLast && !seeks) delete u.seeksLast;
    const down = () => e.units.filter((u) => u.kind === 'player' && u.state === 'down').length, before = down();
    while (e.tick < init.maxTicks && !e.outcome) stepCombat(init, e, [], e.tick + 200);
    downs += down() - before;
    if (e.outcome !== 'won') continue;
    won++;
    const by = e.units.find((u) => u.id === e.units.find((x) => x.id === boss.id).lastHitBy);
    if (chosen.some((u) => u.id === by.id)) player++;
  }
  console.log(file.split(/[\\/]/).pop(), `s${seed}`, seeks ? 'going for it' : 'as usual    ', `${alive} still in, won ${won}/${endings}, landed by them ${player}/${won}, fallen in the ending ${downs}`);
}
