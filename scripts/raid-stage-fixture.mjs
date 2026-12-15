// R1.5: a maximum-size Floor 1 raid (4 parties × 7 = 28 allies + boss + guards) replayed by the real engine and
// shaped exactly like the server's observable BattleView (same event masking via the server's viewEvent).
// Used by tests/e2e/raid-stage.spec.ts for screenshots and paint-time measurements of the animated stage.
// Usage: node --import tsx scripts/raid-stage-fixture.mjs <out.json> [seed] [parties] [membersPerParty] [rules]
// rules 'combat-1.0' (R1.6) replays the same room under the boss combat rules with verified pattern knowledge and a
// prepared parry/counter plan (or, with a 7th argument 'novice', competency -3 / no knowledge / no plan), and writes
// <out>.moments.json with the ticks worth reviewing.
import { writeFileSync } from 'node:fs';
import { FLOOR1_ZONES, floor1Template } from '@aincrad/shared';
import { getMonster } from '@aincrad/game-data';
import { OPERATION_RULES_VERSION, runCombat } from '@aincrad/game-engine';
import { raid } from '../packages/game-engine/test/combat.helpers.ts';
import { bossRaid, FULL_PARTY } from '../packages/game-engine/test/boss.helpers.ts';
import { viewEvent } from '../apps/server/src/services/battle.ts';

const out = process.argv[2];
const seed = Number(process.argv[3] ?? 3);
const parties = Number(process.argv[4] ?? 4);
const members = Number(process.argv[5] ?? 7);
const npcs = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2', 'npc-support-2'].slice(0, members - 1);
const base = raid('f1-boss', parties, { seed, level: 9, npcs });
let k = 0;
for (const c of base.combatants) {
  if (c.side !== 'enemy') continue;
  k++;
  c.pos = c.monsterId === 'koboldLord' ? { x: 34, y: base.field.h / 2 } : { x: 29, y: 3 + ((k - 2) * 7) % (base.field.h - 4) };
}
// spread each party over its own lane at the entrance, like the launch layout
const ids = Object.keys(base.tactics);
for (const c of base.combatants) if (c.side === 'ally') {
  const pi = ids.indexOf(c.partyId), mi = Number(c.id.split('-').pop().replace(/\D/g, '') || 0);
  c.pos = { x: 3 + (mi % 3) * 1.4, y: 2.5 + pi * 4.6 + Math.floor(mi / 3) * 1.2 };
}
const rules = process.argv[6] ?? OPERATION_RULES_VERSION;
const r16 = rules === 'combat-1.0';
const roster = (p) => 'ABCD'.slice(0, parties).split('').flatMap((x) => [`${x}-p1`, ...npcs.map((_, i) => `${x}-n${i}`)]).filter(p);
const init = r16
  ? process.argv[7] === 'novice'
    // the same room and equipment with a novice raid: weaker attributes, no knowledge of the patterns, no plan
    ? bossRaid({ parties, npcs: FULL_PARTY.slice(0, members - 1), seed, knowledge: 'none', competency: -3 })
    : bossRaid({ parties, npcs: FULL_PARTY.slice(0, members - 1), seed, knowledge: 'verified',
      bossPlan: { parry: roster((id) => id.endsWith('p1') || /-n(0|3)$/.test(id)), counter: roster((id) => id.endsWith('p1') || /-n(1|4)$/.test(id)) } })
  : { ...base, rulesVersion: OPERATION_RULES_VERSION,
    operation: { plan: floor1Template(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss', ruinKoboldSentinel: 'add' } } };
const r = runCombat(init, []);
const s = r.state;
const enemyIds = new Set(s.units.filter((u) => u.side === 'enemy').map((u) => u.id));
const maxHp = new Map(s.units.map((u) => [u.id, u.maxHp]));
const names = { A: '선봉대', B: '유격대', C: '예비대', D: '후위대' };
const abilityName = (u, a) => { const x = s.units.find((y) => y.id === u); return x?.abilities.find((y) => y.id === a)?.nameKo ?? x?.patterns?.find((y) => y.id === a)?.nameKo ?? '알 수 없는 능력'; };
const phaseOf = (u, p) => ({ nameKo: getMonster(s.units.find((x) => x.id === u)?.monsterId ?? '')?.phases?.find((x) => x.id === p)?.nameKo ?? '', discovery: false });
const events = r.events.map((e, seq) => {
  const v = viewEvent(e, enemyIds, abilityName, () => false, phaseOf);
  v.seq = seq;
  if ((e.k === 'hit' || e.k === 'prep') && e.skill && !enemyIds.has(e.u)) v.skillId = e.skill;
  return v;
});
const view = {
  version: 1, id: 'stage-max', encounterNameKo: '제1층 보스 방', areaNameKo: '미궁 외곽', status: s.outcome ?? 'running',
  startedAt: new Date(0).toISOString(), serverTime: new Date(0).toISOString(), tickMs: 100, maxTicks: init.maxTicks, currentTick: s.tick,
  field: init.field, scene: 'ruins',
  units: s.units.map((u, i) => {
    const mon = u.monsterId ? getMonster(u.monsterId) : undefined;
    return { id: u.id, side: u.side, kind: u.kind, role: u.role, nameKo: u.nameKo, partyId: u.partyId, maxHp: u.side === 'ally' ? u.maxHp : null,
      isMe: i === 0, ...(u.side === 'ally' ? { weapon: u.weaponType ?? null } : { sprite: mon?.sprite ?? null, boss: Boolean(mon?.boss) }) };
  }),
  frames: r.frames.map((f) => ({ t: f.t, u: f.u.map(([id, x, y, hp, ph, fa]) => [id, x, y, enemyIds.has(id) ? Math.round((hp / (maxHp.get(id) ?? 1)) * 20) * 50 : hp, ph, fa]) })),
  events, isLeader: true, partyId: 'A', lockReasons: {},
  raid: { nameKo: '측정용 레이드', isRaidLeader: true, parties: ids.map((id) => ({ id, name: names[id], isMine: id === 'A' })) },
  directives: [], operation: null, report: null,
};
writeFileSync(out, JSON.stringify(view));
if (r16) {
  const boss = s.units.find((u) => u.monsterId === 'koboldLord').id;
  const tele = r.events.filter((e) => e.k === 'telegraph' && e.u === boss);
  const victims = (t) => r.events.filter((e) => e.k === 'hit' && e.u === boss && e.t === t.until).length;
  const wide = tele.filter((t) => t.ability === 'lordCleave' || t.ability === 'lordSweep').sort((a, b) => victims(b) - victims(a))[0];
  const full = r.events.find((e) => e.k === 'parryResolve' && e.res === 'full');
  const sigOf = (p) => tele.find((t) => t.until === p.t && t.ability === p.ability);
  const counter = full && r.events.find((e) => e.k === 'counter' && e.inst === full.inst);
  const weak = r.events.find((e) => e.k === 'parryResolve' && e.res !== 'full');
  const leap = tele.find((t) => t.ability === 'lordLeap');
  const moments = {
    wide: wide && { from: wide.t - 4, impact: wide.until, ability: wide.ability, victims: victims(wide) },
    coop: full && { from: sigOf(full).t - 2, impact: full.t, counter: counter?.t ?? null, result: counter?.res ?? null },
    weak: weak && { from: sigOf(weak).t - 2, impact: weak.t, result: weak.res },
    leap: leap && { from: leap.t - 3, impact: leap.until },
  };
  writeFileSync(out.replace(/\.json$/, '.moments.json'), JSON.stringify(moments));
  console.log(JSON.stringify(moments));
}
console.log(JSON.stringify({ allies: s.units.filter((u) => u.side === 'ally').length, enemies: enemyIds.size, ticks: s.tick, outcome: s.outcome, frames: view.frames.length, events: events.length, bytes: JSON.stringify(view).length }));
