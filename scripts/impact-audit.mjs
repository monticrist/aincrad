// R1.6b Phase B: impact and poise (combat-1.3) against combat-1.2 (every Sword Skill staggers an ordinary enemy; the
// boss has its own poise gauge), same rooms and seeds. Usage: RULES=combat-1.2,combat-1.3 node --import tsx scripts/impact-audit.mjs [seeds]
import { ENCOUNTERS, MONSTERS } from '@aincrad/game-data';
import { runCombat } from '@aincrad/game-engine';
import { party } from '../packages/game-engine/test/combat.helpers.ts';
import { bossRaid, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';

const SEEDS = Number(process.argv[2] ?? 6);
const RULES = (process.env.RULES ?? 'combat-1.2,combat-1.3').split(',');
const field = (npcs) => (seed, rules) => ENCOUNTERS.filter((e) => !e.boss).map((enc) => ({ ...party(enc.id, { seed, npcs }), rulesVersion: rules }));
const groups = {
  solo: field([]),
  'party 4': field(['npc-tank-1', 'npc-striker-1', 'npc-support-1']),
  'party 6': field(['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2']),
  'boss 1x6': (seed, rules) => [bossRaid({ parties: 1, npcs: PARTY6, seed, rules })],
  'boss 4x6': (seed, rules) => [bossRaid({ parties: 4, npcs: PARTY6, seed, rules })],
};
for (const [label, make] of Object.entries(groups)) for (const rules of RULES) {
  const a = { n: 0, won: 0, withdrawn: 0, lost: 0, timeout: 0, downs: 0, ticks: 0, taken: 0, enemyTicks: 0, stagTicks: 0, staggers: 0, flinch: 0, major: 0, cuts: 0, enemyPreps: 0, enemyLanded: 0, switches: 0, skills: 0, impact: 0, byWeapon: {}, gc: { full: 0, partial: 0, failed: 0 }, gcMembers: 0, gcMitigated: 0, gj: {}, gjErr: 0, gjOk: 0 };
  const seeds = label.startsWith('boss 4') ? Math.min(SEEDS, 4) : SEEDS;
  for (let seed = 1; seed <= seeds; seed++) for (const init of make(seed, rules)) {
    const r = runCombat(init, [], init.maxTicks, 1);
    a.n++; a[r.state.outcome ?? 'timeout']++; a.ticks += r.state.tick;
    const allies = r.state.units.filter((u) => u.side === 'ally');
    const ally = new Set(allies.map((u) => u.id));
    a.downs += allies.filter((u) => u.state === 'down').length;
    for (const u of allies) {
      a.taken += u.stats.dmgTaken; a.switches += u.stats.switches ?? 0; a.skills += u.stats.skillsUsed ?? 0; a.impact += u.stats.impactDealt ?? 0;
      const w = (a.byWeapon[u.weaponType ?? '?'] ??= { impact: 0, breaks: 0, skills: 0 });
      w.impact += u.stats.impactDealt ?? 0; w.breaks += u.stats.poiseBreaks ?? 0; w.skills += u.stats.skillsUsed ?? 0;
    }
    // stagger uptime: union of stagger spans per enemy over the ticks it stood
    const spans = new Map(); const alive = new Map();
    for (const e of r.events) {
      if (e.k === 'stagger' && !ally.has(e.u)) {
        (spans.get(e.u) ?? spans.set(e.u, []).get(e.u)).push([e.t, e.until]);
        e.kind === 'flinch' ? a.flinch++ : e.kind === 'major' ? a.major++ : a.staggers++;
      }
      if (e.k === 'cut') a.cuts++;
      if (e.k === 'guardClash') { a.gc[e.res]++; if (e.res !== 'failed') { a.gcMembers += e.participants.length; a.gcMitigated += e.mitigated; } }
      if (e.k === 'guardJoin') { a.gj[e.res] = (a.gj[e.res] ?? 0) + 1; if (e.res === 'success') { a.gjOk++; a.gjErr += Math.abs(e.errMs ?? 0); } }
      if (e.k === 'prep' && !ally.has(e.u) && e.act !== 'skill') a.enemyPreps++;
      if ((e.k === 'hit' || e.k === 'avoid') && !ally.has(e.u)) a.enemyLanded++;
    }
    for (const u of r.state.units.filter((x) => x.side === 'enemy')) {
      const first = r.events.find((e) => e.u === u.id)?.t ?? 0;
      const end = u.state === 'active' ? r.state.tick : (r.events.findLast((e) => (e.k === 'down' || e.k === 'defeat') && e.u === u.id)?.t ?? r.state.tick);
      a.enemyTicks += Math.max(0, end - first);
      let cover = 0, upto = -1;
      for (const [s, e] of (spans.get(u.id) ?? []).sort((x, y) => x[0] - y[0])) { const st = Math.max(s, upto); if (e > st) { cover += Math.min(e, end) - Math.min(st, end); upto = e; } }
      a.stagTicks += Math.max(0, cover);
    }
  }
  const n = a.n, min = a.enemyTicks / 600;
  const wpn = Object.entries(a.byWeapon).filter(([, w]) => w.skills).map(([k, w]) => `${k} ${(w.impact / Math.max(1, w.skills)).toFixed(1)}/skill`).join(' ');
  console.log(`${label.padEnd(9)} ${rules} won ${a.won}/${n} withdrawn ${a.withdrawn} lost ${a.lost} timeout ${a.timeout} | downs ${(a.downs / n).toFixed(2)} | ticks ${(a.ticks / n).toFixed(0)} | taken ${(a.taken / n).toFixed(0)} | stagger uptime ${(100 * a.stagTicks / Math.max(1, a.enemyTicks)).toFixed(1)}% | staggers/enemy-min ${(a.staggers / Math.max(1e-9, min)).toFixed(1)} flinch ${(a.flinch / n).toFixed(1)} major ${(a.major / n).toFixed(1)} | cuts ${(a.cuts / n).toFixed(1)} | enemy blows landed/started ${(a.enemyLanded / Math.max(1, a.enemyPreps)).toFixed(2)} | switches ${(a.switches / n).toFixed(1)} | skills ${(a.skills / n).toFixed(0)}${wpn ? ' | impact ' + wpn : ''}`);
  const gcs = a.gc.full + a.gc.partial;
  if (gcs + a.gc.failed) console.log(`${''.padEnd(9)} guard clashes/battle ${(gcs / n).toFixed(1)} (full ${a.gc.full}, partial ${a.gc.partial}, failed ${a.gc.failed}) | members per met blow ${(a.gcMembers / Math.max(1, gcs)).toFixed(2)} | mitigated/battle ${(a.gcMitigated / n).toFixed(0)} | joins ${JSON.stringify(a.gj)} | mean |timing error| ${(a.gjErr / Math.max(1, a.gjOk)).toFixed(0)} ms`);
}
