import { getMonster } from './monsters.ts';

/**
 * Server-only combat content: ability shapes name monster abilities and encounters name monsters, so neither may
 * reach the client bundle (see public.ts).
 */
/** Battlefield shape of a telegraphed monster ability (what can be dodged and how far one must move). */
export interface AbilityShape {
  shape: 'circle' | 'cone' | 'line';
  /** metres */
  radius: number;
  /** cone opening, degrees */
  angle?: number;
  /** line width, metres */
  width?: number;
  windupMs: number;
  recoverMs: number;
  /** where the area is centred: on the caster (default) or on the target (a leap) */
  at?: 'caster' | 'target';
}

export const ABILITY_SHAPES: Record<string, AbilityShape> = {
  charge: { shape: 'line', radius: 7, width: 1.6, windupMs: 900, recoverMs: 900 },
  acidSpit: { shape: 'cone', radius: 4.5, angle: 60, windupMs: 700, recoverMs: 600 },
  arcCut: { shape: 'cone', radius: 3.1, angle: 85, windupMs: 1250, recoverMs: 1000 },
  heavyCleave: { shape: 'cone', radius: 3.2, angle: 100, windupMs: 1200, recoverMs: 1100 },
  /** floor boss (M5) */
  lordSweep: { shape: 'circle', radius: 4, windupMs: 1400, recoverMs: 1000 },
  lordLeap: { shape: 'circle', radius: 3, windupMs: 1500, recoverMs: 1300, at: 'target' },
};

/**
 * R1.6 boss attack patterns (rules combat-1.0). Server-only monster data: geometry, timing, damage and the
 * cooperative-parry requirement of each attack. All values are original provisional hypotheses (A23); the move set
 * beyond 회전 베기 / 도약 내려찍기 is original design.
 */
export interface BossPatternDef {
  id: string;
  nameKo: string;
  /** fact text revealed once observed (knowledge fragment) */
  factKo: string;
  role: 'frontal' | 'overhead' | 'circle' | 'leap' | 'signature';
  shape: Omit<AbilityShape, 'windupMs' | 'recoverMs'>;
  windupMs: number;
  recoverMs: number;
  /** damage multiplier vs the normal attack */
  power: number;
  /** relative choice weight when available */
  weight: number;
  cooldownMs: number;
  /** not before this long into the fight */
  firstAfterMs?: number;
  /** only after these boss phases have triggered */
  phases?: string[];
  /** chosen only when at least this many allies stand in the area the boss would strike (what it can see) */
  minTargets?: number;
  /** an ordinary guard reduces it */
  guardable: boolean;
  /**
   * combat-1.7: the weapon's path and timeline (directional telegraph, sequential contacts). Older rules ignore it.
   * kind/curve: see game-engine trajectory.ts. Timeline: the area unfolds over `unfoldMs`, the warning line previews the
   * path over `warnMs`, then the weapon itself follows the same path over `strikeMs` and strikes what it meets in order.
   * `power` replaces the pattern's power under 1.7 (calibrated against real level-3 profiles, docs §9); `momentum`:
   * whether each contact spends the weapon's momentum (a swung weapon) or not (a ground shock); `clash`: what meeting
   * it with a Sword Skill takes (`need` × the momentum left), absent when it cannot be met that way.
   */
  trajectory?: {
    kind: 'sweepRL' | 'sweepLR' | 'spin' | 'radial' | 'thrust';
    curve: 'smoothstep' | 'linear' | 'easeOut' | 'easeIn';
    unfoldMs: number;
    warnMs: number;
    strikeMs: number;
    /** inner end of the weapon (m from the origin) */
    innerM: number;
    power: number;
    momentum: boolean;
    /** a Sword Skill clash: the contribution it takes to deflect it (× momentum left), and to stop the rest of the swing
     *  (a heavy committed swing carries through all but an overwhelming clash; default BALANCE.combat.sweep.clash.interruptAt) */
    clash?: { need: number; interruptAt?: number };
    /** the designated heavy attack (lethality reference) */
    heavy?: boolean;
    /** combat-1.9: the first full-momentum contact's power after calibration (older rules use `power`) */
    calibratedPower?: number;
  };
  /** the cooperative-parry rule of a signature attack */
  parry?: {
    /** combined defensive contribution needed to deflect it fully */
    required: number;
    minContributors: number;
    /** share of the blow the successful participants still absorb after a full deflection (split by contribution) */
    residual: number;
    /** best mitigation of an incomplete parry with enough people / with fewer than `minContributors` */
    partialCap: number;
    soloCap: number;
    /** boss recovery after a full deflection, and the counter window inside it */
    deflectRecoverMs: number;
    counterWindowMs: number;
  };
}

/**
 * combat-1.9 raid bosses (A36): the boss's ordinary blow is a short wide swing in front of it, every one to two seconds
 * between its authored patterns. Visible (a short wind-up), guardable, never clashed; it rocks and pushes back whoever
 * it hits like every boss blow under combat-1.9. Server-only data, like the patterns.
 */
export interface BossBasicDef {
  id: string;
  nameKo: string;
  factKo: string;
  shape: AbilityShape;
  power: number;
  /** pause after its recovery before the next basic swing (ms, uniform between the two) */
  gapMs: [number, number];
}

export const BOSS_BASICS: Record<string, BossBasicDef> = {
  koboldLord: {
    id: 'lordSlash', nameKo: '도끼 휘두르기', factKo: '틈틈이 도끼를 짧게 휘둘러 앞쪽 가까이를 넓게 벤다. 막거나 물러서면 덜 다친다.',
    shape: { shape: 'cone', radius: 2.9, angle: 120, windupMs: 450, recoverMs: 350 }, power: 0.9, gapMs: [500, 1100],
  },
};

/** What a creature's attack is called, a boss's among them; null for an ordinary blow. */
export const attackNameKo = (monsterId: string, attackId: string | null | undefined): string | null => (attackId
  ? getMonster(monsterId)?.abilities.find((a) => a.id === attackId)?.nameKo ?? BOSS_PATTERNS[monsterId]?.find((p) => p.id === attackId)?.nameKo
    ?? (BOSS_BASICS[monsterId]?.id === attackId ? BOSS_BASICS[monsterId]!.nameKo : null) : null);

export const BOSS_PATTERNS: Record<string, BossPatternDef[]> = {
  koboldLord: [
    { id: 'lordCleave', nameKo: '전방 휩쓸기', factKo: '도끼를 옆으로 크게 휘둘러 앞쪽 넓은 부채꼴을 벤다. 앞에 몰려 있을수록 많이 맞는다.',
      role: 'frontal', shape: { shape: 'cone', radius: 3.6, angle: 140 }, windupMs: 900, recoverMs: 900, power: 1.5,
      weight: 3, cooldownMs: 4000, minTargets: 2, guardable: true,
      trajectory: { kind: 'sweepRL', curve: 'smoothstep', unfoldMs: 220, warnMs: 1080, strikeMs: 400, innerM: 0.6, power: 9.5, momentum: true, clash: { need: 1.8, interruptAt: 2.6 }, heavy: true, calibratedPower: 7.16 } },
    { id: 'lordOverhead', nameKo: '수직 내려치기', factKo: '도끼를 머리 위로 들었다가 노린 방향으로 길게 내려친다. 옆으로 비키면 피할 수 있다.',
      role: 'overhead', shape: { shape: 'line', radius: 4.5, width: 1.4 }, windupMs: 1100, recoverMs: 1100, power: 2.4,
      weight: 2.5, cooldownMs: 5000, minTargets: 1, guardable: true,
      trajectory: { kind: 'thrust', curve: 'easeIn', unfoldMs: 220, warnMs: 880, strikeMs: 250, innerM: 0.6, power: 4, momentum: true, clash: { need: 1.6 } } },
    { id: 'lordSweep', nameKo: '회전 베기', factKo: '도끼를 크게 돌려 주변을 한꺼번에 벤다. 예비 동작이 길다.',
      role: 'circle', shape: { shape: 'circle', radius: 4 }, windupMs: 1400, recoverMs: 1000, power: 2.2,
      weight: 2, cooldownMs: 7000, minTargets: 4, guardable: true,
      trajectory: { kind: 'spin', curve: 'smoothstep', unfoldMs: 220, warnMs: 1180, strikeMs: 700, innerM: 0.6, power: 5, momentum: true, clash: { need: 1.6, interruptAt: 1.8 } } },
    { id: 'lordLeap', nameKo: '도약 내려찍기', factKo: '뛰어올라 목표 지점을 창으로 내려찍는다. 착지 지점에 예고가 보인다.',
      role: 'leap', shape: { shape: 'circle', radius: 3, at: 'target' }, windupMs: 1500, recoverMs: 1300, power: 2.6,
      weight: 2, cooldownMs: 9000, phases: ['weapon'], minTargets: 1, guardable: true,
      trajectory: { kind: 'radial', curve: 'easeOut', unfoldMs: 220, warnMs: 1280, strikeMs: 200, innerM: 0, power: 5, momentum: false } },
    { id: 'lordCrusher', nameKo: '대지 가르기', factKo: '오래 힘을 모았다가 앞쪽을 땅째 가른다. 혼자서는 받아낼 수 없고, 여럿이 함께 쳐내면 크게 흔들린다.',
      role: 'signature', shape: { shape: 'cone', radius: 3.8, angle: 100 }, windupMs: 1900, recoverMs: 1400, power: 3.8,
      weight: 12, cooldownMs: 22000, firstAfterMs: 12000, minTargets: 1, guardable: false,
      parry: { required: 2.2, minContributors: 2, residual: 0.12, partialCap: 0.55, soloCap: 0.4, deflectRecoverMs: 2200, counterWindowMs: 1100 } },
  ],
};

/** Party engagements. Neutral ids and vague names so a list reveals nothing about unmet monsters. */
export interface EncounterDef {
  id: string;
  floor: number;
  areaId: string;
  nameKo: string;
  /** suggested level */
  level: number;
  enemies: { monsterId: string; count: number }[];
  /** extra Col per participant on victory */
  bonusCol: number;
  /** floor boss: fought by a raid only, after the floor quest; victory opens the next floor */
  boss?: boolean;
  /** given once, to the one who lands the Last Attack (A38); never named before that */
  lastAttackItem?: string;
}

export const ENCOUNTERS: readonly EncounterDef[] = [
  { id: 'f1-e1', floor: 1, areaId: 'f1-west-field', nameKo: '평원의 무리', level: 1, enemies: [{ monsterId: 'frenzyBoar', count: 4 }], bonusCol: 10 },
  { id: 'f1-e2', floor: 1, areaId: 'f1-horunka-forest', nameKo: '숲 속의 습격', level: 3, enemies: [{ monsterId: 'forestWolf', count: 3 }, { monsterId: 'littleNepenthes', count: 1 }], bonusCol: 25 },
  { id: 'f1-e3', floor: 1, areaId: 'f1-labyrinth-outskirts', nameKo: '미궁 외곽 순찰대', level: 5, enemies: [{ monsterId: 'ruinKoboldTrooper', count: 3 }], bonusCol: 60 },
  {
    id: 'f1-boss', floor: 1, areaId: 'f1-labyrinth-outskirts', nameKo: '제1층 보스 방', level: 8,
    enemies: [{ monsterId: 'koboldLord', count: 1 }, { monsterId: 'ruinKoboldSentinel', count: 3 }], bonusCol: 300, boss: true, lastAttackItem: 'coatOfMidnight',
  },
];

export function getEncounter(id: string): EncounterDef | undefined {
  return ENCOUNTERS.find((e) => e.id === id);
}
