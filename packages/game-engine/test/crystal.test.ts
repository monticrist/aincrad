import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { CALIBRATION_RULES_VERSION, WITHDRAW_RULES_VERSION, bossRaid, initCombat, stepCombat } from '../src/index.ts';
import { party } from './combat.helpers.ts';

function setup(at: number, count = 1) {
  const init = party('f1-e1', { npcs: [], seed: 44 });
  init.rulesVersion = WITHDRAW_RULES_VERSION;
  const u = init.combatants[0]!;
  Object.assign(u, { maxHp: 100, hp: 20, crystal: { at, count } });
  const s = initCombat(init);
  return { init, s, player:s.units[0]! };
}

describe('personal teleport crystals', () => {
  it('consumes once at equality, stays on the field through tick 19 and escapes on tick 20, including replay', () => {
    const {init, s, player} = setup(0.2);
    const ev = stepCombat(init, s, [], 20);
    expect(ev.filter(e => e.k === 'crystal')).toEqual([{t:0,k:'crystal',u:'p1',until:20,reason:'hp'}]);
    expect(player.state).toBe('active');
    expect(player.pos).toEqual({x:5,y:10});
    expect(player.stats.crystalsUsed).toBe(1);
    expect(player.stats.potionsUsed).toBe(0);
    const resumed = structuredClone(s);
    const end = stepCombat(init, s, [], 21);
    expect(end).toContainEqual({k:'teleport',u:'p1',t:2000/BALANCE.combat.tickMs});
    expect(stepCombat(init, resumed, [], 21)).toEqual(end);
    expect(player.state).toBe('withdrawn');
    expect(s.outcome).toBe('withdrawn');
  });

  it('backs off, uses a regeneration potion, and returns instead of walking out', () => {
    const {init,s,player} = setup(0.1);
    const ev = stepCombat(init,s,[],12);
    expect(ev.some(e => e.k === 'fallback')).toBe(true);
    expect(player.stats.potionsUsed).toBe(1);
    expect(player.boost).toBeDefined();
    expect(player.hp).toBeLessThan(50);
    expect(player.state).toBe('active');
    player.hp = 95;
    stepCombat(init,s,[],25);
    expect(player.flow?.fallback).toBeFalsy();
    expect(player.stats.crystalsUsed).toBeUndefined();
  });

  it('preserves the on-foot exit without stock', () => {
    const {init,s,player} = setup(0.25,0);
    expect(stepCombat(init,s,[],1)).toContainEqual({t:0,k:'withdraw',u:player.id});
  });

  it('a lethal hit during activation beats teleport', () => {
    const {init,s,player} = setup(0.2);
    Object.assign(player,{hp:1,evade:0,guard:0,parry:0});
    const foe=s.units[1]!;
    Object.assign(foe,{pos:{x:6,y:10},atk:999,act:{kind:'attack',phase:'prep',target:player.id,until:2}});
    const ev=stepCombat(init,s,[],21);
    expect(player.state).toBe('down');
    expect(ev.some(e=>e.k==='teleport')).toBe(false);
    expect(player.stats.crystalsUsed).toBe(1);
  });

  it('broken party morale triggers an early escape for a wounded fighter without evacuating a healthy ally', () => {
    const init=bossRaid({parties:1,seed:7,rules:CALIBRATION_RULES_VERSION});
    const s=initCombat(init);
    stepCombat(init,s,[],1);
    const u=s.units[0]!;
    u.hp=Math.floor(u.maxHp*0.45);
    u.crystal={at:0.1,count:1};
    s.units[1]!.crystal={at:0.1,count:1};
    s.cohesion!.morale[u.partyId!]=0;
    const ev=stepCombat(init,s,[],2);
    expect(ev.filter(e=>e.k==='crystal')).toEqual([{t:1,k:'crystal',u:u.id,until:21,reason:'morale'}]);
  });
});
