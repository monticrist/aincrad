// Does holding back at a visible attack cost experience, and how many new characters do it? By the rules of a new hunt.
// node --import tsx docs/handoff/2026-12-24/tools/trait-hold.mjs share | field <west|forest|ruins> <hunters>
//   | grown <ground id> <first hunter> <hunters> <hours> [none|aggressive]
//     how many hold back after hunting for so long (fighting earns further traits), and what they earn an hour;
//     `none`: the same hunters without any trait, `aggressive`: with that sword-skill setting, which never holds back
const W = new URL('../../../../packages/', import.meta.url).href;
const { HUNTING_AREAS } = await import(W + 'game-data/src/index.ts');
const E = await import(W + 'game-engine/src/index.ts');
const { featurePreference } = await import(W + 'game-engine/src/features.ts');
const { liveState } = await import(W + 'game-engine/test/hunting-helpers.ts');
const { deriveSeed, simulateHunting, DEFAULT_POLICY, startingAttributes, Rng, originProfile } = E;
const [what, ground, count] = [process.argv[2], process.argv[3], Number(process.argv[4])];
const holdsBack = (f) => {
  const hold = featurePreference(f, 'hold');
  return hold >= 2 && hold >= Math.max(featurePreference(f, 'short'), featurePreference(f, 'heavy'), featurePreference(f, 'basic'));
};
if (what === 'share') {
  const n = 20000; let holds = 0; const by = {};
  for (let i = 0; i < n; i++) {
    const f = originProfile(deriveSeed(4242, i)).features;
    if (holdsBack(f)) { holds++; for (const x of f) by[x] = (by[x] ?? 0) + 1; }
  }
  console.log(`new characters that hold back at a visible attack: ${(100 * holds / n).toFixed(1)} %`, Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${(100 * v / holds).toFixed(0)} %`).join(', '));
} else if (what === 'grown') {
  // Level, skill and gear stay as they are, only the traits grow. Called back every four hours to rest and stock up, as in the ground tables.
  const HOUR = 240, [hunters, hours] = [Number(process.argv[5]), Number(process.argv[6])], marks = {}, how = process.argv[7];
  const policy = { ...E.STARTING_POLICY, ...(how === 'aggressive' && { swordSkills: 'aggressive' }) };
  const note = (h, f, innate) => { const m = marks[h] ??= { alive: 0, holds: 0, xp: 0, kills: 0, dead: 0, gained: {} }; m.alive++; m.holds += +holdsBack(f); for (const x of f) if (!innate.includes(x)) m.gained[x] = (m.gained[x] ?? 0) + 1; };
  for (let i = count; i < count + hunters; i++) {
    const { features: innate } = originProfile(deriveSeed(4242, i));
    const fresh = { ...liveState({ level: 5, weapon: 'ironSword', prof: 120, armorDef: 4, potions: 5 }), features: how === 'none' ? [] : innate };
    let state = structuredClone(fresh), rng = deriveSeed(77, i);
    note(0, fresh.features, innate);
    for (let h = 1; h <= hours; h++) {
      const r = simulateHunting(state, HUNTING_AREAS[ground], policy, HOUR, rng);
      rng = r.rngState;
      if (r.outcome === 'dead') { (marks[h] ??= { alive: 0, holds: 0, xp: 0, kills: 0, dead: 0, gained: {} }).dead++; break; }
      state = r.outcome !== 'continue' || h % 4 === 0 ? { ...structuredClone(fresh), features: r.state.features, familiarity: r.state.familiarity } : r.state;
      note(h, state.features, innate);
      marks[h].xp += r.xpGained; marks[h].kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    }
  }
  console.log(JSON.stringify(marks));
} else {
  const sc = { west: { areaId: 'f1-west-field', level: 1, prof: 50, weapon: 'smallSword', armorDef: 2, bouts: 24 }, forest: { areaId: 'f1-horunka-forest', level: 3, prof: 100, weapon: 'smallSword', armorDef: 3, bouts: 48 }, ruins: { areaId: 'f1-labyrinth-outskirts', level: 5, prof: 180, weapon: 'ironSword', armorDef: 4, bouts: 48 } }[ground];
  for (const [label, extra] of [['balanced (default): the hold applies', {}], ['aggressive: the hold never applies', { swordSkills: 'aggressive' }]]) {
    const row = [];
    for (const features of [[], ['analyst'], ['survivalist'], ['counterattacker']]) {
      let xp = 0, bouts = 0, dead = 0, dmg = 0, ms = 0, kills = 0;
      for (let i = 0; i < count; i++) {
        const seed = deriveSeed(193, i), s = liveState({ ...sc, potions: 6, crystals: 1 });
        s.attributes = startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 4)));
        s.hp = s.maxHp = liveState({ ...sc, attrs: s.attributes }).maxHp; s.features = features;
        const r = simulateHunting(s, HUNTING_AREAS[sc.areaId], { ...DEFAULT_POLICY, ...extra }, sc.bouts, seed);
        xp += r.xpGained; bouts += r.boutsUsed; dead += +(r.outcome === 'dead'); dmg += r.damageTaken; kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
      }
      row.push(`${features[0] ?? 'no trait'}: xp/bout ${(xp / bouts).toFixed(3)}, damage per kill ${(dmg / kills).toFixed(0)}, dead ${(100 * dead / count).toFixed(1)} %`);
    }
    console.log(`${ground} ${label}\n   ${row.join('\n   ')}`);
  }
}
