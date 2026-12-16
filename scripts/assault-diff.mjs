// combat-1.8 diagnosis: where 1.8 and 1.7 differ in a 48-player raid (damage by source, activity of strikers).
// node --import tsx scripts/assault-diff.mjs [seed] [ticks] [variants: 1.7,1.8]
import { bossRaid, PARTY6, runCombat } from '@aincrad/game-engine';
const seed = Number(process.argv[2] ?? 1);
const ticks = Number(process.argv[3] ?? 3000);
for (const rules of (process.argv[4] ?? 'combat-1.7,combat-1.8').split(',')) {
  const init = bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: 'observed', rules });
  const r = runCombat(init, [], ticks, 1);
  const boss = r.state.units.find((u) => u.monsterId === 'koboldLord');
  const allies = r.state.units.filter((u) => u.side === 'ally');
  const role = new Map(allies.map((u) => [u.id, u.role]));
  const out = { rules, bossHp: boss.hp, dmg: { skill: 0, basic: 0, other: 0 }, hits: { skill: 0, basic: 0 }, byRole: {}, takenByRole: {}, down: {}, res: {} };
  for (const e of r.events) {
    if (e.k === 'hit' && e.target === boss.id && role.has(e.u)) {
      const k = e.skill ? 'skill' : e.ability ? 'other' : 'basic';
      out.dmg[k] += e.dmg; if (k !== 'other') out.hits[k]++;
      out.byRole[role.get(e.u)] = (out.byRole[role.get(e.u)] ?? 0) + e.dmg;
      out.res[e.res] = (out.res[e.res] ?? 0) + 1;
    }
    if (e.k === 'hit' && role.has(e.target) && e.u === boss.id) out.takenByRole[role.get(e.target)] = (out.takenByRole[role.get(e.target)] ?? 0) + e.dmg;
    if (e.k === 'down' && role.has(e.u)) out.down[role.get(e.u)] = (out.down[role.get(e.u)] ?? 0) + 1;
  }
  const s = (k) => allies.reduce((n, u) => n + (u.stats[k] ?? 0), 0);
  out.stats = Object.fromEntries(['skillsUsed', 'assaultAnticipated', 'preparedBeforeWindow', 'assaultPrepared', 'assaultCommits', 'assaultCancels', 'assaultLapses', 'armedTicks', 'preMotionTicks', 'spaceWaitTicks', 'roomDenied', 'interference', 'obstructed', 'lungesBlocked', 'waitTicks', 'dodges'].map((k) => [k, s(k)]));
  const st = allies.filter((u) => u.role === 'striker');
  out.strikerConflicts = st.reduce((o, u) => { for (const [k, v] of Object.entries(u.stats.conflicts ?? {})) o[k] = (o[k] ?? 0) + v; return o; }, {});
  const merge = (k) => allies.reduce((o, u) => { for (const [x, v] of Object.entries(u.stats[k] ?? {})) o[x] = (o[x] ?? 0) + v; return o; }, {});
  out.armedHeld = merge('armedHeld');
  out.releasedBy = merge('releasedBy');
  console.log(JSON.stringify(out));
}
