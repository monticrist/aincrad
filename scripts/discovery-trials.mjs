// How long the first towns stay hidden (A44): a newcomer who knows only the gate town keeps going out to one ground until
// its next town is found, hunting or surveying. What was mapped is kept between outings, as the account keeps it. Fights go by
// the server's rules (`liveState`).
// node --import tsx scripts/discovery-trials.mjs [runs per row] [ground id part…]
import { FLOORS, HUNTING_AREAS } from '@aincrad/game-data';
import { STARTING_POLICY, boutsToGround, gateTown, setOut, simulateHunting, townFragment, townRoutes } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const runs = Number(process.argv[2] ?? 60), wanted = process.argv.slice(3);
const LIMIT = 3 * 240; // three hours
const FLOOR = 1, gate = gateTown(FLOOR), nameOf = Object.fromEntries(FLOORS[FLOOR].towns.map((t) => [t.id, t.nameKo]));
const modes = { 사냥: STARTING_POLICY, 정보수집: { ...STARTING_POLICY, engage: 'scout', scoutFocus: 'area' } };
const mid = (a, q = 0.5) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : NaN;

for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === FLOOR && a.roads.length > 1 && (!wanted.length || wanted.some((w) => a.id.includes(w))))) {
  console.log(`${area.nameKo}  (${area.roads.map((r) => `${nameOf[r.town]} ${r.bouts}${r.cells ? `@${r.cells}칸` : ''}`).join(', ')})`);
  for (const [mode, policy] of Object.entries(modes)) for (const level of [1, 3]) {
    const found = {}, deaths = [], cellsAt = [];
    for (let run = 1; run <= runs; run++) {
      let rng = run * 7919, knowledge = {}, counts = {}, dead = 0;
      const seen = {}, fresh = () => ({ ...liveState({ level, prof: level * 20, armorDef: level > 1 ? 4 : 1, potions: 3 }), knowledge, knowledgeCounts: counts });
      const knows = (t) => t === gate || !!knowledge[townFragment(t)];
      const leave = (here) => {
        const walk = boutsToGround(area, here, townRoutes(FLOOR, here, knows, () => true));
        return walk > 0 ? { ...fresh(), phase: 'approach', walk: setOut(here, walk) } : fresh();
      };
      let state = leave(gate);
      for (let bout = 1; bout <= LIMIT; bout++) {
        const r = simulateHunting(state, area, policy, 1, rng);
        rng = r.rngState;
        ({ knowledge, knowledgeCounts: counts } = r.state);
        for (const t of r.townsFound) seen[t.id] ??= bout / 4;
        if (r.outcome === 'dead') dead++;
        state = r.outcome === 'continue' ? r.state : leave(r.outcome === 'dead' ? gate : r.arrivedAt);
        if (area.roads.every((x) => x.town === gate || seen[x.town])) break;
      }
      for (const [t, m] of Object.entries(seen)) (found[t] ??= []).push(m);
      deaths.push(dead);
      cellsAt.push(Object.keys(knowledge).filter((k) => /^map:.*\d+\.\d+$/.test(k)).length);
    }
    const line = area.roads.filter((r) => r.town !== gate).map((r) => {
      const at = found[r.town] ?? [];
      return `${nameOf[r.town]} ${mid(at).toFixed(0)}분 (90%: ${mid(at, 0.9).toFixed(0)}분${at.length < runs ? `, ${runs - at.length}번 못 찾음` : ''})`;
    });
    console.log(`  ${mode.padEnd(5)} lv${level}  ${line.join('  ')}  · 그동안 사망 평균 ${(deaths.reduce((a, b) => a + b, 0) / runs).toFixed(2)}`);
  }
}
