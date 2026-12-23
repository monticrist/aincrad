// Combat loop audit (hunting engine): solo and party hunting. Same questions as combat-loop-audit.mjs, answered from
// the bout trace: how each hunter's time is split, basic vs Sword Skill, how impacts are spaced, how often Switch happens.
// The hunting engine has no battlefield positions (formation slots only), so movement is not measurable here.
// Everybody fights by the server's rules (`liveState`), on the real west field with its mixed groups.
// Usage: node --import tsx scripts/hunting-loop-audit.mjs [trials]
import { NPC_ADVENTURERS, BALANCE, HUNTING_AREAS } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, npcAlly, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const N = Number(process.argv[2] ?? 300);
const field = { ...HUNTING_AREAS['f1-west-field'], encounterChance: 1 };
const team = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2', 'npc-support-2']
  .map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
BALANCE.hunting.followUpMax = 0;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function run(size) {
  const acts = { skill: 0, basic: 0, wait: 0 }, ms = { skill: 0, basic: 0, wait: 0 };
  let switches = 0, fightMs = 0, hunters = 0, skillImpacts = 0, burst = 0;
  const gaps = [], skillGaps = [];
  for (let i = 1; i <= N; i++) {
    const s = liveState({ attrs: startingAttributes('oneHandedSword', new Rng(i * 937)) });
    if (size > 1) s.party = { role: 'striker', allies: team.slice(0, size - 1) };
    const r = simulateHunting(s, field, DEFAULT_POLICY, 1, i * 15485863, { traceBouts: 1 });
    const b = r.trace[0];
    if (!b?.dur) continue;
    fightMs += b.dur;
    hunters += 1 + (b.party?.length ?? 0);
    const imp = [];
    for (const e of b.ev) {
      if (e.k === 'act') { acts[e.a]++; ms[e.a] += e.d; }
      if (e.k === 'switch' && !e.cover) switches++;
      if ((e.k === 'hit' || e.k === 'ally') && e.dmg > 0) imp.push({ t: e.t, who: e.k === 'hit' ? 0 : e.i, ss: e.ss });
    }
    imp.sort((a, b2) => a.t - b2.t);
    for (let k = 1; k < imp.length; k++) gaps.push(imp[k].t - imp[k - 1].t);
    const sk = [...new Map(imp.filter((x) => x.ss).map((x) => [`${x.who}@${x.ss}`, x])).values()].sort((a, b2) => a.t - b2.t);
    skillImpacts += sk.length;
    for (let k = 0; k < sk.length; k++) {
      if (sk.some((y) => y.who !== sk[k].who && Math.abs(y.t - sk[k].t) <= 200)) burst++;
      if (k) skillGaps.push(sk[k].t - sk[k - 1].t);
    }
  }
  const huntMs = fightMs * hunters / N; // not exact per hunter; time shares below use committed ms over hunter-time
  const total = ms.skill + ms.basic + ms.wait;
  console.log(`\n## hunting party of ${size}  (${N} encounters, mean fight ${(fightMs / N / 1000).toFixed(1)} s)`);
  console.log(`committed time %: skill ${(100 * ms.skill / total).toFixed(1)} | basic ${(100 * ms.basic / total).toFixed(1)} | wait ${(100 * ms.wait / total).toFixed(1)}`);
  console.log(`basic:skill ${(acts.basic / Math.max(1, acts.skill)).toFixed(2)} (${acts.basic}/${acts.skill}) | offensive switch per encounter ${(switches / N).toFixed(2)}`);
  console.log(`impact gap ms median ${median(gaps)} | skill impact gap median ${median(skillGaps)} | skill impacts within 200 ms of another hunter's ${(100 * burst / Math.max(1, skillImpacts)).toFixed(1)}%`);
  void huntMs;
}
for (const n of [1, 3, 6]) run(n);
