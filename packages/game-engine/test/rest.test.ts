import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS, shopWeapon, type HuntingAreaDef } from '@aincrad/game-data';
import {
  DEFAULT_POLICY, HUNT_RULES_VERSION, STARTING_POLICY, calmLine, decideEmergency, fieldSuggestion, huntRules, mergeCampReport, npcAlly, restForecast, restsBelow, selfCareMultiplier, simulateHunting,
  type CampReport, type HuntResult, type HuntState, type HuntingPolicy, type TraceBout,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

/** A48: a hunter recovers outside, and how that is paid for; combat wears the nerves down, food and fishing mend them. */
const R = BALANCE.hunting.rest, PSY = BALANCE.psyche;
const west = area('f1-west-field');
const quiet = (a: HuntingAreaDef): HuntingAreaDef => ({ ...a, encounterChance: 0 });
const hunter = (extra: Partial<HuntState> = {}): HuntState =>
  ({ ...makeState({ level: 5, weapon: shopWeapon('oneHandedSword', 1).id, prof: 120, armorDef: BALANCE.gear.firstArmor, potions: 5 }), ...huntRules(), knowledge: {}, knowledgeCounts: {}, ...extra });
const hurt = (fraction: number, extra: Partial<HuntState> = {}) => { const s = hunter(extra); return { ...s, hp: Math.round(s.maxHp * fraction) }; };
const strained = (stress: number, extra: Partial<HuntState> = {}): HuntState => hunter({ familiarity: { patterns: {}, weapons: {}, psyche: { stress } }, ...extra });
const stress = (s: HuntState) => s.familiarity.psyche?.stress ?? 0;
const rested = (p: Partial<HuntingPolicy> = {}): HuntingPolicy => ({ ...STARTING_POLICY, ...p });
/** companions beside the hunter, each at a share of its HP */
const team = (...hp: number[]): NonNullable<HuntState['party']> => ({ role: 'striker', leader: true,
  allies: ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].slice(0, hp.length)
    .map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!)).map((a, j) => ({ ...a, hp: Math.round(a.maxHp * hp[j]!) })) });
const campOf = (b: TraceBout) => b.ev.find((e) => e.k === 'camp') as Extract<TraceBout['ev'][number], { k: 'camp' }> | undefined;
/** many hunts, added up */
function hunts(n: number, bouts: number, a: HuntingAreaDef, policy: HuntingPolicy, mk: () => HuntState = hunter) {
  const runs = Array.from({ length: n }, (_, i) => simulateHunting(mk(), a, policy, bouts, i * 7919 + 1, { traceBouts: bouts }));
  const camp = runs.reduce<CampReport | undefined>((acc, r) => mergeCampReport(acc, r.camp), undefined)!;
  return { runs, camp, bouts: camp.hunted + camp.settled + camp.rested };
}

describe('resting between fights (A48)', () => {
  it('takes time to prepare before it does any good, and ends when the hunter is back on its feet', () => {
    const s = hurt(0.5);
    const r = simulateHunting(s, quiet(west), rested(), 60, 5, { traceBouts: 60 });
    const camp = r.trace.map(campOf);
    expect(camp.slice(0, R.setup).map((c) => c?.setup)).toEqual(Array.from({ length: R.setup }, (_, i) => R.setup - i));
    expect(camp[R.setup]?.setup).toBeUndefined();
    const gain = (i: number) => r.trace[i]!.ev.reduce((sum, e) => sum + (e.k === 'regen' && !e.i ? e.gain : 0), 0);
    // still looking for a place: no faster than on its feet; settled in: several times as fast
    expect(gain(0)).toBe(gain(1));
    expect(gain(R.setup)).toBeGreaterThan(gain(0) * 2);
    const last = camp.findIndex((c) => c?.over);
    expect(last).toBeGreaterThan(R.setup);
    expect((r.trace[last]!.h0 + gain(last)) / s.maxHp * 100).toBeGreaterThanOrEqual(R.until);
    // and then the hunt goes on
    expect(camp.slice(last + 1).every((c) => c === undefined)).toBe(true);
    expect(r.state.phase).toBe('hunting');
    expect(r.camp).toMatchObject({ rests: 1, settled: R.setup, found: 0 });
  });

  it('takes as long as the settings say it will', () => {
    const breath = BALANCE.hunting.regenPerBout, seconds = BALANCE.hunting.boutSeconds;
    for (const from of [20, 40, 60, 80, 89]) {
      const s = hurt(from / 100 - breath);
      const { camp } = simulateHunting(s, quiet(west), rested({ restAt: 90 }), 60, 5);
      const told = restForecast(from, 1, selfCareMultiplier(s.attributes));
      expect({ settling: camp.settled * seconds, resting: camp.rested * seconds }, `from ${from} %`).toEqual({ settling: told.settling, resting: told.resting });
      expect(told.to).toBeGreaterThanOrEqual(R.until);
    }
    // the shorter the way back, the dearer every point of it
    const price = (from: number) => { const f = restForecast(from); return (f.settling + f.resting) / (f.to - from); };
    expect(price(90)).toBeGreaterThan(price(60) * 2);
  });

  it.each([60, 80, 90])('goes into no fight of its own at or below a rest line of %i %%', (line) => {
    const { runs } = hunts(12, 240, { ...west, encounterChance: 1 }, rested({ restAt: line }));
    let fights = 0;
    for (const b of runs.flatMap((r) => r.trace)) {
      if (campOf(b) || b.phase !== 'hunting') continue; // being found is not the hunter's choice
      let hp = b.h0;
      for (const e of b.ev) {
        if (e.k === 'enc' && !e.continuing) { fights++; expect(hp / b.maxHp * 100).toBeGreaterThan(line - 0.5); }
        else if ('h' in e && typeof e.h === 'number' && !('i' in e && e.i) && !('tgt' in e && e.tgt)) hp = e.h;
      }
    }
    expect(fights).toBeGreaterThan(200);
  });

  it('costs whoever rests at every scratch their time', () => {
    const share = (restAt: number) => { const h = hunts(16, 480, west, rested({ restAt, breakAt: null })); return { preparing: h.camp.settled / h.bouts, hunting: h.camp.hunted / h.bouts }; };
    const low = share(50), high = share(90);
    expect(high.preparing).toBeGreaterThan(low.preparing * 1.5);
    expect(high.hunting).toBeLessThan(low.hunting);
  });

  it('is never quite safe, and less so on dangerous ground', () => {
    // hunters who do nothing but rest: hurt again whenever they have recovered
    const foundPerBout = (risk: HuntingAreaDef['risk']) => {
      let found = 0, bouts = 0;
      for (let i = 0; i < 400; i++) {
        const r = simulateHunting(hurt(0.3), { ...west, risk, encounterChance: 1 }, rested(), R.setup + 3, i * 31 + 7);
        found += r.camp.found; bouts += r.camp.settled + r.camp.rested;
      }
      return found / bouts;
    };
    const low = foundPerBout('low'), uncertain = foundPerBout('uncertain'), high = foundPerBout('high');
    expect(low).toBeGreaterThan(0);
    expect(uncertain).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(uncertain);
    // still far below the meetings of someone who is hunting (every bout here)
    expect(high).toBeLessThan(0.2);
  });

  it('starts over after being found', () => {
    const runs = Array.from({ length: 300 }, (_, i) => simulateHunting(strained(70), { ...west, risk: 'high', encounterChance: 1 }, rested(), 12, i + 1, { traceBouts: 12 }));
    let checked = 0;
    for (const r of runs) r.trace.forEach((b, i) => {
      const next = r.trace[i + 1];
      if (!next || !campOf(b) || !b.ev.some((e) => e.k === 'enc') || !campOf(next)) return;
      checked++;
      expect(campOf(next)!.setup).toBe(R.setup);
    });
    expect(checked).toBeGreaterThan(10);
  });

  it('is for the hurt: whoever drank itself back over its line on the run hunts on', () => {
    const after = { rests: 0, hunts: 0 };
    for (const potionAt of [50, 0]) for (let seed = 1; seed <= 150; seed++) {
      // told never to rest for HP: only the line for no new fights (25 %) and the forced rest are left
      const policy = rested({ restAt: 0, disengageAt: 25, retreatAt: 25, potionAt });
      const r = simulateHunting(hurt(0.3), west, policy, 2, seed * 7919, { traceBouts: 2 });
      const [fight, next] = r.trace;
      if (!next || !fight!.ev.some((e) => e.k === 'flee' && e.ok)) continue;
      const breath = next.ev.find((e) => e.k === 'regen' && !e.i) as { h: number } | undefined, hp = breath?.h ?? next.h0, pct = hp / r.state.maxHp * 100;
      const low = pct <= restsBelow(policy, 5 - r.potionsUsed) || pct <= BALANCE.hunting.field.forcedRest * 100;
      expect(!!campOf(next), `seed ${seed}: ${pct.toFixed(0)} %`).toBe(low);
      after[low ? 'rests' : 'hunts']++;
    }
    expect(after.rests).toBeGreaterThan(5);
    expect(after.hunts).toBeGreaterThan(5);
  });

  it('sends the hurt home only if told to, and stays at the potion line when no potion is left', () => {
    const at = (fraction: number, potions: number, policy: Partial<HuntingPolicy>) =>
      simulateHunting({ ...hurt(fraction), potions }, quiet(west), { ...DEFAULT_POLICY, restAt: 0, ...policy }, 1, 3).state;
    expect(at(0.3, 5, { recoverIn: 'town' }).phase).toBe('returning');
    expect(at(0.3, 5, { recoverIn: 'field' })).toMatchObject({ phase: 'hunting', camp: { reason: 'rest' } });
    expect(at(0.3, 5, {})).toMatchObject({ phase: 'hunting', camp: { reason: 'rest' } });
    // after its first breath at about 48 %: above the line for taking no new fight (40), below the one for drinking (50)
    expect(at(0.42, 5, {}).camp).toBeUndefined();
    expect(at(0.42, 0, {})).toMatchObject({ phase: 'hunting', camp: { reason: 'rest' } });
  });

  it('comes out the same however the time is cut', () => {
    const start = () => strained(55, { life: { cooking: 60, fishing: 40 }, pantry: { boarMeat: 6 }, knowledge: { 'map:f1-west-field:2.2': 'verified' } });
    const policy = rested({ breakAt: 60 });
    for (const seed of [3, 11, 29]) {
      const whole = simulateHunting(start(), west, policy, 400, seed);
      let state = start(), rng = seed, camp: CampReport | undefined, left = 400, last: HuntResult | undefined;
      while (left > 0 && (!last || last.outcome === 'continue')) {
        last = simulateHunting(state, west, policy, Math.min(left, 7), rng);
        state = last.state; rng = last.rngState; left -= last.boutsUsed;
        camp = mergeCampReport(camp, last.camp);
      }
      expect(state).toEqual(whole.state);
      expect(camp).toEqual(whole.camp);
    }
  });
});

describe('the strain of fighting (A48)', () => {
  /** stress per bout spent hunting, with nothing that relieves it */
  const strain = (level: number, ground: HuntingAreaDef = west, combatRules: string = HUNT_RULES_VERSION) => {
    const h = hunts(12, 160, ground, rested({ breakAt: null }), () => ({ ...hunter(), ...pick(makeState({ level, weapon: shopWeapon('oneHandedSword', 1).id, prof: level * 24, armorDef: BALANCE.gear.firstArmor, potions: 5 })), combatRules }));
    return h.runs.reduce((a, r) => a + r.psyche.stressGained, 0) / h.camp.hunted;
  };
  const pick = ({ level, maxHp, hp, weapon, weaponSkill, armorDef, attributes }: HuntState) => ({ level, maxHp, hp, weapon, weaponSkill, armorDef, attributes });

  it('comes from fighting, and weaker opponents cost less of it', () => {
    expect(simulateHunting(strained(30), quiet(west), rested({ breakAt: null }), 100, 1).psyche.stressGained).toBeLessThan(2);
    const equal = strain(2), above = strain(8);
    expect(equal).toBeGreaterThan(0);
    expect(above).toBeLessThan(equal * 0.7);
  });

  it('is there in every fight, however weak the opponent, and a camp calms faster for it (A87)', () => {
    const was = (level: number, ground?: HuntingAreaDef) => strain(level, ground, 'hunt-3');
    // far below the hunter's level it used to come to next to nothing
    expect(strain(8)).toBeGreaterThan(was(8) * 3);
    expect(strain(5)).toBeGreaterThan(was(5) * 2.5);
    const camp = (combatRules: string) => simulateHunting(strained(62, { combatRules }), quiet(west), rested(), 480, 9).camp;
    expect(camp('hunt-4').rested).toBeLessThan(camp('hunt-3').rested * 0.5);
  });

  it('is relieved at camp once the line is reached, sooner with food and a rod', () => {
    const length = (extra: Partial<HuntState>) => {
      const r = simulateHunting(strained(62, extra), quiet(west), rested(), 480, 9, { traceBouts: 480 });
      expect(r.camp.breaks).toBe(1);
      const over = r.trace.findIndex((b) => campOf(b)?.over);
      expect(over).toBeGreaterThan(0);
      // down to the calm line, and since then it has only walked about
      expect(stress(r.state)).toBeLessThanOrEqual(calmLine(PSY.camp.defaultAt) + PSY.gain.perFieldBout * (480 - over) + 1e-6);
      return { bouts: over, r };
    };
    const plain = length({}), fed = length({ pantry: { saltTrout: 1 } });
    const cook = length({ life: { cooking: 60 }, pantry: { boarMeat: 4 } });
    const angler = length({ life: { cooking: 60, fishing: 60 }, pantry: { boarMeat: 4 }, knowledge: waterKnown });
    expect(fed.bouts).toBeLessThan(plain.bouts);
    expect(cook.bouts).toBeLessThan(plain.bouts);
    expect(angler.bouts).toBeLessThan(cook.bouts);
    // what was carried is eaten, what was hunted is cooked and used up, what was caught comes along
    expect(fed.r.camp).toMatchObject({ eaten: { saltTrout: 1 }, used: { saltTrout: 1 } });
    expect(fed.r.state.pantry?.saltTrout).toBe(0);
    expect(cook.r.camp.cooked.emberSkewer).toBeGreaterThan(0);
    expect(cook.r.camp.used.boarMeat).toBeGreaterThan(0);
    expect(cook.r.state.life!.cooking).toBeGreaterThan(60);
    expect(angler.r.camp.caught.riverTrout).toBeGreaterThan(0);
    expect(angler.r.drops.riverTrout).toBe(angler.r.camp.caught.riverTrout);
    // a better meal brought along is eaten when it is needed, even by a cook; what was made for home is never cooked out here (A52)
    for (const combatRules of ['hunt-2', HUNT_RULES_VERSION]) {
      const packed = length({ life: { cooking: 60 }, pantry: { boarMeat: 4, creamBread: 1 }, combatRules });
      expect(packed.r.camp).toMatchObject({ eaten: { creamBread: 1 }, cooked: {} });
      expect(packed.bouts).toBeLessThan(length({ life: { cooking: 60 }, pantry: { boarMeat: 4 }, combatRules }).bouts);
    }
    const raw = length({ life: { cooking: 1000, fishing: 1000 }, pantry: { rye: 4, blackBread: 0, cream: 4, slimeCore: 4 }, knowledge: waterKnown });
    expect(raw.r.camp.cooked).toEqual({});
    expect(raw.r.camp.used).toEqual({});
    // without the skill nobody cooks, and raw meat calms nobody
    expect(length({ pantry: { boarMeat: 4 } }).r.camp).toMatchObject({ cooked: {}, eaten: {}, used: {} });
  });
  const waterKnown = Object.fromEntries(west.map.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'W' ? [[`map:${west.id}:${x}.${y}`, 'verified' as const]] : []))));

  it('ends the hunt at the limit when the player wants no breaks', () => {
    const r = simulateHunting(strained(PSY.limit), quiet(west), rested({ breakAt: null }), 1, 4);
    expect(r.state.phase).toBe('returning');
    expect(r.stopReason).toBe('limit');
    // the same strain with a line set: a break instead
    expect(simulateHunting(strained(PSY.limit - 1), quiet(west), rested(), 1, 4).state).toMatchObject({ phase: 'hunting', camp: { reason: 'stress' } });
  });

  it('gets the outnumbered surrounded: a clear head sees the ring coming, a strained one does not', () => {
    const field = { ...west, encounterChance: 1, surroundChance: 1 };
    const caught = (level: number, mates = 0) => {
      let rings = 0, slipped = 0;
      for (let i = 0; i < 300; i++) {
        const r = simulateHunting(strained(level, mates ? { party: team(...Array<number>(mates).fill(1)) } : {}), field, rested({ breakAt: null, restAt: 0 }), 1, i * 17 + 3, { traceBouts: 1 });
        slipped += r.camp.ringsSlipped;
        rings += r.trace[0]!.ev.filter((e) => e.k === 'enc' && (e.pack ?? 1) >= 3 && !e.continuing).length;
      }
      return { rings, slipped };
    };
    const calm = caught(10), tense = caught(88);
    expect(calm.slipped).toBeGreaterThan(50);
    expect(tense.slipped).toBeLessThan(calm.slipped);
    // three are too many for two as well; three hunters have nothing to slip out of
    expect(caught(10, 1).slipped).toBeGreaterThan(50);
    expect(caught(10, 2)).toMatchObject({ slipped: 0, rings: expect.any(Number) });
    expect(caught(10, 2).rings).toBeGreaterThan(100);
  });
});

describe('getting away (A48)', () => {
  const lines = { hpPct: 20, returning: false, scouting: false, scoutRetryDue: false, crystalAt: null, retreatAt: 25, potionAt: 50,
    crystals: 0, crystalAllowed: true, potions: 2, potionActive: false, react: () => true } as const;

  it('runs first, as ordered; caught, it drinks and then runs on', () => {
    expect(decideEmergency(lines)).toMatchObject({ action: 'retreat', reasons: ['retreatLine'] });
    expect(decideEmergency({ ...lines, caught: true })).toMatchObject({ action: 'potion', reasons: ['potionLine'] });
    expect(decideEmergency({ ...lines, caught: true, potionActive: true })).toMatchObject({ action: 'retreat' });
    expect(decideEmergency({ ...lines, caught: true, potions: 0 })).toMatchObject({ action: 'retreat' });
    // never told to drink: it does not
    expect(decideEmergency({ ...lines, caught: true, potionAt: 0 })).toMatchObject({ action: 'retreat' });
  });

  it('gains ground with every try', () => {
    // one long flight after another from the same kind of enemy: the first tries fail more often than the later ones
    const tries = [0, 0, 0, 0], works = [0, 0, 0, 0];
    for (let i = 0; i < 900; i++) {
      const r = simulateHunting({ ...hurt(0.24), potions: 0 }, { ...west, encounterChance: 1, risk: 'low' }, rested({ restAt: 0, disengageAt: 0, retreatAt: 90, potionAt: 0 }), 1, i * 13 + 5, { traceBouts: 1 });
      let n = 0;
      for (const e of r.trace[0]!.ev) {
        if (e.k === 'enc' && !e.continuing) n = 0;
        if (e.k !== 'flee' || n > 3) continue;
        tries[n]!++; works[n]! += +e.ok; n++;
      }
    }
    expect(tries[0]).toBeGreaterThan(100);
    expect(works[2]! / tries[2]!).toBeGreaterThan(works[0]! / tries[0]! + 0.08);
  });
});

describe('hunting in company (A48)', () => {
  it('rests for a hurt companion as for the hunter itself, once, and gets the fallen up', () => {
    const stops = (...hp: number[]) => simulateHunting(hunter({ party: team(...hp) }), quiet(west), rested({ restAt: 80 }), 1, 3).state.camp?.reason;
    expect(stops(1)).toBeUndefined();
    expect(stops(0.4)).toBe('rest'); // between the two of them, less than 80 %
    expect(stops(0.4, 1, 1, 1, 1)).toBeUndefined(); // five others can hold the line
    expect(stops(0.4, 0.5, 0.6, 1, 1)).toBe('rest');
    const s = hunter({ party: team(0) }), mate = s.party!.allies[0]!;
    const r = simulateHunting(s, quiet(west), rested(), 60, 3);
    expect(r.camp.rests).toBe(1);
    expect(r.state.camp).toBeUndefined();
    expect(r.allyHp[mate.key]! / mate.maxHp * 100).toBeGreaterThanOrEqual(R.until - 5);
  });

  it('is no more dangerous for two than for one', () => {
    const marsh = HUNTING_AREAS['f1-reed-marsh']!;
    const dead = (...hp: number[]) => Array.from({ length: 50 }, (_, i) =>
      simulateHunting(hunter({ level: 6, ...(hp.length && { party: team(...hp) }) }), marsh, rested(), 240, i * 7919 + 1).outcome).filter((o) => o === 'dead').length;
    const alone = dead(), two = dead(1), three = dead(1, 1);
    expect({ alone, two, three }).toEqual({ alone: expect.any(Number), two: expect.any(Number), three: expect.any(Number) });
    expect(alone).toBeLessThanOrEqual(5);
    expect(two).toBeLessThanOrEqual(alone + 2);
    expect(three).toBeLessThanOrEqual(two + 1);
  }, 60_000);

  it('breaks away at the potion line once nobody has a potion left, whatever the size of the party', () => {
    const field = { ...west, encounterChance: 1, risk: 'low' as const };
    const flights = (potions: number, ...hp: number[]) => Array.from({ length: 150 }, (_, i) =>
      simulateHunting({ ...hurt(0.42, hp.length ? { party: team(...hp) } : {}), potions }, field, rested({ restAt: 0, disengageAt: 0, retreatAt: 25, potionAt: 50 }), 1, i * 13 + 5, { traceBouts: 1 }))
      .filter((r) => r.trace[0]!.ev.some((e) => e.k === 'flee')).length;
    for (const party of [[], [1], [1, 1]]) expect(flights(0, ...party), `${party.length + 1} hunters`).toBeGreaterThan(flights(5, ...party) + 40);
  });
});

describe('the party at camp (A48)', () => {
  const company = (stressed: number): HuntState => {
    const ally = npcAlly(NPC_ADVENTURERS.find((n) => n.id === 'npc-tank-1')!);
    return hunter({ party: { role: 'striker', leader: true, allies: [{ ...ally, mind: { ...ally.mind!, stress: stressed } }] } });
  };

  it('rests when a hired companion is close to asking to go home, and goes on once they are well clear of it', () => {
    const fresh = simulateHunting(company(10), quiet(west), rested(), 1, 2);
    expect(fresh.state.camp).toBeUndefined();
    const tired = simulateHunting(company(PSY.npcRestAbove - 2), quiet(west), rested(), 480, 2, { traceBouts: 480 });
    expect(tired.camp.breaks).toBe(1);
    expect(tired.trace.some((b) => campOf(b)?.over)).toBe(true);
    expect(Object.values(tired.allyStress)[0]).toBeLessThan(PSY.npcRestAbove - PSY.camp.companionRelief);
    // a player who wants no breaks gets none
    expect(simulateHunting(company(PSY.npcRestAbove - 2), quiet(west), rested({ breakAt: null }), 1, 2).state.camp).toBeUndefined();
  });

  it('keeps watch in turns: the more there are, the sooner everyone has come to rest', () => {
    // a ground without a camp spot, which one would come across sooner or later
    const bare = { ...quiet(west), map: west.map.map((row) => row.replaceAll('C', 'G')) };
    const resting = (companions: number) => {
      const s = strained(PSY.camp.defaultAt, companions ? { party: team(...Array.from({ length: companions }, () => 1)) } : {});
      const { camp } = simulateHunting(s, bare, rested(), 480, 3);
      expect(camp).toMatchObject({ breaks: 1, rests: 0, found: 0 });
      return camp.rested;
    };
    // every round outside costs a little, those of settling in included
    const outside = PSY.gain.perFieldBout;
    for (const n of [0, 1, 3, 5]) {
      const ease = PSY.relief.hiddenRestBout * (1 + PSY.camp.watch * n) - outside;
      expect(resting(n), `${n} companions`).toBe(Math.ceil((PSY.camp.relief + R.setup * outside) / ease - 1e-9));
    }
  });

  it('gives a companion past its limit a rest with everybody else, and loses it where there is to be none', () => {
    const worn = PSY.npcRestAbove + 1;
    const stays = simulateHunting(company(worn), quiet(west), rested(), 480, 2);
    expect(stays.left).toEqual([]);
    expect(stays.camp.breaks).toBe(1);
    expect(stays.state.party!.allies[0]!.mind!.stress).toBeLessThan(PSY.npcRestAbove - PSY.camp.companionRelief);

    // three set out without breaks, one of them worn out: it goes home after the first round, and the hunt goes on without it
    const three = team(1, 1);
    three.allies[0]!.mind = { ...three.allies[0]!.mind!, stress: worn };
    const [gone, other] = three.allies as [typeof three.allies[number], typeof three.allies[number]];
    const goes = simulateHunting(hunter({ party: three }), quiet(west), rested({ breakAt: null }), 40, 2, { traceBouts: 40 });
    expect(goes.left).toEqual([gone.key]);
    expect(goes.allyStress[gone.key]).toBeGreaterThan(PSY.npcRestAbove);
    expect(goes.allyHp[gone.key]).toBe(gone.maxHp);
    expect(goes.state.party!.allies.map((a) => a.key)).toEqual([other.key]);
    expect(goes.state.formation!.roster).toEqual(['self', other.key]);
    expect(goes.trace.map((b) => b.party!.length)).toEqual([2, ...Array.from({ length: 39 }, () => 1)]);
    expect(goes).toMatchObject({ outcome: 'continue', camp: { breaks: 0 } });
  });

  it('hands the orders back when the captain is the one who goes home', () => {
    const captain = NPC_ADVENTURERS.find((n) => n.id === 'npc-tank-1')!;
    const s = company(PSY.npcRestAbove + 1);
    s.party!.command = fieldSuggestion(captain, 'striker');
    expect(simulateHunting(s, quiet(west), rested(), 1, 2).state.party!.command).toBeDefined();
    // the last companion gone, there is no party left to lead
    expect(simulateHunting(s, quiet(west), rested({ breakAt: null }), 1, 2).state.party).toBeUndefined();
    s.party!.allies.push(...team(1, 1).allies.slice(1));
    const left = simulateHunting(s, quiet(west), rested({ breakAt: null }), 1, 2).state.party!;
    expect(left.allies).toHaveLength(1);
    expect(left).toMatchObject({ leader: true });
    expect(left.command).toBeUndefined();
  });
});
