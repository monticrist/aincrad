// how many waits before the first technique fit a species' first blow, by either rules.
// node --import tsx docs/handoff/2026-12-24/tools/waits.mjs <trials> <species,…> <old|new> <waits,…> [knowledge]
const W = new URL('../../../../', import.meta.url).href;
const { DEFAULT_POLICY, Rng, simulateHunting, startingAttributes, huntRules, openingWindow, stepMs, attackIntervalMs, swordSkillEffect } = await import(W + 'packages/game-engine/src/index.ts');
const { HUNTING_AREAS, SWORD_SKILLS, fieldInterval, getMonster } = await import(W + 'packages/game-data/src/index.ts');
const { makeState } = await import(W + 'packages/game-engine/test/hunting-helpers.ts');
const [n, species, which, waits] = [Number(process.argv[2] ?? 2000), (process.argv[3] ?? 'frenzyBoar').split(','), process.argv[4] ?? 'new', (process.argv[5] ?? '0,1,2,3,4,5,6').split(',').map(Number)];
const rules = which === 'new' ? huntRules() : {};
for (const monsterId of species) {
  const m = getMonster(monsterId), iv = which === 'new' ? fieldInterval(m) : m.intervalMs;
  const slant = Object.values(SWORD_SKILLS).flat().find((x) => x.id === 'slant');
  const w = openingWindow(iv, m.timing.windupMs, 0, slant.startupMs);
  console.log(`${monsterId} ${which}: interval ${iv}, windup ${m.timing.windupMs}, screen fits ${w.waits} waits (first blow prepared ${w.start}-${w.end}, slant lands ${w.land} + 500 a wait)`);
  const field = { ...HUNTING_AREAS['f1-west-field'], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId, weight: 1 }] };
  for (const k of waits) {
    const chain = [...Array(k).fill('wait'), 'slant', 'basic'];
    const a = { one: 0, dmg: 0, all: 0, dur: 0, dead: 0, punished: 0, cut: 0, miss: 0, calm: 0, calmOne: 0, calmDmg: 0, dmg2: 0 };
    for (let i = 1; i <= n; i++) {
      const s = { ...makeState({ attrs: startingAttributes('oneHandedSword', new Rng(i * 937)) }), ...rules };
      const r = simulateHunting(s, field, { ...DEFAULT_POLICY, chain }, 1, i * 15485863, { traceBouts: 1 });
      const ev = r.trace.flatMap((b) => b.ev);
      const first = ev.find((e) => e.k === 'hit' || e.k === 'miss' || e.k === 'cut');
      const kill = ev.findIndex((e) => e.k === 'kill');
      const one = +(first?.k === 'hit' && !!first.ss && first.m === 0);
      const taken = ev.slice(0, kill < 0 ? ev.length : kill).reduce((x, e) => x + (e.k === 'mon' ? e.dmg : 0), 0);
      a.one += one; a.dmg += taken; a.dmg2 += taken * taken; a.all += r.damageTaken; a.dead += +(r.outcome === 'dead');
      a.dur += r.trace[0]?.dur ?? 0; a.punished += +(first?.k === 'hit' && (first.punish ?? 1) > 1); a.cut += +(first?.k === 'cut'); a.miss += +(first?.k === 'miss');
      const enc = ev.find((e) => e.k === 'enc');
      if (enc && !enc.amb) { a.calm++; a.calmOne += one; a.calmDmg += taken; }
    }
    const sd = Math.sqrt(Math.max(0, a.dmg2 / n - (a.dmg / n) ** 2) / n);
    const p = (x) => (100 * x / n).toFixed(1).padStart(5);
    console.log(`  wait ${k}: one blow ${p(a.one)} %  damage before the kill ${(a.dmg / n).toFixed(1).padStart(6)} ±${(1.96 * sd).toFixed(1)}  first technique: in its wind-up ${p(a.punished)} % cut ${p(a.cut)} % miss ${p(a.miss)} %  fight ${(a.dur / n / 1000).toFixed(2)} s  dead ${p(a.dead)} % | without an ambush (${p(a.calm)} %): one blow ${(100 * a.calmOne / a.calm).toFixed(1)} %, damage ${(a.calmDmg / a.calm).toFixed(1)}`);
  }
}
