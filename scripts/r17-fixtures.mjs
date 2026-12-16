// R1.7 visual acceptance: eight battles replayed by the real engine under the current rules (combat-1.5) and shaped
// exactly like the server's observable BattleView (events masked by the server's own viewEvent), each with the moments
// worth recording. Used by tests/e2e/r17-review.spec.ts.
// Usage: node --import tsx scripts/r17-fixtures.mjs <outDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { ENCOUNTERS, getMonster } from '@aincrad/game-data';
import { runCombat } from '@aincrad/game-engine';
import { WITHDRAW_RULES_VERSION } from '../packages/game-engine/src/occupancy.ts';
import { party } from '../packages/game-engine/test/combat.helpers.ts';
import { bossRaid, FULL_PARTY, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
import { viewEvent } from '../apps/server/src/services/battle.ts';

const RULES = WITHDRAW_RULES_VERSION;
const out = process.argv[2] ?? 'test-results/r17';
mkdirSync(out, { recursive: true });
const NAMES = { A: '선봉대', B: '유격대', C: '예비대', D: '후위대', E: '좌익', F: '우익', G: '지원대', H: '후방대' };

/** The engine result as the viewer of party A would receive it. */
function view(id, init, r, encounterNameKo, scene) {
  const s = r.state;
  const enemyIds = new Set(s.units.filter((u) => u.side === 'enemy').map((u) => u.id));
  const maxHp = new Map(s.units.map((u) => [u.id, u.maxHp]));
  const abilityName = (u, a) => { const x = s.units.find((y) => y.id === u); return x?.abilities.find((y) => y.id === a)?.nameKo ?? x?.patterns?.find((y) => y.id === a)?.nameKo ?? '알 수 없는 능력'; };
  const phaseOf = (u, p) => ({ nameKo: getMonster(s.units.find((x) => x.id === u)?.monsterId ?? '')?.phases?.find((x) => x.id === p)?.nameKo ?? '', discovery: false });
  const events = r.events.map((e, seq) => {
    const v = viewEvent(e, enemyIds, abilityName, () => false, phaseOf);
    v.seq = seq;
    if ((e.k === 'hit' || e.k === 'prep') && e.skill && !enemyIds.has(e.u)) v.skillId = e.skill;
    return v;
  });
  const parties = [...new Set(s.units.filter((u) => u.side === 'ally').map((u) => u.partyId))];
  const me = s.units.find((u) => u.side === 'ally')?.id;
  return {
    version: 1, id, encounterNameKo, areaNameKo: '제1층', status: s.outcome ?? 'running',
    startedAt: new Date(0).toISOString(), serverTime: new Date(0).toISOString(), tickMs: 100, maxTicks: init.maxTicks, currentTick: s.tick,
    field: init.field, scene,
    units: s.units.map((u) => {
      const mon = u.monsterId ? getMonster(u.monsterId) : undefined;
      return { id: u.id, side: u.side, kind: u.kind, role: u.role, nameKo: u.nameKo, partyId: u.partyId, maxHp: u.side === 'ally' ? u.maxHp : null,
        isMe: u.id === me, ...(u.side === 'ally' ? { weapon: u.weaponType ?? null } : { sprite: mon?.sprite ?? null, boss: Boolean(mon?.boss) }) };
    }),
    frames: r.frames.map((f) => ({ t: f.t, u: f.u.map(([uid, x, y, hp, ph, fa]) => [uid, x, y, enemyIds.has(uid) ? Math.round((hp / (maxHp.get(uid) ?? 1)) * 20) * 50 : hp, ph, fa]) })),
    events, isLeader: true, partyId: parties[0], lockReasons: {},
    raid: parties.length > 1 ? { nameKo: '검수용 레이드', isRaidLeader: true, parties: parties.map((p, i) => ({ id: p, name: NAMES[p] ?? p, isMine: i === 0 })) } : null,
    directives: [], operation: null, report: null,
  };
}

const run = (init) => runCombat(init, [], init.maxTicks, 2);
const allies = (r) => new Set(r.state.units.filter((u) => u.side === 'ally').map((u) => u.id));
/** The 6 s window (60 ticks) with the most of `pick` events. */
function densest(events, pick, len = 60) {
  const ts = events.filter(pick).map((e) => e.t).sort((a, b) => a - b);
  let best = { from: 0, n: 0 };
  for (let i = 0, j = 0; i < ts.length; i++) { while (ts[i] - ts[j] > len) j++; if (i - j + 1 > best.n) best = { from: ts[j], n: i - j + 1 }; }
  return best;
}
const scenes = [];
const save = (name, init, r, title, scene, moments) => {
  writeFileSync(`${out}/${name}.json`, JSON.stringify(view(`r17-${name}`, init, r, title, scene)));
  scenes.push({ name, outcome: r.state.outcome, ticks: r.state.tick, ...moments });
};
const fieldEnc = ENCOUNTERS.filter((e) => !e.boss);
const P6 = PARTY6;

// 1. party chain: a field party's Sword Skills handed over in sequence (Switch / linked hits)
{
  let pick = null;
  for (const enc of fieldEnc) for (let seed = 1; seed <= 20 && !pick; seed++) {
    const init = { ...party(enc.id, { seed, npcs: P6 }), rulesVersion: RULES };
    const r = run(init);
    const sw = r.events.filter((e) => e.k === 'switch');
    if (sw.length >= 2) pick = { init, r, from: Math.max(0, sw[0].t - 12), to: sw[Math.min(2, sw.length - 1)].t + 25, switches: sw.length, enc: enc.id };
  }
  save('1-party-chain', pick.init, pick.r, '파티 연계', 'meadow', { from: pick.from, to: pick.to, switches: pick.switches, encounter: pick.enc });
}

// 2. party synchronised defence: several party members meeting one monster blow together
{
  let pick = null;
  for (const enc of fieldEnc) for (let seed = 1; seed <= 60; seed++) {
    const init = { ...party(enc.id, { seed, npcs: P6 }), rulesVersion: RULES };
    const r = run(init);
    const gc = r.events.filter((e) => e.k === 'guardClash').sort((a, b) => b.participants.length - a.participants.length)[0];
    if (gc && (!pick || gc.participants.length > pick.members)) pick = { init, r, at: gc.t, members: gc.participants.length, res: gc.res, enc: enc.id };
    if (pick?.members >= 3) break;
  }
  save('2-party-sync-defence', pick.init, pick.r, '파티 동시 방어', 'ruins', { from: Math.max(0, pick.at - 25), to: pick.at + 20, members: pick.members, result: pick.res, encounter: pick.enc });
}

// 3–6 raid 4×6 with verified pattern knowledge and a prepared parry/counter plan
const roster = (parties, f) => 'ABCD'.slice(0, parties).split('').flatMap((x) => [`${x}-p1`, ...P6.map((_, i) => `${x}-n${i}`)]).filter(f);
let raidPick = null;
for (let seed = 1; seed <= 12; seed++) {
  const init = bossRaid({ parties: 4, npcs: P6, seed, rules: RULES, knowledge: 'verified',
    bossPlan: { parry: roster(4, (id) => id.endsWith('p1') || /-n(0|3)$/.test(id)), counter: roster(4, (id) => id.endsWith('p1') || /-n(1|4)$/.test(id)) } });
  const r = run(init);
  const full = r.events.find((e) => e.k === 'parryResolve' && e.res === 'full');
  const counter = full && r.events.find((e) => e.k === 'counter' && e.inst === full.inst);
  const major = r.events.find((e) => e.k === 'stagger' && e.kind === 'major');
  const weak = r.events.find((e) => (e.k === 'parryResolve' && (e.res === 'failed' || e.res === 'partial')) || (e.k === 'guardClash' && e.res === 'failed'));
  const withdraw = r.events.find((e) => e.k === 'withdraw');
  const score = (full ? 2 : 0) + (major ? 2 : 0) + (weak ? 1 : 0) + (withdraw ? 1 : 0);
  if (!raidPick || score > raidPick.score) raidPick = { seed, init, r, full, counter, major, weak, withdraw, score };
  if (score >= 6) break;
}
{
  const { init, r, full, counter, major, weak, withdraw } = raidPick;
  const ids = allies(r);
  save('3-raid-advance-attack-withdraw', init, r, '레이드 진격·공격·회복·후퇴', 'ruins',
    { from: 0, to: 70, withdrawFrom: withdraw ? Math.max(0, withdraw.t - 20) : null, withdrawTo: withdraw ? withdraw.t + 40 : null, seed: raidPick.seed });
  const ex = densest(r.events, (e) => e.k === 'hit' && ids.has(e.u) && e.skill);
  save('4-raid-skill-exchange', init, r, '레이드 소드 스킬 교대', 'ruins', { from: ex.from, to: ex.from + 60, skillHits: ex.n });
  const parryAt = full?.t ?? null;
  const parriers = parryAt === null ? 0 : new Set(r.events.filter((e) => e.k === 'parry' && e.t <= parryAt && e.t >= parryAt - 15 && e.res === 'success').map((e) => e.u)).size;
  save('5-raid-intercept-boss-blow', init, r, '보스 공격 동시 차단', 'ruins', { from: parryAt === null ? 0 : parryAt - 22, to: parryAt === null ? 60 : parryAt + 12, members: parriers });
  save('6-raid-coop-defence-success-fail', init, r, '협력 방어 성공과 실패', 'ruins', {
    successFrom: parryAt === null ? null : parryAt - 15, successTo: (counter?.t ?? major?.t ?? parryAt ?? 0) + 30, counter: counter?.res ?? null,
    major: major?.t ?? null, failFrom: weak ? weak.t - 15 : null, failTo: weak ? weak.t + 15 : null, failKind: weak ? `${weak.k}:${weak.res}` : null,
  });
}

// 7. weapon differences: one party of six, every weapon type it carries (sword, rapier, dagger, mace, …) on one monster
{
  const enc = fieldEnc.find((e) => e.enemies.some((x) => x.monsterId === 'ruinKoboldSentinel')) ?? fieldEnc[0];
  const init = { ...party(enc.id, { seed: 2, npcs: FULL_PARTY.slice(0, 5) }), rulesVersion: RULES };
  const r = run(init);
  const ids = allies(r);
  const ex = densest(r.events, (e) => e.k === 'hit' && ids.has(e.u), 50);
  save('7-weapon-differences', init, r, '무기별 차이', 'meadow', { from: ex.from, to: ex.from + 50, hits: ex.n, weapons: [...new Set(r.state.units.filter((u) => u.side === 'ally').map((u) => u.weaponType))] });
}

// 8. 48-member raid: eight parties of six
{
  const init = bossRaid({ parties: 8, npcs: P6, seed: 2, rules: RULES, knowledge: 'verified' });
  const r = run(init);
  const ids = allies(r);
  const ex = densest(r.events, (e) => e.k === 'hit' && ids.has(e.u), 80);
  save('8-raid-48', init, r, '48인 레이드', 'ruins', { from: 0, to: 60, midFrom: ex.from, midTo: ex.from + 60, allies: ids.size });
}

writeFileSync(`${out}/scenes.json`, JSON.stringify(scenes, null, 1));
console.log(JSON.stringify(scenes, null, 1));
