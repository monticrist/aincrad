// node --import tsx scripts/timetable-balance.ts [sample size] [--trace]
import { getNpc } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting, type HuntingPolicy } from '../packages/game-engine/src/index.ts';
import { GUARD_RULES_VERSION } from '../packages/game-engine/src/guardClash.ts';
import { area, makeState, NO_POLICY } from '../packages/game-engine/test/hunting-helpers.ts';

const samples = Number(process.argv[2]) || 400;
function trial(monsterId: string, offsetMs: number, duo = false, relay = false) {
  const state = makeState({ potions: 0 });
  state.combatRules = GUARD_RULES_VERSION;
  state.knowledge = Object.fromEntries(['sighted', 'attack', 'interval'].map(k => [`monster:${monsterId}:${k}`, 'verified' as const]));
  if (duo) state.party = { role: 'striker', leader: true, allies: [
    { ...npcAlly(getNpc('npc-tank-1')!), chain: ['slant'], switch: 'mutual', position: 'pivot', delayMs: 0 },
  ] };
  const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0, spawns: [{ monsterId, weight: 1 }] };
  const policy: HuntingPolicy = { ...DEFAULT_POLICY, ...NO_POLICY, swordSkills: 'aggressive',
    switch: relay ? 'mutual' : 'off', tempo: 'disciplined', groupSearch: 'cautious',
    monsterRules: [{ monsterId, timetables: { 1: { when: 'default', offsetMs, chain: ['slant'] } } }] };
  let n = 0, clean = 0, damage = 0, kills = 0, linked = 0, seconds = 0, punish = 0;
  for (let s = 0; s < samples; s++) {
    const result = simulateHunting(state, field, policy, 1, s * 7919 + 13, { traceBouts: 1 });
    const all = result.trace[0]?.ev ?? [];
    const next = all.findIndex((e,i) => i > 0 && e.k === 'enc');
    const events = next < 0 ? all : all.slice(0,next);
    const enc = events.find(e => e.k === 'enc');
    if (!enc || enc.amb || (enc.pack ?? 1) > 1) continue;
    if (!n && process.argv.includes('--trace')) console.log(events.map(e => [e.t,e.k,'ss' in e ? e.ss : '', 'dmg' in e ? e.dmg : '', 'i' in e ? e.i : ''].join('/')).join(' '));
    n++;
    const kill = events.find(e => e.k === 'kill');
    if (kill) { kills++; seconds += kill.t / 1000; }
    const taken = events.reduce((total, e) => total + (e.k === 'mon' ? e.dmg : 0), 0);
    damage += taken;
    if (kill && !taken) clean++;
    if (events.some(e => e.k === 'hit' && e.ss && e.punish && e.dmg)) punish++;
    linked += events.filter(e => (e.k === 'hit' || e.k === 'ally') && e.relay).length;
  }
  return { monsterId, offsetMs, duo, relay, n, kills, clean, punish, linked, meanDamage: +(damage/n).toFixed(2), killSec: +(seconds/kills).toFixed(2) };
}
console.table([...['frenzyBoar', 'littleNepenthes','forestWolf', 'ruinKoboldTrooper'].flatMap(id =>
  [0, 250, 500, 750, 1000].map(offset => trial(id, offset))),
  ...[false, true].flatMap(sw => [0,250,500,750].map(offset => trial('ruinKoboldTrooper', offset, true, sw)))]);
