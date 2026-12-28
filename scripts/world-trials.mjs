// The moving world over weeks (A55): how often the grounds of a floor stir and swarm, how towns fare, how troubles end, and what an
// hour of hunting is worth when one goes where the towns pay. Only the steps are worked out, no hunt is fought: what a ground
// gives comes from scripts/gear-trials.mjs (GEAR=1 LEVEL=6 DROPS=1, and without DROPS), and is passed on as PAY below.
// node --import tsx scripts/world-trials.mjs [weeks] [floor]
//   BOUNTY=0.2,0.5   what is paid on top where it stirs and where it swarms, instead of the rules' own
import { BALANCE, FLOORS, HUNTING_AREAS, incident } from '@aincrad/game-data';
import { groundMood, incidentThanks, nextWorldState, townMood } from '@aincrad/game-engine';

const weeks = Number(process.argv[2] ?? 12), floor = Number(process.argv[3] ?? 1), steps = weeks * 28;
const bounty = process.env.BOUNTY?.split(',').map(Number) ?? [BALANCE.world.ground.stir.bounty, BALANCE.world.ground.swarm.bounty];
/** for one hunter of level 6 in the floor's own gear, an hour: kills, Col, Col with what is left behind sold */
const PAY = {
  'f1-west-field': [125, 267, 457], 'f1-north-plain': [115, 230, 391], 'f1-east-pass': [89, 215, 418], 'f1-horunka-forest': [46, 195, 305],
  'f1-barren-terrace': [44, 200, 307], 'f1-reed-marsh': [47, 206, 360], 'f1-fallen-keep': [45, 229, 338], 'f1-mist-lake': [50, 230, 373],
  'f1-dim-mine': [33, 195, 300], 'f1-windmill-vale': [62, 233, 354], 'f1-nepent-grove': [64, 300, 480], 'f1-labyrinth-outskirts': [21, 198, 270], 'f1-labyrinth-halls': [14, 135, 185],
};
const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor).map((a) => a.id), towns = FLOORS[floor].towns.map((t) => t.id);
const pct = (n, of) => `${Math.round((100 * n) / of)}%`.padStart(4);

/** where everybody goes in a step: `n` hunters, each on a ground of its own choice */
const WAYS = {
  'nobody at all': [0, () => null],
  'one, always on the first field': [1, () => grounds[0]],
  'one, where it pays best': [1, (s) => best(s)],
  'one, helping where there is trouble': [1, (s) => (s.going[0] ? incident(s.going[0].id).areaId : best(s))],
  'thirty, a third of them helping': [30, (s, i) => (i % 3 === 0 && s.going[0] ? incident(s.going[0].id).areaId : i % 3 === 1 ? best(s) : grounds[(i * 7) % grounds.length])],
};
if (floor !== 1) for (const id of grounds) PAY[id] = [90, 480, 650];
const worth = (s, id) => { const p = PAY[id], m = groundMood(s, id); return p ? p[2] + p[1] * (m === 'swarm' ? bounty[1] : m === 'stir' ? bounty[0] : 0) : 0; };
/** nobody goes where one of four dies in a hundred hours, however well it pays */
const SAFE = Object.keys(PAY).filter((id) => id !== 'f1-nepent-grove');
const best = (s) => SAFE.reduce((a, b) => (worth(s, b) > worth(s, a) ? b : a));

for (const [name, [n, go]] of Object.entries(WAYS)) {
  const mood = { calm: 0, stir: 0, swarm: 0 }, town = { easy: 0, uneasy: 0, dire: 0 }, ends = { won: 0, lost: 0 }, seen = new Set(), mine = {};
  let last = null, state, col = 0, thanks = 0, helped = 0;
  for (let i = 0; i < steps; i++) {
    state = nextWorldState(floor, 80_000 + i, last);
    for (const id of grounds) mood[groundMood(state, id)]++;
    for (const id of towns) town[townMood(state, id)]++;
    for (const a of state.after) if (!seen.has(`${a.id}@${a.since}`)) { seen.add(`${a.id}@${a.since}`); ends[a.won ? 'won' : 'lost']++; if (a.won && mine[`${a.id}@${a.since}`]) { thanks += incidentThanks(incident(a.id), mine[`${a.id}@${a.since}`])?.col ?? 0; helped++; } }
    const kills = {};
    for (let h = 0; h < n; h++) {
      const at = go(state, h);
      // half the hours of a step out in the field
      const k = Math.round((PAY[at]?.[0] ?? 40) * 3);
      kills[at] = (kills[at] ?? 0) + k;
      if (h === 0) { col += worth(state, at) * 3; const g = state.going.find((x) => incident(x.id).areaId === at); if (g) mine[`${g.id}@${g.since}`] = (mine[`${g.id}@${g.since}`] ?? 0) + k; }
    }
    last = { state, kills, hunters: n };
  }
  const all = steps * grounds.length, tall = steps * towns.length;
  const kinds = new Set([...seen].map((k) => k.split('@')[0])).size;
  console.log(`${name}\n   grounds calm ${pct(mood.calm, all)} stir ${pct(mood.stir, all)} swarm ${pct(mood.swarm, all)} · towns easy ${pct(town.easy, tall)} uneasy ${pct(town.uneasy, tall)} dire ${pct(town.dire, tall)}`
    + ` · troubles ${(seen.size / weeks).toFixed(1)} a week (${kinds} kinds), won ${pct(ends.won, seen.size)}${n ? ` · ${Math.round(col / steps / 3)} Col/h, thanks ${Math.round(thanks / steps / 3)} Col/h (${helped})` : ''}`);
}
