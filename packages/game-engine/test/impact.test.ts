import { describe, expect, it } from 'vitest';
import { BALANCE, ENCOUNTERS, SWORD_SKILLS } from '@aincrad/game-data';
import { runCombat, type CombatEvent } from '../src/combat.ts';
import { applyImpact, bodyImpactFactor, freshPoise, IMPACT_RULES_VERSION, phaseFactor, poiseProfile, skillImpactOf, weaponImpactOf } from '../src/impact.ts';
import { bossRaid, PARTY6 } from './boss.helpers.ts';
import { party } from './combat.helpers.ts';

const base = BALANCE.creation.baseAttribute;
const attrs = (o: Record<string, number> = {}) => ({ strength: base, guarding: base, skillExecution: base, ...o }) as never;
const skill = (id: string) => SWORD_SKILLS.find((s) => s.id === id)!;

describe('R1.6b Phase B impact primitives', () => {
  it('impact comes from weapon, technique and body, not from damage', () => {
    expect(weaponImpactOf('mace')).toBeGreaterThan(weaponImpactOf('oneHandedSword'));
    expect(weaponImpactOf('oneHandedSword')).toBeGreaterThan(weaponImpactOf('dagger'));
    expect(skillImpactOf(skill('maceQuake'))).toBeGreaterThan(skillImpactOf(skill('slant')));
    // a multi-hit flurry lands many light blows, not one heavy one
    const twin = skill('rapierTwinThrust');
    expect(skillImpactOf(twin)).toBeLessThan(twin.power);
    expect(bodyImpactFactor(attrs({ strength: base + 5 }))).toBeGreaterThan(bodyImpactFactor(attrs()));
    expect(bodyImpactFactor(attrs({ strength: base + 99 }))).toBe(BALANCE.combat.impact.bodyMax);
  });

  it('enemies differ: ordinary monsters break sooner than elites, large enemies and bosses', () => {
    const wolf = poiseProfile('forestWolf', false), sentinel = poiseProfile('ruinKoboldSentinel', false), lord = poiseProfile('koboldLord', true);
    expect(wolf.cls).toBe('ordinary');
    expect(sentinel.cls).toBe('elite');
    expect(lord.cls).toBe('boss');
    expect(wolf.max).toBeLessThan(sentinel.max);
    expect(sentinel.max).toBeLessThan(lord.max);
    expect(lord.refractoryMs).toBeGreaterThan(sentinel.refractoryMs);
  });

  it('what the enemy is doing changes what it absorbs', () => {
    expect(phaseFactor({ phase: 'prep', breakable: true })).toBeGreaterThan(phaseFactor({ phase: 'idle' }));
    expect(phaseFactor({ phase: 'prep', breakable: false })).toBeLessThan(1);
    expect(phaseFactor({ phase: 'prep', committed: true })).toBeLessThan(phaseFactor({ phase: 'prep', breakable: false }));
  });

  it('a pile-up of simultaneous blows is bounded, and a broken poise is refractory', () => {
    const prof = poiseProfile('koboldLord', true);
    const p = freshPoise();
    let counted = 0;
    for (let i = 0; i < 48; i++) counted += applyImpact(p, prof, 1000, 3, false).counted;
    expect(counted).toBeLessThan(3 / (1 - BALANCE.combat.impact.crowdFalloff) + 1e-6);
    const q = freshPoise();
    const first = applyImpact(q, { ...prof, max: 2 }, 0, 5, true);
    expect(first.breaks).toBe(true);
    // the next full gauge inside the stagger plus refractory time breaks nothing
    expect(applyImpact(q, { ...prof, max: 2 }, prof.staggerMs + 1000, 5, true).breaks).toBe(false);
    expect(applyImpact(q, { ...prof, max: 2 }, prof.staggerMs + prof.refractoryMs + 1, 5, true).breaks).toBe(true);
  });
});

const staggerSpans = (events: CombatEvent[]) => events.flatMap((e) => (e.k === 'stagger' ? [{ u: e.u, from: e.t, until: e.until, kind: e.kind }] : []));

describe('R1.6b Phase B impact and poise in the spatial engine (combat-1.3)', () => {
  const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 1, rules: IMPACT_RULES_VERSION });
  const r = runCombat(init, [], init.maxTicks, 1);
  const boss = r.state.units.find((u) => u.boss)!;
  const spans = staggerSpans(r.events).filter((s) => s.u === boss.id);

  it('ordinary Sword Skills only make a boss flinch, rarely; they never disable it', () => {
    expect(r.state.outcome).toBe('won');
    const flinches = spans.filter((s) => s.kind === 'flinch');
    const gap = BALANCE.combat.impact.profiles.boss!.refractoryMs / BALANCE.combat.tickMs;
    for (let i = 1; i < flinches.length; i++) expect(flinches[i]!.from - flinches[i - 1]!.from).toBeGreaterThanOrEqual(gap);
    const staggered = spans.reduce((a, s) => a + (s.until - s.from), 0);
    expect(staggered / r.state.tick).toBeLessThan(0.15);
  });

  it('the major stagger comes only from a counter after the cooperative parry, and is never extended', () => {
    const majors = spans.filter((s) => s.kind === 'major');
    expect(majors.length).toBeGreaterThan(0);
    for (const m of majors) expect(r.events.some((e) => e.k === 'counter' && e.t === m.from && e.res === 'stagger')).toBe(true);
    const B = BALANCE.combat.boss;
    for (let i = 1; i < majors.length; i++) expect(majors[i]!.from).toBeGreaterThanOrEqual(majors[i - 1]!.until + B.staggerImmunityMs / BALANCE.combat.tickMs);
    // no flinch lands inside a major stagger or its immunity
    for (const m of majors) expect(spans.some((s) => s.kind === 'flinch' && s.from >= m.from && s.from < m.until + B.staggerImmunityMs / BALANCE.combat.tickMs)).toBe(false);
  });

  it('chains and Switch work on an enemy that is not staggered', () => {
    let switches = 0, onSteady = 0;
    for (const enc of ENCOUNTERS.filter((e) => !e.boss)) for (const seed of [1, 2]) {
      const pi = { ...party(enc.id, { seed, npcs: PARTY6 }), rulesVersion: IMPACT_RULES_VERSION };
      const pr = runCombat(pi, [], pi.maxTicks, 1);
      const sp = staggerSpans(pr.events);
      for (const e of pr.events) if (e.k === 'switch') {
        switches++;
        if (!sp.some((s) => s.u === e.target && s.from <= e.t && e.t < s.until)) onSteady++;
      }
    }
    expect(switches).toBeGreaterThan(0);
    expect(onSteady / switches).toBeGreaterThan(0.5);
  });

  it('a Sword Skill no longer staggers an ordinary enemy by itself every time', () => {
    const pi = { ...party(ENCOUNTERS.find((e) => !e.boss)!.id, { seed: 1, npcs: PARTY6 }), rulesVersion: IMPACT_RULES_VERSION };
    const pr = runCombat(pi, [], pi.maxTicks, 1);
    const skillHits = pr.events.filter((e) => e.k === 'hit' && e.skill && e.res !== 'clash').length;
    const staggers = pr.events.filter((e) => e.k === 'stagger').length;
    expect(skillHits).toBeGreaterThan(0);
    expect(staggers).toBeLessThan(skillHits);
  });

  it('is deterministic', () => {
    const i2 = bossRaid({ parties: 2, npcs: PARTY6, seed: 3, rules: IMPACT_RULES_VERSION });
    expect(JSON.stringify(runCombat(i2, [], 600, 1).events)).toBe(JSON.stringify(runCombat(i2, [], 600, 1).events));
  });
});
