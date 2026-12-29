import type { PositionId, RoleId, WeaponType } from '@aincrad/shared';

/**
 * Weapon styles (adaptation A32, original): how a character carries and uses its weapon. Every weapon has three, each
 * suited to hunting alone, in a party, or both. Numbers are additive chances / fractions unless noted:
 * `dmg` +0.1 = +10 % damage, `interval` −0.08 = swings 8 % sooner, `hate` is a multiplier on hate gained.
 */
export interface StyleDef {
  id: string;
  weapon: WeaponType;
  nameKo: string;
  /** what the style is good for */
  fit: 'solo' | 'team' | 'both';
  /** always in force */
  base: { dmg?: number; interval?: number; evade?: number; guard?: number; parry?: number; hit?: number; hate?: number };
  /** while no companion is standing (hunting alone, or the last one up) */
  alone?: { evade?: number; interval?: number };
  /** while the monster is aiming at someone else */
  notTargeted?: { dmg?: number };
  /** damage bonus on this hunter's first attack of a fight */
  opener?: number;
  /** on the technique this hunter steps in with after a Switch */
  switchIn?: { dmg?: number; startup?: number; guard?: boolean; crush?: boolean };
  /** when this hunter's technique hands over in a Switch */
  switchOut?: { post?: number; stagger?: number; counter?: number };
  /** stronger Sword Skill effects of a kind */
  boost?: { bleed?: number; stagger?: number; armorBreak?: number };
  /** after a parry, the next technique deals this much more */
  riposte?: number;
  /** companions hit while this hunter stands take this much less */
  cover?: number;
  canon: false;
}

const st = (s: Omit<StyleDef, 'canon'>): StyleDef => ({ ...s, canon: false });

/** No weapon in hand, no weapon style: nothing is better or worse for it (A58). The weapon named here plays no part. */
export const BARE_HANDS: StyleDef = st({ id: 'bareHands', weapon: 'dagger', nameKo: '맨손', fit: 'both', base: {} });

export const STYLES: readonly StyleDef[] = [
  st({ id: 'swordShield', weapon: 'oneHandedSword', nameKo: '검과 방패', fit: 'team',
    base: { guard: 0.15, parry: 0.03, dmg: -0.1, hate: 1.3 }, switchIn: { guard: true } }),
  st({ id: 'swordLone', weapon: 'oneHandedSword', nameKo: '한손검 단독', fit: 'solo',
    base: { parry: 0.06 }, alone: { evade: 0.08, interval: -0.08 } }),
  st({ id: 'swordLink', weapon: 'oneHandedSword', nameKo: '연계 검술', fit: 'team',
    base: {}, switchIn: { startup: -0.3, dmg: 0.2 }, switchOut: { post: -0.25 } }),

  st({ id: 'rapierFence', weapon: 'rapier', nameKo: '펜싱', fit: 'solo', base: { hit: 0.06 }, alone: { evade: 0.1 } }),
  st({ id: 'rapierRiposte', weapon: 'rapier', nameKo: '받아치기', fit: 'both', base: { parry: 0.08 }, riposte: 0.35 }),
  st({ id: 'rapierFlurry', weapon: 'rapier', nameKo: '연격 돌입', fit: 'team', base: { hate: 0.85 }, switchIn: { dmg: 0.3 } }),

  st({ id: 'daggerShadow', weapon: 'dagger', nameKo: '그림자', fit: 'solo', base: {}, alone: { evade: 0.12 }, opener: 0.4 }),
  st({ id: 'daggerHarrier', weapon: 'dagger', nameKo: '교란', fit: 'team', base: { hate: 0.75 }, switchOut: { stagger: 300 } }),
  st({ id: 'daggerStalker', weapon: 'dagger', nameKo: '추적', fit: 'both', base: { interval: -0.08 }, boost: { bleed: 0.5 } }),

  st({ id: 'maceShield', weapon: 'mace', nameKo: '둔기와 방패', fit: 'team',
    base: { guard: 0.15, dmg: -0.1, hate: 1.4 }, switchIn: { crush: true } }),
  st({ id: 'maceBreaker', weapon: 'mace', nameKo: '파쇄', fit: 'solo', base: { dmg: 0.12, interval: 0.08 }, boost: { armorBreak: 0.5 } }),
  st({ id: 'maceStun', weapon: 'mace', nameKo: '진동', fit: 'team', base: {}, boost: { stagger: 0.5 }, switchOut: { stagger: 400 } }),

  st({ id: 'spearWall', weapon: 'spear', nameKo: '창벽', fit: 'team', base: { guard: 0.08 }, cover: 0.15 }),
  st({ id: 'spearLancer', weapon: 'spear', nameKo: '돌격창', fit: 'solo', base: {}, opener: 0.4, alone: { evade: 0.06 } }),
  st({ id: 'spearReach', weapon: 'spear', nameKo: '후열 찌르기', fit: 'team', base: {}, notTargeted: { dmg: 0.2 }, switchOut: { counter: -0.5 } }),
  st({ id: 'greatswordBulwark', weapon: 'greatsword', nameKo: '성벽', fit: 'team', base: { guard: 0.1, hate: 1.25 }, cover: 0.1 }),
  st({ id: 'greatswordHalfSword', weapon: 'greatsword', nameKo: '반검술', fit: 'solo', base: { hit: 0.05 }, alone: { interval: -0.09 } }),
  st({ id: 'greatswordBanner', weapon: 'greatsword', nameKo: '기수', fit: 'team', base: {}, switchIn: { dmg: 0.28 }, switchOut: { stagger: 270 } }),
  st({ id: 'scytheHarvest', weapon: 'scythe', nameKo: '추수', fit: 'both', base: { interval: -0.05 }, boost: { bleed: 0.5 } }),
  st({ id: 'scytheReap', weapon: 'scythe', nameKo: '바깥걸기', fit: 'solo', base: {}, alone: { evade: 0.1 }, opener: 0.32 }),
  st({ id: 'scytheRecede', weapon: 'scythe', nameKo: '거둬들이기', fit: 'team', base: { hate: 0.8 }, switchOut: { counter: -0.45 } }),
  st({ id: 'battleAxeSplit', weapon: 'battleAxe', nameKo: '쐐기', fit: 'both', base: { dmg: 0.06, interval: 0.04 }, boost: { armorBreak: 0.5 } }),
  st({ id: 'battleAxeHew', weapon: 'battleAxe', nameKo: '장작패기', fit: 'solo', base: {}, alone: { interval: -0.11 }, opener: 0.25 }),
  st({ id: 'battleAxeQuake', weapon: 'battleAxe', nameKo: '지반붕괴', fit: 'team', base: {}, switchIn: { crush: true }, boost: { stagger: 0.32 } }),
  st({ id: 'curvedSwordDrift', weapon: 'curvedSword', nameKo: '흘리기', fit: 'solo', base: { parry: 0.06 }, alone: { evade: 0.09 } }),
  st({ id: 'curvedSwordWake', weapon: 'curvedSword', nameKo: '뱃길', fit: 'team', base: { hate: 0.8 }, switchIn: { dmg: 0.27 } }),
  st({ id: 'curvedSwordEbb', weapon: 'curvedSword', nameKo: '썰물', fit: 'team', base: {}, switchOut: { counter: -0.5, stagger: 250 } }),
  st({ id: 'katanaDraw', weapon: 'katana', nameKo: '발도', fit: 'solo', base: {}, opener: 0.48, alone: { interval: -0.05 } }),
  st({ id: 'katanaMirror', weapon: 'katana', nameKo: '수월', fit: 'both', base: { parry: 0.09 }, riposte: 0.32 }),
  st({ id: 'katanaRain', weapon: 'katana', nameKo: '연참', fit: 'team', base: { interval: -0.06 }, switchIn: { dmg: 0.2 } }),
];

export function stylesFor(weapon: WeaponType): StyleDef[] {
  return STYLES.filter((s) => s.weapon === weapon);
}

/**
 * The style a hunter uses when none is chosen: alone, the weapon's solo style; in a party, by role — a tank holds the
 * guard style, a support the least hate, a striker the one that steps in on a Switch.
 */
export function defaultStyle(weapon: WeaponType, role: RoleId | null): StyleDef {
  const list = stylesFor(weapon);
  if (!role) return list.find((s) => s.fit === 'solo') ?? list[0]!;
  if (role === 'tank') return list.reduce((a, b) => ((b.base.guard ?? 0) + (b.cover ?? 0) > (a.base.guard ?? 0) + (a.cover ?? 0) ? b : a));
  if (role === 'support') return list.reduce((a, b) => ((b.base.hate ?? 1) < (a.base.hate ?? 1) ? b : a));
  return list.find((s) => s.switchIn && s.fit !== 'solo') ?? list.find((s) => s.fit !== 'solo') ?? list[0]!;
}

/** The chosen style if it belongs to the weapon, else the default for the weapon and role. */
export function styleFor(weapon: WeaponType, id?: string | null, role: RoleId | null = null): StyleDef {
  return STYLES.find((s) => s.id === id && s.weapon === weapon) ?? defaultStyle(weapon, role);
}

/**
 * Positions (adaptation A32, original): a party's opening, like a chess opening. Each position fixes when its hunter
 * makes its first move (`openMs` after contact), its turn in the Switch rotation (`order`, lowest first after the
 * caller) and one concrete edge.
 */
export interface PositionDef {
  id: PositionId;
  nameKo: string;
  openMs: number;
  order: number;
  /** works without companions too */
  solo: boolean;
  /** damage bonus on the first Sword Skill of a fight */
  firstSkill?: number;
  /** hate held from the moment of contact */
  startHate?: number;
  /** guard bonus while the monster aims at this hunter */
  guardTargeted?: number;
  /** keeps this share of the hate a Switch would remove */
  keepHate?: number;
  /** damage bonus on a technique stepped in with after a Switch */
  switchInDmg?: number;
  /** extra time to step in after a partner's technique lands */
  windowMs?: number;
  /** while the monster aims at someone else */
  notTargeted?: { hit?: number; dmg?: number };
  /** multiplier on hate gained */
  hate?: number;
  /** support potions come this much sooner */
  aidCooldown?: number;
  /** steps in front of a companion below this HP fraction the monster is aiming at */
  coverBelow?: number;
}

export const POSITIONS: readonly PositionDef[] = [
  { id: 'vanguard', nameKo: '선봉', openMs: 0, order: 0, solo: true, firstSkill: 0.3, startHate: 20 },
  { id: 'pivot', nameKo: '교대', openMs: 600, order: 1, solo: false, switchInDmg: 0.25, windowMs: 400 },
  { id: 'flank', nameKo: '측면', openMs: 1000, order: 2, solo: false, notTargeted: { hit: 0.06, dmg: 0.15 } },
  { id: 'rear', nameKo: '후위', openMs: 1500, order: 3, solo: false, hate: 0.7, aidCooldown: 0.4, coverBelow: 0.35 },
  { id: 'anchor', nameKo: '방벽', openMs: 0, order: 4, solo: true, guardTargeted: 0.12, keepHate: 0.5 },
];

/**
 * The chosen position, else by role: a tank anchors, a support stays at the rear, a striker leads — or, for a hired
 * companion (`hired`), takes over from the leader as the pivot.
 */
export function positionFor(id?: string | null, role?: RoleId, hired = false): PositionDef {
  const fallback: PositionId = role === 'tank' ? 'anchor' : role === 'support' ? 'rear' : hired ? 'pivot' : 'vanguard';
  return POSITIONS.find((p) => p.id === id) ?? POSITIONS.find((p) => p.id === fallback)!;
}
