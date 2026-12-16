// Usage: node --import tsx scripts/calibration-waves.mjs 1,2,3,4,5,6
// experiment: the add party's standing order for the guard waves (wait at the passages / fight the boss between waves / no standby)
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
import { floor1Template } from '@aincrad/shared';
const ids = 'ABCDEFGH'.split('');
const plans = {
  standby: floor1Template(ids, { waves: true }),
  between_boss: (() => { const p = floor1Template(ids, { waves: true }); p.parties.B[1].between = 'boss'; return p; })(),
  none: floor1Template(ids),
};
const seeds = (process.argv[2] ?? '1,2,3,4').split(',').map(Number);
for (const [name, plan] of Object.entries(plans)) {
  const rows = [];
  for (const seed of seeds) {
    const init = bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: 'observed', rules: 'combat-1.9', plan });
    const s = initCombat(init);
    const ev = [];
    while (s.tick < init.maxTicks && !s.outcome) ev.push(...stepCombat(init, s, [], s.tick + 50));
    const unit = (id) => s.units.find((u) => u.id === id);
    const sum = ev.filter((e) => e.k === 'summon').map((e) => ({ id: e.unit, t: e.t }));
    // how long each guard lived, and how many hits guards landed on allies
    const life = sum.map(({ id, t }) => ((ev.find((e) => e.k === 'down' && e.u === id)?.t ?? s.tick) - t) / 10);
    const guardHits = ev.filter((e) => e.k === 'hit' && unit(e.u)?.monsterId === 'ruinKoboldSentinel' && unit(e.target)?.side === 'ally').reduce((a, e) => a + e.dmg, 0);
    const downs = ev.filter((e) => e.k === 'down' && unit(e.u)?.side === 'ally').length;
    rows.push({ seed, out: s.outcome, min: +(s.tick / 600).toFixed(1), downs, guardLifeS: +(life.reduce((a, b) => a + b, 0) / Math.max(1, life.length)).toFixed(1), guardDmg: guardHits });
  }
  const avg = (k) => +(rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(1);
  console.log(name.padEnd(13), 'min', avg('min'), 'downs', avg('downs'), 'guardLife(s)', avg('guardLifeS'), 'guardDmg', avg('guardDmg'), rows.map((r) => r.out[0]).join(''));
}
