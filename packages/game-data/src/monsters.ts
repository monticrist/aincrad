import { UPPER_MONSTERS } from './upperFloors.ts';
import type { MonsterRoleId } from './monsterRoles.ts';
import type { AttackPattern, AttackProfile } from './attacks.ts';

export type MonsterAbilityKind = 'charge' | 'acidSpit' | 'packHowl' | 'arcCut' | 'heavyCleave' | 'lordSweep' | 'lordLeap' | 'fieldMove';

/**
 * How a monster attack plays out in time (original, A29): it winds up, lands, then the monster recovers.
 * A long wind-up can be read and dodged; a Sword Skill landing during a breakable wind-up cancels the attack.
 */
export interface MoveTiming {
  /** wind-up before the attack lands (ms) */
  windupMs: number;
  /** recovery after it lands (ms): the monster's opening */
  recoverMs: number;
  /** a Sword Skill that lands during the wind-up breaks the attack off */
  breakable: boolean;
}

export interface MonsterAbility {
  fieldEffect?: 'web' | 'foam' | 'lure' | 'snatch';
  id: string;
  kind: MonsterAbilityKind;
  /** Weapon technique: exposed during preparation and recovery, interrupts other techniques. */
  swordSkill?: boolean;
  /** A special replaces the entire basic attack. Non-attacking actions have no profile. */
  attack: AttackProfile | null;
  nameKo: string;
  /** fact text revealed once observed (knowledge fragment) */
  factKo: string;
  /** chance this ability replaces a normal attack */
  chance: number;
  /** damage multiplier vs normal attack */
  power: number;
  /** ignores guard/parry (e.g. ranged acid) */
  unblockable?: boolean;
  /** telegraphed: reaction can avoid it */
  telegraphed?: boolean;
  timing: MoveTiming;
}

/** Silhouette family used by the battle playback. Generic on purpose: it reveals nothing beyond a sighting. */
export type MonsterSprite = 'beast' | 'plant' | 'canine' | 'humanoid' | 'insect';

/**
 * A boss phase: when HP first falls to `atHp`, the monster changes behaviour (C05 weapon change) and/or calls
 * reinforcements. Each phase is a knowledge fact (`monster:<id>:phase:<phase id>`).
 */
export interface BossPhaseDef {
  id: string;
  atHp: number;
  nameKo: string;
  factKo: string;
  /** replaces the ability list */
  abilities?: MonsterAbility[];
  intervalMult?: number;
  atkMult?: number;
  summon?: { monsterId: string; count: number };
}

/**
 * combat-1.9 raid pacing (adaptation A38): guards come in through the room's inner passages at each quarter of the
 * boss's health. Replaces the summon phases of `phases` for battles under combat-1.9 (other phases are kept).
 */
export interface RaidWavesDef {
  monsterId: string;
  /** passages as fractions of the room (x from the entrance, y from the north wall) */
  gates: { x: number; y: number }[];
  waves: { id: string; atHp: number; count: number; nameKo: string; factKo: string }[];
}

/** Independent species ratings, 1..20. These describe what a fight trains. */
export interface MonsterStats {
  quickness: number;
  footwork: number;
  precision: number;
  deception: number;
  poise: number;
  pressure: number;
}

export interface MonsterDef {
  nativeFloor?: number;
  hintKo?: string;
  role: MonsterRoleId;
  stats: MonsterStats;
  /** Open-field baseline. Tactical encounter templates retain their own scaling. */
  field?: { hp: number; atk: number; intervalMs?: number };
  id: string;
  nameKo: string;
  sprite: MonsterSprite;
  level: number;
  hp: number;
  atk: number;
  def: number;
  intervalMs: number;
  /** avoids character hits (subtracts from hit chance) */
  evasion: number;
  /** makes fleeing harder */
  pursuit: number;
  xp: number;
  col: [number, number];
  drops: { itemId: string; chance: number; flowerOnly?: boolean }[];
  attack: AttackProfile;
  /** timing of the basic attack */
  timing: MoveTiming;
  /**
   * Damage taken from each attack pattern as a multiplier (missing = 1). Below 1 the monster is strong against the
   * pattern, above 1 weak to it. Learned per pattern by hitting it (`monster:<id>:affinity:<pattern>`). Original (A27).
   */
  affinity?: Partial<Record<AttackPattern, number>>;
  abilities: MonsterAbility[];
  canon: boolean;
  canonRef?: string[];
  /** floor boss */
  boss?: boolean;
  phases?: BossPhaseDef[];
  raidWaves?: RaidWavesDef;
}

export const MONSTERS: Record<string, MonsterDef> = {
  frenzyBoar: {
    role: 'charger',
    stats: { quickness: 6, footwork: 4, precision: 4, deception: 2, poise: 5, pressure: 9 },
    id: 'frenzyBoar', sprite: 'beast', nameKo: '프렌지 보어', level: 1, hp: 50, atk: 7, def: 1, intervalMs: 2200, evasion: 0.03, pursuit: 0.05,
    field: { hp: 46, atk: 32, intervalMs: 1500 },
    xp: 12, col: [4, 9],
    drops: [{ itemId: 'boarMeat', chance: 0.4 }, { itemId: 'boarHide', chance: 0.25 }],
    attack: { pattern: 'thrust', weapon: 'fangs' }, timing: { windupMs: 650, recoverMs: 550, breakable: true },
    affinity: { strike: 0.85, slam: 0.85, thrust: 1.2, charge: 1.2 },
    abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '돌진', factKo: '몸을 낮춘 뒤 돌진한다. 예비 동작을 보고 피할 수 있다.', chance: 0.2, power: 2.2, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1300, breakable: false } }],
    canon: true, canonRef: ['C06'],
  },
  littleNepenthes: {
    role: 'sprayer',
    stats: { quickness: 3, footwork: 1, precision: 8, deception: 13, poise: 6, pressure: 4 },
    field: { hp: 80, atk: 35, intervalMs: 1750 },
    id: 'littleNepenthes', sprite: 'plant', nameKo: '리틀 네펜데스', level: 3, hp: 100, atk: 11, def: 2, intervalMs: 2600, evasion: 0.02, pursuit: 0.0,
    xp: 26, col: [8, 16],
    drops: [{ itemId: 'nepenthesSap', chance: 0.35 }, { itemId: 'nepenthesOvule', chance: 1, flowerOnly: true }],
    attack: { pattern: 'sweep', weapon: 'vine' }, timing: { windupMs: 500, recoverMs: 650, breakable: true },
    affinity: { thrust: 0.6, strike: 0.8, slash: 1.35, sweep: 1.4 },
    abilities: [{ id: 'acidSpit', kind: 'acidSpit', attack: { pattern: 'spray', weapon: null }, nameKo: '산성액', factKo: '산성액을 뱉는다. 막거나 쳐낼 수 없다.', chance: 0.18, power: 1.5, unblockable: true, timing: { windupMs: 800, recoverMs: 900, breakable: true } }],
    canon: true, canonRef: ['C04'],
  },
  yellowWasp: {
    role: 'stinger', id: 'yellowWasp', nameKo: '옐로 와스프', sprite: 'insect', canon: false,
    stats: { quickness: 13, footwork: 11, precision: 12, deception: 3, poise: 1, pressure: 2 },
    level: 2, hp: 32, atk: 6, def: 0, intervalMs: 2250, evasion: 0.05, pursuit: 0.04,
    field: { hp: 30, atk: 21 }, xp: 10, col: [3, 6], drops: [{ itemId: 'waspSting', chance: 0.3 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 850, recoverMs: 550, breakable: true },
    affinity: { thrust: 1.35, slam: 0.75 }, abilities: [],
  },
  direWolf: {
    role: 'charger', id: 'direWolf', nameKo: '다이어 울프', sprite: 'canine', canon: false,
    stats: { quickness: 10, footwork: 12, precision: 8, deception: 4, poise: 6, pressure: 9 },
    level: 3, hp: 58, atk: 10, def: 2, intervalMs: 2150, evasion: 0.04, pursuit: 0.27,
    field: { hp: 48, atk: 26 }, xp: 17, col: [5, 10], drops: [{ itemId: 'wolfFang', chance: 0.25 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 400, recoverMs: 450, breakable: true },
    affinity: { thrust: 1.25, sweep: 1.1 },
    abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '도약 물기',
      factKo: '몸을 낮추고 덮친다. 착지 후 자세를 다시 잡기까지 시간이 걸린다.', chance: 0.25, power: 1.45,
      telegraphed: true, timing: { windupMs: 800, recoverMs: 1250, breakable: true } }],
  },
  forestWasp: {
    role: 'stinger', id: 'forestWasp', nameKo: '포레스트 와스프', sprite: 'insect', canon: false,
    stats: { quickness: 12, footwork: 10, precision: 14, deception: 8, poise: 2, pressure: 4 },
    level: 3, hp: 46, atk: 8, def: 1, intervalMs: 1900, evasion: 0.05, pursuit: 0.1,
    field: { hp: 38, atk: 24 }, xp: 14, col: [4, 8], drops: [{ itemId: 'waspSting', chance: 0.4 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 550, recoverMs: 700, breakable: true },
    affinity: { thrust: 1.3, slash: 1.15, slam: 0.8 }, abilities: [],
  },
  forestWolf: {
    role: 'skirmisher',
    stats: { quickness: 14, footwork: 16, precision: 7, deception: 10, poise: 3, pressure: 6 },
    field: { hp: 68, atk: 37, intervalMs: 1250 },
    id: 'forestWolf', sprite: 'canine', nameKo: '숲 늑대', level: 4, hp: 90, atk: 12, def: 2, intervalMs: 1800, evasion: 0.08, pursuit: 0.2,
    xp: 30, col: [6, 14],
    drops: [{ itemId: 'wolfFang', chance: 0.3 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 250, recoverMs: 400, breakable: true },
    affinity: { strike: 0.8, slam: 0.75, sweep: 1.3, charge: 1.2 },
    abilities: [{ id: 'packHowl', kind: 'packHowl', attack: null, nameKo: '울부짖음', factKo: '울부짖어 무리를 부른다. 쓰러뜨리기 전에 다음 늑대가 합류할 수 있다.', chance: 0.06, power: 0, timing: { windupMs: 1200, recoverMs: 600, breakable: true } }],
    canon: false,
  },
  ruinKoboldTrooper: {
    role: 'bruiser',
    stats: { quickness: 5, footwork: 5, precision: 9, deception: 5, poise: 14, pressure: 16 },
    field: { hp: 155, atk: 38, intervalMs: 1500 },
    id: 'ruinKoboldTrooper', sprite: 'humanoid', nameKo: '루인 코볼트 트루퍼', level: 6, hp: 200, atk: 20, def: 5, intervalMs: 2400, evasion: 0.05, pursuit: 0.12,
    xp: 70, col: [20, 40],
    drops: [{ itemId: 'koboldScrap', chance: 0.35 }],
    attack: { pattern: 'slash', weapon: 'axe' }, timing: { windupMs: 550, recoverMs: 700, breakable: true },
    affinity: { slash: 0.7, sweep: 0.8, thrust: 1.1, strike: 1.35, slam: 1.35 },
    abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: 'axe' }, nameKo: '내려찍기', factKo: '도끼를 높이 들었다가 내려찍는다. 직격하면 치명적이다.', chance: 0.18, power: 2.6, telegraphed: true, timing: { windupMs: 1100, recoverMs: 1500, breakable: false } },
      { id: 'arcCut', kind: 'arcCut', swordSkill: true, attack: { pattern: 'slash', weapon: 'axe' }, nameKo: '호월 베기', factKo: '준비 중인 소드 스킬을 끊는다. 먼저 소드 스킬을 맞히면 준비를 취소시킬 수 있다.',
        chance: 0.25, power: 1.7, telegraphed: true, timing: { windupMs: 1250, recoverMs: 1000, breakable: true } }],
    canon: true, canonRef: ['C05'],
  },
  /* ---- floor-1 boss room (C05). Names per C05 (status R); all numbers and move details are original (A23). */
  ruinKoboldSentinel: {
    role: 'bulwark',
    stats: { quickness: 12, footwork: 9, precision: 16, deception: 7, poise: 10, pressure: 7 },
    id: 'ruinKoboldSentinel', sprite: 'humanoid', nameKo: '루인 코볼트 센티넬', level: 6, hp: 170, atk: 18, def: 6, intervalMs: 2200, evasion: 0.04, pursuit: 0.1,
    xp: 60, col: [15, 30],
    drops: [{ itemId: 'koboldScrap', chance: 0.4 }],
    attack: { pattern: 'slash', weapon: 'axe' }, timing: { windupMs: 450, recoverMs: 600, breakable: true },
    affinity: { slash: 0.65, sweep: 0.75, thrust: 0.85, strike: 1.4, slam: 1.4 },
    abilities: [{ id: 'arcCut', kind: 'arcCut', swordSkill: true, attack: { pattern: 'slash', weapon: 'axe' },
      nameKo: '호월 베기', factKo: '도끼를 치켜들고 전방을 넓게 벤다. 준비 중 소드 스킬로 끊을 수 있다.',
      chance: 0.22, power: 1.5, telegraphed: true, timing: { windupMs: 1250, recoverMs: 1000, breakable: true } }],
    canon: true, canonRef: ['C05'],
  },
  koboldLord: {
    role: 'commander',
    stats: { quickness: 11, footwork: 8, precision: 14, deception: 15, poise: 17, pressure: 20 },
    id: 'koboldLord', sprite: 'humanoid', nameKo: '일루팡 더 코볼트 로드', level: 9, hp: 1900, atk: 25, def: 8, intervalMs: 2600, evasion: 0.02, pursuit: 0.3,
    xp: 900, col: [400, 600],
    drops: [{ itemId: 'koboldScrap', chance: 1 }],
    attack: { pattern: 'slash', weapon: 'axe' }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
    affinity: { slash: 0.85, sweep: 0.85, strike: 1.15, slam: 1.15 },
    abilities: [{ id: 'lordSweep', kind: 'lordSweep', swordSkill: true, attack: { pattern: 'sweep', weapon: 'axe' }, nameKo: '회전 베기', factKo: '도끼를 크게 돌려 주변을 한꺼번에 벤다. 예비 동작이 길다.', chance: 0.22, power: 2.2, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1200, breakable: true } }],
    boss: true,
    phases: [
      { id: 'guards', atHp: 0.5, nameKo: '근위병 호출', factKo: '체력이 절반 아래로 떨어지면 근위병을 부른다.', summon: { monsterId: 'ruinKoboldSentinel', count: 2 } },
      {
        id: 'weapon', atHp: 0.25, nameKo: '무기 교체', factKo: '체력이 얼마 남지 않으면 도끼와 방패를 버리고 한 손에 창을 든다. 공격이 빨라지고 뛰어올라 내려찍는다.',
        intervalMult: 0.75, atkMult: 1.15,
        abilities: [{ id: 'lordLeap', kind: 'lordLeap', swordSkill: true, attack: { pattern: 'slam', weapon: 'spear' }, nameKo: '도약 내려찍기', factKo: '뛰어올라 목표 지점을 창으로 내려찍는다. 착지 지점에 예고가 보인다.', chance: 0.3, power: 2.6, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1000, breakable: true } }],
      },
    ],
    raidWaves: {
      monsterId: 'ruinKoboldSentinel',
      gates: [{ x: 0.975, y: 0.12 }, { x: 0.975, y: 0.88 }],
      waves: [
        { id: 'guardsFirst', atHp: 0.75, count: 3, nameKo: '근위병 호출', factKo: '체력이 4분의 1 줄어들 때마다 안쪽 통로에서 근위병이 들어온다.' },
        { id: 'guards', atHp: 0.5, count: 3, nameKo: '근위병 호출', factKo: '체력이 절반 아래로 떨어지면 근위병을 부른다.' },
        { id: 'guardsLast', atHp: 0.25, count: 3, nameKo: '근위병 호출', factKo: '마지막 4분의 1에서도 안쪽 통로에서 근위병이 들어온다.' },
      ],
    },
    canon: true, canonRef: ['C05'],
  },
  ...UPPER_MONSTERS,
};

/** A boss phase by id, including its raid waves (their names and facts). */
export function phaseNameKo(m: MonsterDef | undefined, phaseId: string): string {
  return m?.phases?.find((p) => p.id === phaseId)?.nameKo ?? m?.raidWaves?.waves.find((w) => w.id === phaseId)?.nameKo ?? '';
}

/** Field cadence is independent of raid and duel presets. */
export function fieldInterval(mon: MonsterDef) {
  return mon.field?.intervalMs ?? mon.intervalMs;
}

export function getMonster(id: string): MonsterDef | undefined {
  return Object.prototype.hasOwnProperty.call(MONSTERS, id) ? MONSTERS[id] : undefined;
}
