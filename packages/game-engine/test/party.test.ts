import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS, getMonster } from '@aincrad/game-data';
import { huntRules, npcAlly, playerAlly, simulateHunting, type HuntResult, type HuntState, type HuntingPolicy } from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const pol = (p: Partial<HuntingPolicy> = {}): HuntingPolicy => ({
  potionAt: 40, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced', lowHpSwordSkills: 'same', ...p,
});
const npc = (id: string) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!);
const hero = () => makeState({ level: 6, potions: 20, prof: 160, weapon: 'ironSword' });
const KOBOLD = 'f1-labyrinth-outskirts';

/** Isolate single encounters from pack attacks. Summed over seeds: damage taken per bout, XP per bout, deaths, and the raw results */
function runs(areaId: string, policy: HuntingPolicy, mk: () => HuntState, n = 32, bouts = 12) {
  const out: HuntResult[] = [];
  for (let s = 0; s < n; s++) out.push(simulateHunting(mk(), { ...area(areaId), surroundChance: 0 }, policy, bouts, s * 97 + 3, { traceBouts: bouts }));
  const per = (f: (r: HuntResult) => number) => out.reduce((x, r) => x + f(r) / r.boutsUsed, 0) / n;
  return {
    out, taken: per((r) => r.damageTaken), xp: per((r) => r.xpGained), deaths: out.filter((r) => r.outcome === 'dead').length,
    sum: (f: (r: HuntResult) => number) => out.reduce((x, r) => x + f(r), 0),
  };
}

describe('party-size field groups', () => {
  const west = { ...area('f1-west-field'), encounterChance: 1 };
  const hunt = (size: number, seed: number, policy = pol(), field = west) =>
    simulateHunting({ ...makeState(), party: { role: 'striker', allies: NPC_ADVENTURERS.slice(0, size - 1).map(n => npc(n.id)) } },
      field, policy, 1, seed, { traceBouts: 1 });

  it('uses the active party size and grants an individual reward for every kill', () => {
    let packCol = 0, singleCol = 0, packXp = 0, singleXp = 0;
    const sizes = new Set<number>();
    for (let seed = 1; seed <= 80; seed++) {
      const team = hunt(7, seed);
      const soloSpawn = hunt(7, seed, pol(), { ...west, surroundChance: 0 });
      const ev = team.trace[0]!.ev;
      const contacts = ev.filter(e => e.k === 'enc' && !e.continuing);
      for (const contact of contacts) if (contact.k === 'enc') sizes.add(contact.pack!);
      expect(team.packs).toBe(contacts.length);
      expect(team.largestPack).toBeGreaterThanOrEqual(4);
      expect(team.trace[0]!.party).toHaveLength(6);
      expect(ev.filter(e => e.k === 'kill')).toHaveLength(team.kills.frenzyBoar!);
      expect(ev.reduce((sum, e) => sum + (e.k === 'kill' ? e.col : 0), 0)).toBe(team.col);
      expect(ev.reduce((sum, e) => sum + (e.k === 'kill' ? e.xp : 0), 0)).toBe(team.xpGained);
      packCol += team.col;
      packXp += team.xpGained;
      singleCol += soloSpawn.col;
      singleXp += soloSpawn.xpGained;
    }
    expect(sizes).toEqual(new Set([4, 5, 6, 7]));
    expect(packCol).toBeGreaterThan(singleCol);
    expect(packXp).toBeGreaterThan(singleXp);
  });

  it('does not pull a pack on a scouting order with six companions', () => {
    const scout = hunt(7, 31, pol({ engage: 'scout', scoutFocus: 'monster' }), { ...west, surroundChance: 1 });
    expect(scout.packs).toBe(0);
    expect(scout.trace[0]!.ev.some(e => e.k === 'flank')).toBe(false);
  });
});

describe('monster attack timing (A29)', () => {
  it('every attack winds up first; a Sword Skill breaks a breakable wind-up but never a heavy one', () => {
    const r = runs(KOBOLD, pol({ defenseStyle: 'aggressive', swordSkills: 'aggressive' }), hero);
    const ev = r.out.flatMap((x) => x.trace.flatMap((b) => b.ev));
    const winds = ev.filter((e) => e.k === 'wind').length;
    const lands = ev.filter((e) => e.k === 'mon' || e.k === 'break').length;
    expect(winds).toBeGreaterThanOrEqual(lands);
    expect(ev.some((e) => e.k === 'break' && e.ab === null)).toBe(true);
    expect(ev.some((e) => e.k === 'break' && e.ab === 'heavyCleave')).toBe(false);
    expect(getMonster('ruinKoboldTrooper')!.abilities[0]!.timing.breakable).toBe(false);
    expect(r.sum((x) => x.breaks)).toBeGreaterThan(0);
  });
});

describe('monster learning (A31)', () => {
  it('the same technique back to back is read; a chain that varies it is not', () => {
    const spam = runs(KOBOLD, pol({ swordSkills: 'aggressive', chain: ['slant', 'slant', 'slant'] }), hero, 192);
    const varied = runs(KOBOLD, pol({ chain: ['slant', 'basic', 'vertical'] }), hero, 192);
    expect(spam.sum((x) => x.readMisses)).toBeGreaterThan(50);
    expect(varied.sum((x) => x.readMisses)).toBe(0);
    // spamming one technique is the most dangerous build
    expect(spam.taken).toBeGreaterThan(varied.taken);
    expect(spam.out.flatMap((x) => x.trace.flatMap((b) => b.ev)).some((e) => e.k === 'read' && e.n >= 2)).toBe(true);
  });
});

describe('aggressive style', () => {
  const fightMs = (r: ReturnType<typeof runs>) => {
    const bouts = r.out.flatMap((x) => x.trace).filter((b) => b.dur > 0);
    return bouts.reduce((s, b) => s + b.dur, 0) / bouts.reduce((s, b) => s + b.ev.filter((e) => e.k === 'enc').length, 0);
  };
  it('ends fights sooner (no fewer kills where fights are short) and takes more damage where it is dangerous', () => {
    const tracedRuns = (areaId: string, style: 'balanced' | 'aggressive') => {
      const out: HuntResult[] = [];
      for (let s = 0; s < 480; s++) {
        out.push(simulateHunting(makeState({ level: 6, potions: 40, prof: 160, weapon: 'ironSword' }), { ...area(areaId), surroundChance: 0 },
          pol({ defenseStyle: style, potionAt: 60 }), 3, s * 97 + 3, { traceBouts: 3 }));
      }
      const r = { out, taken: 0, xp: 0, deaths: 0, sum: (f: (x: HuntResult) => number) => out.reduce((n, x) => n + f(x), 0) };
      const bouts = r.sum((x) => x.boutsUsed);
      return { ...r, taken: r.sum((x) => x.damageTaken) / bouts, kills: r.sum((x) => Object.values(x.kills).reduce((a, b) => a + b, 0)) / bouts };
    };
    const kb = tracedRuns(KOBOLD, 'balanced');
    const ka = tracedRuns(KOBOLD, 'aggressive');
    expect(fightMs(ka)).toBeLessThan(fightMs(kb) * 0.85);
    // Faster kills mean fewer incoming attacks. Compare damage per second spent fighting.
    const perSecond = (r: typeof ka) => r.sum(x => x.damageTaken) / r.sum(x => x.trace.reduce((ms, b) => ms + b.dur, 0)) * 1000;
    expect(perSecond(ka)).toBeGreaterThan(perSecond(kb) * 1.1);
    const wb = tracedRuns('f1-west-field', 'balanced');
    const wa = tracedRuns('f1-west-field', 'aggressive');
    // every hunter opens at its position's time (A32), so one-or-two-hit fights end alike
    expect(wa.kills).toBeGreaterThanOrEqual(wb.kills * 0.98);
  });
});

describe('party hunting: hate and Switch (A30)', () => {
  const withAllies = (ids: string[], role: 'tank' | 'striker' = 'striker') => () => ({ ...hero(), party: { role, allies: ids.map(npc) } });

  it('solo fights carry no hate samples; party fights do, and the hunters share the attention', () => {
    const solo = simulateHunting(hero(), area(KOBOLD), pol(), 30, 4, { traceBouts: 30 });
    expect(solo.trace.flatMap((b) => b.ev).some((e) => e.k === 'hate' || e.k === 'ally')).toBe(false);
    const party = runs(KOBOLD, pol(), () => ({ ...hero(), party: { role: 'striker', allies: [playerAlly('pc:t', '탱커', 'tank', hero(), pol({ defenseStyle: 'guard' }))] } }));
    const ev = party.out.flatMap((x) => x.trace.flatMap((b) => b.ev));
    expect(ev.some((e) => e.k === 'hate' && e.v.length === 2)).toBe(true);
    // Mutual cover also takes pressure off the tank. Neither hunter should monopolize incoming hits.
    const share = party.sum(x => x.aimed[0]) / party.sum(x => x.aimed[0] + x.aimed[1]);
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
    expect(party.sum(x => x.allyDamageTaken)).toBeGreaterThan(0);
    expect(ev.some(e => e.k === 'regen' && e.relieved && e.i === 1)).toBe(true);
    expect(party.deaths).toBeLessThan(runs(KOBOLD, pol(), hero).deaths);
  });

  it('a Switch hands the attention over and makes the pair take less damage than without (rules before combat-1.4)', () => {
    const sw = runs(KOBOLD, pol({ tempo: 'disciplined' }), withAllies(['npc-striker-2']), 96);
    const off = runs(KOBOLD, pol({ switch: 'off' }), withAllies(['npc-striker-2']), 96);
    expect(sw.sum((x) => x.switches)).toBeGreaterThan(100);
    expect(off.sum((x) => x.switches)).toBe(0);
    expect(sw.taken).toBeLessThan(off.taken);
    const ev = sw.out.flatMap((x) => x.trace.flatMap((b) => b.ev));
    expect(ev.some((e) => e.k === 'switch' && e.from === 0 && e.to === 1)).toBe(true);
    expect(ev.some((e) => e.k === 'switch' && e.from === 1 && e.to === 0)).toBe(true);
  });

  describe("a Switch, today's rules", () => {
    const partner = npc('npc-striker-2');
    /** the same pair on a hunt that starts now; `pair`: damage both of them take a bout */
    const duo = (policy: Partial<HuntingPolicy>, ally = partner, n = 96) => {
      const r = runs(KOBOLD, pol(policy), () => ({ ...hero(), ...huntRules(), party: { role: 'striker', allies: [ally] } }), n);
      return { ...r, pair: r.sum((x) => (x.damageTaken + x.allyDamageTaken) / x.boutsUsed) / n };
    };

    it('hands the attention over, both ways', () => {
      const sw = duo({ tempo: 'disciplined' });
      expect(sw.sum((x) => x.switches)).toBeGreaterThan(100);
      expect(duo({ switch: 'off' }, partner, 16).sum((x) => x.switches)).toBe(0);
      const ev = sw.out.flatMap((x) => x.trace.flatMap((b) => b.ev));
      for (const from of [0, 1]) expect(ev.some((e) => e.k === 'switch' && e.from === from && e.to === 1 - from)).toBe(true);
    });

    it('spares the pair a good part of the damage when both keep a technique ready for it', () => {
      const drilled = { ...partner, chain: ['slant'] };
      const orders: Partial<HuntingPolicy> = { tempo: 'disciplined', chain: ['slant'] };
      const sw = duo(orders, drilled), off = duo({ ...orders, switch: 'off' }, drilled);
      expect(sw.sum((x) => x.linkedHits)).toBeGreaterThan(100);
      expect(sw.pair).toBeLessThan(off.pair * 0.8);
    });

    // By 'combat-1.4' the pair took 21 % more with it (33.1 -> 40.0 a bout). By 'hunt-2' it is a tie a bout over 1200 hunts (32.6 and 32.7),
    // while the pair brings down 8 % more: so 7 % less for each kill.
    it('makes the pair take less damage than without, whatever they have prepared', () => {
      const sw = duo({ tempo: 'disciplined' }, partner, 128), off = duo({ switch: 'off' }, partner, 128);
      expect(sw.pair).toBeLessThan(off.pair);
      const perKill = (r: typeof sw) => r.sum((x) => x.damageTaken + x.allyDamageTaken) / r.sum((x) => Object.values(x.kills).reduce((a, b) => a + b, 0));
      expect(perKill(sw)).toBeLessThan(perKill(off));
    });
  });

  it('a party is far safer than hunting alone where it is dangerous, and kills are shared with a bonus', () => {
    const solo = runs(KOBOLD, pol(), hero, 64, 20);
    const party = runs(KOBOLD, pol(), withAllies(['npc-striker-2']), 64, 20);
    expect(party.deaths).toBeLessThan(solo.deaths);
    expect(party.taken).toBeLessThan(solo.taken * 0.4);
    const kills = party.out.flatMap((x) => x.trace.flatMap((b) => b.ev)).filter((e) => e.k === 'kill');
    const avgXp = kills.reduce((s, e) => s + (e.k === 'kill' ? e.xp : 0), 0) / kills.length;
    const share = (1 + BALANCE.hunting.party.bonusPerMember) / 2;
    expect(avgXp).toBeLessThan(getMonster('ruinKoboldTrooper')!.xp * BALANCE.hunting.xpScale * share * 1.3);
  });

  it('companions carry their HP between settlements and support companions throw potions', () => {
    // Exercise actual emergency aid even if the recruits finish encounters before the first hit.
    const weak = () => {
      const state = makeState({ level: 4, potions: 20, prof: 80, weapon: 'ironSword' });
      state.hp = Math.floor(state.maxHp * 0.3);
      return state;
    };
    const r = simulateHunting({ ...weak(), party: { role: 'striker', allies: [npc('npc-tank-1'), npc('npc-support-1')] } }, area(KOBOLD), pol(), 120, 9);
    expect(Object.keys(r.allyHp).sort()).toEqual(['npc:npc-support-1', 'npc:npc-tank-1']);
    expect(r.aids).toBeGreaterThan(0);
    expect(r.allyDmg).toBeGreaterThan(0);
    const again = simulateHunting({ ...weak(), party: { role: 'striker', allies: [npc('npc-tank-1'), npc('npc-support-1')] } }, area(KOBOLD), pol(), 120, 9);
    expect(again).toEqual(r);
  });
});

describe('timeline as a timetable (A30)', () => {
  it('runs the steps in order whatever the monster does, holds included, while the monster keeps its own cycle', () => {
    const chain = ['slant', 'basic', 'wait', 'vertical', 'basic'];
    const r = runs(KOBOLD, pol({ swordSkills: 'opportunistic', chain }), hero, 24, 40);
    const want = chain.map((s) => (s === 'basic' ? 'basic' : s === 'wait' ? 'wait' : `skill:${s}`));
    let fights = 0;
    for (const b of r.out.flatMap((x) => x.trace)) {
      // per fight: the character's actions follow the timetable from its first step (a Switch can jump ahead, none here)
      const parts = b.ev.reduce<(typeof b.ev)[]>((acc, e) => { if (e.k === 'enc') acc.push([]); else acc.at(-1)?.push(e); return acc; }, []);
      for (const ev of parts) {
        const acts = ev.filter((e) => e.k === 'act' && !('i' in e && e.i)).map((e) => (e.k === 'act' ? (e.a === 'skill' ? `skill:${e.ss}` : e.a) : ''));
        if (acts.length < chain.length) continue;
        fights += 1;
        acts.forEach((a, n) => expect(a).toBe(want[n % want.length]));
        // the monster winds up on its own cycle meanwhile
        expect(ev.some((e) => e.k === 'wind')).toBe(true);
      }
    }
    expect(fights).toBeGreaterThan(3);
  });
});

describe('one set of rules for every hunter (A32)', () => {
  const evOf = (r: HuntResult[]) => r.flatMap((x) => x.trace.flatMap((b) => b.ev));

  it('companions run their own timelines as timetables, holds included, from their position\'s opening', () => {
    const tank = { ...npc('npc-tank-1'), chain: ['slant', 'wait', 'basic'], position: 'anchor' as const };
    const r = runs(KOBOLD, pol(), () => ({ ...hero(), party: { role: 'striker', allies: [tank] } }), 3, 40);
    const want = ['skill:slant', 'wait', 'basic'];
    let fights = 0;
    for (const b of r.out.flatMap((x) => x.trace)) {
      const parts = b.ev.reduce<(typeof b.ev)[]>((acc, e) => { if (e.k === 'enc') acc.push([]); else acc.at(-1)?.push(e); return acc; }, []);
      for (const ev of parts) {
        // a Switch can pull a technique step forward but never reorders the timeline
        const acts = ev.filter((e) => e.k === 'act' && e.i === 1).map((e) => (e.k === 'act' ? (e.a === 'skill' ? `skill:${e.ss}` : e.a) : ''));
        if (acts.length < 3) continue;
        fights += 1;
        acts.forEach((x, k) => expect(x).toBe(want[k % 3]));
      }
    }
    expect(fights).toBeGreaterThan(3);
  });

  it('a Switch follows the rotation: a partner steps in only when its own next step is a technique due within the window', () => {
    const striker = npc('npc-striker-2');
    // the companion's timeline never holds a technique: no Switch can reach it
    const noTech = runs(KOBOLD, pol({ chain: ['slant', 'basic'] }), () => ({ ...hero(), party: { role: 'striker', allies: [{ ...striker, chain: ['basic'] }] } }));
    expect(evOf(noTech.out).some((e) => e.k === 'switch' && e.to === 1 && !e.cover)).toBe(false);
    // a timeline of techniques picks up the hand-over, and the handed-over technique is marked
    const tech = runs(KOBOLD, pol({ chain: ['slant', 'basic'] }), () => ({ ...hero(), party: { role: 'striker', allies: [{ ...striker, chain: ['slant', 'vertical'] }] } }));
    const ev = evOf(tech.out);
    expect(ev.filter((e) => e.k === 'switch' && e.from === 0 && e.to === 1).length).toBeGreaterThan(20);
  });

  it('technique side effects take hold: bleeding, lowered defence, pushed-back blows', () => {
    const dagger = runs(KOBOLD, pol({ chain: ['daggerVitalThrust', 'basic'] }), () => makeState({ level: 6, potions: 20, prof: 160, weapon: 'ironDagger' }), 3, 60);
    const ev = evOf(dagger.out);
    expect(ev.some((e) => e.k === 'dot' && e.dmg > 0)).toBe(true);
    expect(ev.some((e) => e.k === 'hit' && e.fx === 'bleed')).toBe(true);
    const mace = runs(KOBOLD, pol({ chain: ['maceDownswing', 'basic', 'basic'] }), () => makeState({ level: 6, potions: 20, prof: 160, weapon: 'ironMace' }), 3, 60);
    expect(evOf(mace.out).some((e) => e.k === 'hit' && e.fx === 'armorBreak')).toBe(true);
  });

  it('a solo style earns its evasion alone; a team style pays off only with partners', () => {
    const solo = runs(KOBOLD, pol({ style: 'rapierFence' }), () => makeState({ level: 6, potions: 20, prof: 160, weapon: 'ironRapier' }));
    const team = runs(KOBOLD, pol({ style: 'rapierFlurry' }), () => makeState({ level: 6, potions: 20, prof: 160, weapon: 'ironRapier' }));
    expect(solo.taken).toBeLessThan(team.taken);
  });
});
