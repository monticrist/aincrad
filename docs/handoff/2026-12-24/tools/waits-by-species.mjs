// does the number of waits the screen offers help against a floor-1 species, by the server's rules?
// node --import tsx docs/handoff/2026-12-24/tools/waits-by-species.mjs <trials> <part> <parts>
const W = new URL('../../../../', import.meta.url).href;
const { STARTING_POLICY, Rng, simulateHunting, startingAttributes, openingWindow, swordSkillEffect } = await import(W + 'packages/game-engine/src/index.ts');
const { BALANCE, HUNTING_AREAS, SWORD_SKILLS, fieldInterval, getMonster, shopWeapon } = await import(W + 'packages/game-data/src/index.ts');
const { liveState } = await import(W + 'packages/game-engine/test/hunting-helpers.ts');
const [n, part, parts] = process.argv.slice(2).map(Number);
BALANCE.hunting.followUpMax = 0;
const slant = Object.values(SWORD_SKILLS).flat().find((x) => x.id === 'slant');
const species = [...new Set(Object.values(HUNTING_AREAS).filter((a) => a.floor === 1).flatMap((a) => a.spawns.map((s) => s.monsterId)))];
for (const monsterId of species.filter((_, i) => i % parts === part)) {
  const m = getMonster(monsterId);
  const field = { ...HUNTING_AREAS['f1-west-field'], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId, weight: 1 }] };
  const hunter = (i) => liveState({ attrs: startingAttributes('oneHandedSword', new Rng(i * 937)), level: 5, weapon: shopWeapon('oneHandedSword', 1).id, prof: 120, armorDef: BALANCE.gear.firstArmor, potions: 5 });
  const fit = openingWindow(fieldInterval(m), m.timing.windupMs, 0, swordSkillEffect(hunter(1).familiarity, slant).startupMs).waits;
  const cells = [];
  for (const k of [0, 1, 2, 3, 4]) {
    let dmg = 0, sq = 0, dur = 0, kills = 0, early = 0;
    for (let i = 1; i <= n; i++) {
      const r = simulateHunting(hunter(i), field, { ...STARTING_POLICY, chain: [...Array(k).fill('wait'), 'slant', 'basic'] }, 1, i * 15485863, { traceBouts: 1 });
      const ev = r.trace.flatMap((b) => b.ev);
      dmg += r.damageTaken; sq += r.damageTaken ** 2; dur += r.trace[0]?.dur ?? 0; kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
      const first = ev.find((e) => ['hit', 'miss', 'cut'].includes(e.k)); early += +(first?.k === 'hit' && (first.punish ?? 1) > 1);
    }
    cells.push({ k, dmg: dmg / n, ci: 1.96 * Math.sqrt(Math.max(0, sq / n - (dmg / n) ** 2) / n), dur: dur / n / 1000, kills: kills / n, early: 100 * early / n });
  }
  const best = cells.reduce((a, b) => (b.dmg < a.dmg ? b : a)).k;
  console.log(`${m.nameKo.padEnd(12)} ${monsterId.padEnd(20)} every ${fieldInterval(m)} ms (was ${m.intervalMs}), wind-up ${m.timing.windupMs} | screen ${fit === null ? '-' : fit}  best ${best} | ` + cells.map((c) => `${c.k}: ${c.dmg.toFixed(0)}±${c.ci.toFixed(0)} ${c.dur.toFixed(1)}s ${c.early.toFixed(0)}% k${c.kills.toFixed(2)}`).join(' | '));
}
