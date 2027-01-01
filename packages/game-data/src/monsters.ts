import { BEAST_MONSTERS } from './fieldBeasts.ts';
import { UPPER_MONSTERS } from './upperFloors.ts';
import type { MonsterRoleId } from './monsterRoles.ts';
import type { AttackPattern, AttackProfile } from './attacks.ts';
import type { FoeMotion, MonsterBody, MonsterSprite, MoveManner } from '@aincrad/shared';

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

/**
 * Something that is so about a creature whatever it is doing, learned by running into it, or by watching it.
 * - `front` (A86): nothing much gets through to it from before it, except while it winds up a blow or has been thrown off balance.
 *   Whoever stands at its side hits it as anything else.
 * - `keen` (A89): it knows whoever fights it, and hardly lets itself be caught by the Sword Skill they have used most. Any other, and
 *   those of their companions, it has never seen.
 */
export interface MonsterHabit {
  id: string;
  nameKo: string;
  factKo: string;
  /** how likely it is noticed by whoever only watches */
  chance: number;
}

export interface MonsterAbility {
  fieldEffect?: 'web' | 'foam' | 'lure' | 'snatch';
  /** how it comes, where that asks for an answer of its own (A86) */
  manner?: MoveManner;
  /** `flurry` and `grip`: so many blows, each with the move's `power` */
  blows?: number;
  /** done at most so often in one fight */
  limit?: number;
  /** `packHowl`: who comes when it calls, where that is not another of its own kind (A89) */
  calls?: string;
  /** what it looks like, where neither its manner nor the kind of its attack says so */
  seenAs?: FoeMotion;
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

export type { MonsterBody, MonsterSprite };

/**
 * A boss phase: when HP first falls to `atHp`, the monster changes behaviour (C05 weapon change) and/or calls
 * reinforcements. Each phase is a knowledge fact (`monster:<id>:phase:<phase id>`).
 */
export interface BossPhaseDef {
  id: string;
  atHp: number;
  nameKo: string;
  /**
   * What changes, shown to whoever saw it. Nothing else: when it comes is added by how well it is known
   * (knowledgeViews.ts), and an attack it brings or another phase is a fact of its own that the reader may not have.
   */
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
  /** `factKo` as in BossPhaseDef: a wave never tells of the other waves */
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
  /**
   * There is only one of it, and only whoever has decided to go after it ever meets it (A47). It belongs to no ground's
   * table; in a group the others are of the species `company`, or there are none.
   */
  named?: { company?: string; /** one of the great beasts of the field (A76): beaten off it leaves wounded, and others meet it again */ great?: true };
  /** the leader of its kind, met by whoever looks for one (A63); made from its species by the hunt, never written down */
  chief?: true;
  nativeFloor?: number;
  hintKo?: string;
  /** the fact its hint waits for, as in `monster:<id>:<fact>`, where its role's (monsterRoles.ts) does not fit */
  hintAt?: string;
  /** the side it turns to whoever it fights is covered (A86) */
  front?: MonsterHabit;
  /** it knows the Sword Skill its hunter uses most (A89) */
  keen?: MonsterHabit;
  role: MonsterRoleId;
  stats: MonsterStats;
  /**
   * Open-field baseline. Tactical encounter templates retain their own scaling. `atk` is one blow at the pace of
   * `intervalMs` (omitted = the species' own pace): whoever makes a species strike more often has to make it strike less hard.
   */
  field?: { hp: number; atk: number; intervalMs?: number };
  id: string;
  nameKo: string;
  /** its family: what is learned of one of them helps with the others */
  sprite: MonsterBody;
  /** how it is drawn, where that is not how its family is */
  art?: MonsterSprite;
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
    field: { hp: 46, atk: 22, intervalMs: 1500 },
    xp: 12, col: [4, 9],
    drops: [{ itemId: 'boarMeat', chance: 0.4 }, { itemId: 'boarHide', chance: 0.25 }],
    attack: { pattern: 'thrust', weapon: 'fangs' }, timing: { windupMs: 650, recoverMs: 550, breakable: true },
    affinity: { strike: 0.85, slam: 0.85, thrust: 1.2, charge: 1.2 },
    abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '돌진', factKo: '몸을 낮춘 뒤 돌진한다. 예비 동작을 보고 피할 수 있다.', chance: 0.2, power: 1.8, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1300, breakable: false } }],
    canon: true, canonRef: ['C06'],
  },
  littleNepenthes: {
    role: 'sprayer',
    stats: { quickness: 3, footwork: 1, precision: 8, deception: 13, poise: 6, pressure: 4 },
    field: { hp: 80, atk: 24, intervalMs: 1750 },
    id: 'littleNepenthes', sprite: 'plant', nameKo: '리틀 네펜데스', level: 3, hp: 100, atk: 11, def: 2, intervalMs: 2600, evasion: 0.02, pursuit: 0.0,
    xp: 26, col: [9, 18],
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
    role: 'stinger', id: 'forestWasp', nameKo: '포레스트 와스프', sprite: 'insect', art: 'greenWasp', canon: false,
    stats: { quickness: 12, footwork: 10, precision: 14, deception: 8, poise: 2, pressure: 4 },
    level: 3, hp: 46, atk: 8, def: 1, intervalMs: 1900, evasion: 0.05, pursuit: 0.1,
    field: { hp: 38, atk: 24 }, xp: 14, col: [4, 8], drops: [{ itemId: 'waspSting', chance: 0.4 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 550, recoverMs: 700, breakable: true },
    affinity: { thrust: 1.3, slash: 1.15, slam: 0.8 }, abilities: [],
  },
  forestWolf: {
    role: 'skirmisher',
    stats: { quickness: 14, footwork: 16, precision: 7, deception: 10, poise: 3, pressure: 6 },
    // The quickest bite of the floor, so a light one: at 30 a kill cost a lone level 5 hunter half its HP, twice what others of
    // its level take, and it lives on three grounds (scripts/species-trials.mjs). Now 30 %.
    field: { hp: 62, atk: 21, intervalMs: 1250 },
    id: 'forestWolf', sprite: 'canine', art: 'woodWolf', nameKo: '숲 늑대', level: 4, hp: 90, atk: 12, def: 2, intervalMs: 1800, evasion: 0.08, pursuit: 0.2,
    xp: 30, col: [8, 17],
    drops: [{ itemId: 'wolfFang', chance: 0.3 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 250, recoverMs: 400, breakable: true },
    affinity: { strike: 0.8, slam: 0.75, sweep: 1.3, charge: 1.2 },
    abilities: [{ id: 'packHowl', kind: 'packHowl', attack: null, nameKo: '울부짖음', factKo: '울부짖어 무리를 부른다. 쓰러뜨리기 전에 다음 늑대가 합류할 수 있다.', chance: 0.06, power: 0, timing: { windupMs: 1200, recoverMs: 600, breakable: true } }],
    canon: false,
  },
  ruinKoboldTrooper: {
    role: 'bruiser',
    stats: { quickness: 5, footwork: 5, precision: 9, deception: 5, poise: 14, pressure: 16 },
    field: { hp: 155, atk: 24, intervalMs: 1500 },
    id: 'ruinKoboldTrooper', sprite: 'humanoid', nameKo: '루인 코볼트 트루퍼', level: 6, hp: 200, atk: 20, def: 5, intervalMs: 2400, evasion: 0.05, pursuit: 0.12,
    xp: 70, col: [23, 45],
    drops: [{ itemId: 'koboldScrap', chance: 0.35 }],
    attack: { pattern: 'slash', weapon: 'axe' }, timing: { windupMs: 550, recoverMs: 700, breakable: true },
    affinity: { slash: 0.7, sweep: 0.8, thrust: 1.1, strike: 1.35, slam: 1.35 },
    abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: 'axe' }, nameKo: '내려찍기', factKo: '도끼를 높이 들었다가 내려찍는다. 직격하면 치명적이다.', chance: 0.18, power: 2.6, telegraphed: true, timing: { windupMs: 1100, recoverMs: 1500, breakable: false } },
      { id: 'arcCut', kind: 'arcCut', swordSkill: true, attack: { pattern: 'slash', weapon: 'axe' }, nameKo: '호월 베기', factKo: '준비 중인 소드 스킬을 끊는다. 먼저 소드 스킬을 맞히면 준비를 취소시킬 수 있다.',
        chance: 0.25, power: 1.7, telegraphed: true, timing: { windupMs: 1250, recoverMs: 1000, breakable: true } }],
    canon: true, canonRef: ['C05'],
  },
  /* ---- the wider floor 1 (A44). Large Nepenthes, Swamp Kobold Trapper, Dust and Tough Elemental and the worm and
     beetle of the plains follow a fan list of floor-1 species (not checked, so canon: false); the rest, and every
     number, move and answer, is ours. Each asks something else of the hunter. */
  greenWorm: {
    role: 'sprayer', id: 'greenWorm', nameKo: '그린 웜', sprite: 'worm', canon: false,
    stats: { quickness: 3, footwork: 2, precision: 5, deception: 4, poise: 4, pressure: 3 },
    level: 1, hp: 42, atk: 6, def: 0, intervalMs: 2300, evasion: 0.02, pursuit: 0,
    field: { hp: 40, atk: 20, intervalMs: 1800 }, xp: 10, col: [3, 7], drops: [{ itemId: 'wormSilk', chance: 0.35 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 550, recoverMs: 650, breakable: true },
    affinity: { slash: 1.25, sweep: 1.15, strike: 0.85 },
    hintKo: '고개를 치켜들면 실을 뿜습니다. 막지 말고 그 전에 끊거나 비켜서세요.',
    abilities: [{ id: 'acidSpit', kind: 'acidSpit', attack: { pattern: 'spray', weapon: null }, nameKo: '끈끈한 실', factKo: '고개를 들었다가 실을 뿜는다. 막거나 쳐낼 수 없지만 준비가 길어 끊기 쉽다.',
      chance: 0.18, power: 1.35, unblockable: true, telegraphed: true, timing: { windupMs: 1050, recoverMs: 950, breakable: true } }],
  },
  hornBeetle: {
    role: 'bulwark', id: 'hornBeetle', nameKo: '뿔딱정벌레', sprite: 'beetle', canon: false,
    stats: { quickness: 4, footwork: 4, precision: 6, deception: 2, poise: 11, pressure: 6 },
    level: 2, hp: 64, atk: 8, def: 3, intervalMs: 2400, evasion: 0.01, pursuit: 0.03,
    field: { hp: 54, atk: 22, intervalMs: 1950 }, xp: 15, col: [4, 9], drops: [{ itemId: 'beetleShell', chance: 0.3 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
    affinity: { slash: 0.75, sweep: 0.8, strike: 1.35, slam: 1.35, thrust: 1.05 },
    hintKo: '등딱지는 베기를 흘립니다. 타격이나 내려찍기로 두드리세요.',
    abilities: [{ id: 'hornLift', kind: 'fieldMove', attack: { pattern: 'strike', weapon: null }, nameKo: '뿔 들어올리기', factKo: '뿔을 땅에 대고 밀고 들어와 위로 들어올린다. 준비 중에 소드 스킬로 끊을 수 있다.',
      chance: 0.2, power: 1.6, telegraphed: true, timing: { windupMs: 950, recoverMs: 1000, breakable: true } }],
  },
  cragGoat: {
    role: 'charger', id: 'cragGoat', nameKo: '바위뿔 산양', sprite: 'goat', canon: false,
    stats: { quickness: 8, footwork: 11, precision: 6, deception: 3, poise: 7, pressure: 10 },
    level: 3, hp: 72, atk: 11, def: 2, intervalMs: 2200, evasion: 0.05, pursuit: 0.15,
    field: { hp: 62, atk: 26, intervalMs: 1700 }, xp: 22, col: [6, 12], drops: [{ itemId: 'goatMeat', chance: 0.4 }, { itemId: 'goatHorn', chance: 0.2 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 500, recoverMs: 550, breakable: true },
    affinity: { slash: 1.15, thrust: 1.15, strike: 0.8, slam: 0.85 },
    hintKo: '발굽을 구르면 내리막으로 들이받습니다. 끊기지 않으니 비켜선 뒤 옆구리를 노리세요.',
    abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: null }, nameKo: '내리막 들이받기', factKo: '발굽을 구르고 내리막을 달려 들이받는다. 준비 동작은 끊기지 않지만 지나친 뒤 한참 돌아선다.',
      chance: 0.24, power: 1.9, telegraphed: true, timing: { windupMs: 1100, recoverMs: 1400, breakable: false } }],
  },
  mireSlime: {
    role: 'sprayer', id: 'mireSlime', nameKo: '진흙 슬라임', sprite: 'slime', canon: false,
    stats: { quickness: 4, footwork: 3, precision: 7, deception: 11, poise: 9, pressure: 6 },
    level: 4, hp: 96, atk: 10, def: 1, intervalMs: 2400, evasion: 0.01, pursuit: 0.02,
    field: { hp: 92, atk: 27, intervalMs: 1900 }, xp: 30, col: [9, 17], drops: [{ itemId: 'slimeCore', chance: 0.25 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 650, recoverMs: 700, breakable: true },
    affinity: { thrust: 1.35, slash: 1.05, strike: 0.6, slam: 0.65 },
    hintKo: '두드려도 출렁일 뿐입니다. 몸속의 핵을 찌르세요.',
    abilities: [{ id: 'acidSpit', kind: 'acidSpit', fieldEffect: 'web', attack: { pattern: 'spray', weapon: null }, nameKo: '진흙 끼얹기', factKo: '진흙을 끼얹어 다음 행동을 늦춘다. 막을 수 없다. 이 기술을 추론한 뒤 찌르기를 적중시키면 핵이 상해 그 개체는 더 끼얹지 못한다.',
      chance: 0.2, power: 1.0, unblockable: true, telegraphed: true, timing: { windupMs: 950, recoverMs: 900, breakable: true } }],
  },
  valeCrow: {
    role: 'stinger', id: 'valeCrow', nameKo: '골짜기 큰까마귀', sprite: 'bird', canon: false,
    stats: { quickness: 14, footwork: 13, precision: 10, deception: 9, poise: 2, pressure: 4 },
    level: 4, hp: 58, atk: 10, def: 0, intervalMs: 1900, evasion: 0.08, pursuit: 0.16,
    field: { hp: 54, atk: 24, intervalMs: 1500 }, xp: 26, col: [10, 18], drops: [{ itemId: 'crowFeather', chance: 0.35 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 450, recoverMs: 500, breakable: true },
    affinity: { thrust: 1.35, sweep: 1.2, slam: 0.7 },
    hintKo: '높이 떠올랐다가 내리꽂힙니다. 내려오는 순간을 찌르세요.',
    abilities: [{ id: 'swoop', kind: 'fieldMove', fieldEffect: 'snatch', attack: { pattern: 'thrust', weapon: null }, nameKo: '반짝임 낚아채기', factKo: '높이 떠올라 내리꽂힌다. 막지 못하고 맞으면 이 개체의 콜 보상이 절반이 된다. 기술을 추론한 뒤 방어 위주로 싸우면 지킬 수 있다.',
      chance: 0.24, power: 1.25, telegraphed: true, timing: { windupMs: 800, recoverMs: 850, breakable: true } }],
  },
  /* the lake and the mine (A56): ours */
  mistNewt: {
    role: 'sprayer', id: 'mistNewt', nameKo: '물안개 도롱뇽', sprite: 'worm', art: 'newt', canon: false,
    stats: { quickness: 6, footwork: 5, precision: 9, deception: 10, poise: 8, pressure: 7 },
    level: 5, hp: 104, atk: 13, def: 1, intervalMs: 2500, evasion: 0.03, pursuit: 0.08,
    field: { hp: 92, atk: 26, intervalMs: 1950 }, xp: 36, col: [12, 22], drops: [{ itemId: 'newtSlough', chance: 0.32 }],
    attack: { pattern: 'bite', weapon: null }, timing: { windupMs: 650, recoverMs: 700, breakable: true },
    affinity: { thrust: 1.3, slash: 1.1, strike: 0.75 },
    hintKo: '두드리면 미끄러집니다. 목이 부풀면 옆으로 비키고 찌르세요.',
    abilities: [{ id: 'acidSpit', kind: 'acidSpit', attack: { pattern: 'spray', weapon: null }, nameKo: '찬 안개 뿜기', factKo: '목을 부풀렸다가 찬 안개를 뿜는다. 막거나 쳐 낼 수 없다. 부푼 목을 찌르면 끊긴다.',
      chance: 0.24, power: 1.35, unblockable: true, telegraphed: true, timing: { windupMs: 900, recoverMs: 900, breakable: true } }],
  },
  spearHeron: {
    role: 'stinger', id: 'spearHeron', nameKo: '창부리 왜가리', sprite: 'bird', art: 'heron', canon: false,
    stats: { quickness: 13, footwork: 11, precision: 15, deception: 7, poise: 3, pressure: 6 },
    level: 6, hp: 82, atk: 15, def: 1, intervalMs: 2100, evasion: 0.07, pursuit: 0.14,
    field: { hp: 74, atk: 30, intervalMs: 1700 }, xp: 37, col: [12, 23], drops: [{ itemId: 'heronPlume', chance: 0.34 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 500, recoverMs: 650, breakable: true },
    affinity: { thrust: 1.35, sweep: 1.15, slam: 0.75 },
    hintKo: '한 발로 서서 움직이지 않으면 찌르기 직전입니다. 먼저 찌르세요.',
    abilities: [{ id: 'stillSpear', kind: 'fieldMove', attack: { pattern: 'thrust', weapon: null }, nameKo: '멈춘 뒤 찌르기', factKo: '한 발로 서서 꼼짝하지 않다가 부리를 창처럼 내지른다. 멈춰 있는 동안 소드 스킬을 맞히면 끊긴다.',
      chance: 0.22, power: 1.7, telegraphed: true, timing: { windupMs: 1150, recoverMs: 1100, breakable: true } }],
  },
  mineBat: {
    role: 'skirmisher', id: 'mineBat', nameKo: '갱도 박쥐', sprite: 'bird', art: 'bat', canon: false,
    stats: { quickness: 16, footwork: 15, precision: 8, deception: 12, poise: 2, pressure: 6 },
    level: 6, hp: 70, atk: 12, def: 0, intervalMs: 1700, evasion: 0.09, pursuit: 0.18,
    field: { hp: 66, atk: 23, intervalMs: 1350 }, xp: 38, col: [12, 22], drops: [{ itemId: 'batWing', chance: 0.34 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 380, recoverMs: 480, breakable: true },
    affinity: { sweep: 1.35, strike: 1.1, thrust: 0.8 },
    hintKo: '어디서 오는지 보려 하지 말고 지나갈 자리를 휩쓰세요.',
    abilities: [{ id: 'lampSnuff', kind: 'fieldMove', fieldEffect: 'lure', attack: { pattern: 'bite', weapon: 'fangs' }, nameKo: '등불 끄기', factKo: '등불을 스치며 끄고 어둠 속에서 문다. 걸리면 다음 행동이 늦어진다. 기술을 추론한 뒤 방어 위주로 자리를 지키면 걸리지 않는다.',
      chance: 0.22, power: 1.25, telegraphed: true, timing: { windupMs: 750, recoverMs: 800, breakable: true } }],
  },
  oreMole: {
    role: 'bulwark', id: 'oreMole', nameKo: '돌이마 두더지', sprite: 'beast', art: 'mole', canon: false,
    stats: { quickness: 5, footwork: 6, precision: 8, deception: 9, poise: 15, pressure: 11 },
    level: 7, hp: 140, atk: 17, def: 4, intervalMs: 2700, evasion: 0.01, pursuit: 0.06,
    field: { hp: 118, atk: 32, intervalMs: 2150 }, xp: 56, col: [15, 30], drops: [{ itemId: 'moleClaw', chance: 0.32 }],
    attack: { pattern: 'slash', weapon: null }, timing: { windupMs: 750, recoverMs: 850, breakable: true },
    affinity: { strike: 1.4, slam: 1.25, slash: 0.7 },
    hintKo: '이마의 돌은 베이지 않습니다. 타격으로 금을 내고, 땅으로 숨으면 한 걸음 옮기세요.',
    abilities: [{ id: 'underPush', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '밑에서 떠받기', factKo: '땅으로 숨었다가 발밑에서 이마로 떠받는다. 준비가 길지만 끊기지 않는다. 솟아오른 뒤에는 한동안 버둥거린다.',
      chance: 0.2, power: 2, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1700, breakable: false } }],
  },
  dustElemental: {
    role: 'skirmisher', id: 'dustElemental', nameKo: '더스트 엘리멘탈', sprite: 'elemental', canon: false,
    stats: { quickness: 10, footwork: 13, precision: 6, deception: 14, poise: 5, pressure: 7 },
    level: 5, hp: 92, atk: 12, def: 1, intervalMs: 2100, evasion: 0.07, pursuit: 0.12,
    field: { hp: 80, atk: 27, intervalMs: 1650 }, xp: 38, col: [11, 21], drops: [{ itemId: 'dustCrystal', chance: 0.3 }],
    attack: { pattern: 'sweep', weapon: null }, timing: { windupMs: 500, recoverMs: 550, breakable: true },
    affinity: { sweep: 1.35, slash: 1.1, thrust: 0.65 },
    hintKo: '찌르면 흩어졌다 뭉칩니다. 넓게 휩쓸어 흩뜨리세요.',
    abilities: [{ id: 'dustVeil', kind: 'fieldMove', fieldEffect: 'foam', attack: { pattern: 'spray', weapon: null }, nameKo: '모래 장막', factKo: '몸을 부풀렸다가 모래를 터뜨린다. 가드를 통과한다. 기술을 추론한 뒤 회피 위주로 싸우면 피해가 절반이 된다.',
      chance: 0.24, power: 1.45, unblockable: true, telegraphed: true, timing: { windupMs: 1000, recoverMs: 950, breakable: true } }],
  },
  goblinLooter: {
    role: 'skirmisher', id: 'goblinLooter', nameKo: '고블린 도굴꾼', sprite: 'humanoid', art: 'looter', canon: false,
    stats: { quickness: 12, footwork: 12, precision: 8, deception: 13, poise: 5, pressure: 7 },
    level: 5, hp: 100, atk: 14, def: 2, intervalMs: 1950, evasion: 0.06, pursuit: 0.18,
    // The quickest hand of level 5, so a lighter one: at 27 its bands killed one party in ten in a night at the keep, at 25 one
    // in thirty, as in the marsh and on the terrace (scripts/endurance-trials.mjs).
    field: { hp: 92, atk: 25, intervalMs: 1500 }, xp: 42, col: [14, 28], drops: [{ itemId: 'lootedTrinket', chance: 0.3 }],
    attack: { pattern: 'slash', weapon: 'blade' }, timing: { windupMs: 400, recoverMs: 500, breakable: true },
    affinity: { sweep: 1.3, strike: 1.1, thrust: 0.85 },
    hintKo: '좌우로 뛰며 파고듭니다. 휩쓸기로 길을 막으세요.',
    abilities: [{ id: 'cutpurse', kind: 'fieldMove', fieldEffect: 'snatch', attack: { pattern: 'slash', weapon: 'blade' }, nameKo: '돈주머니 베기', factKo: '품으로 파고들어 허리춤을 벤다. 막지 못하고 맞으면 이 개체의 콜 보상이 절반이 된다. 기술을 추론한 뒤 방어 위주로 싸우면 지킬 수 있다.',
      chance: 0.24, power: 1.2, telegraphed: true, timing: { windupMs: 700, recoverMs: 800, breakable: true } }],
  },
  koboldSlinger: {
    role: 'stinger', id: 'koboldSlinger', nameKo: '코볼트 투석병', sprite: 'humanoid', art: 'slinger', canon: false,
    stats: { quickness: 7, footwork: 8, precision: 15, deception: 6, poise: 5, pressure: 9 },
    level: 5, hp: 96, atk: 15, def: 2, intervalMs: 2300, evasion: 0.04, pursuit: 0.1,
    field: { hp: 84, atk: 29, intervalMs: 1850 }, xp: 42, col: [14, 26], drops: [{ itemId: 'koboldScrap', chance: 0.2 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 750, recoverMs: 700, breakable: true },
    affinity: { thrust: 1.3, charge: 1.3, slash: 1.05 },
    hintKo: '줄을 돌리기 시작하면 찌르기나 돌진으로 단숨에 거리를 지우세요.',
    abilities: [{ id: 'stoneVolley', kind: 'fieldMove', manner: 'thrown', attack: { pattern: 'strike', weapon: null }, nameKo: '연속 투석', factKo: '줄을 머리 위로 크게 돌린 뒤 돌을 잇달아 던진다. 도는 동안 소드 스킬로 끊을 수 있다. 막거나 쳐낸 돌은 던진 쪽으로 되돌아간다.',
      chance: 0.24, power: 1.7, telegraphed: true, timing: { windupMs: 1200, recoverMs: 1000, breakable: true } }],
  },
  swampKoboldTrapper: {
    role: 'skirmisher', id: 'swampKoboldTrapper', nameKo: '스왐프 코볼트 트래퍼', sprite: 'humanoid', art: 'snarer', canon: false,
    stats: { quickness: 9, footwork: 10, precision: 9, deception: 15, poise: 7, pressure: 9 },
    level: 5, hp: 112, atk: 15, def: 3, intervalMs: 2200, evasion: 0.05, pursuit: 0.14,
    field: { hp: 98, atk: 29, intervalMs: 1700 }, xp: 45, col: [14, 26],
    // the only scraps to be had without going to the labyrinth: for the smith's trade, and for the sword in f1-forge
    drops: [{ itemId: 'trapCord', chance: 0.3 }, { itemId: 'koboldScrap', chance: 0.3 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 500, recoverMs: 600, breakable: true },
    affinity: { sweep: 1.3, slash: 1.1, thrust: 0.85 },
    hintKo: '물러서며 덫으로 끌어들입니다. 쫓지 말고 제자리를 지키세요.',
    abilities: [{ id: 'snareLure', kind: 'fieldMove', fieldEffect: 'lure', attack: { pattern: 'thrust', weapon: null }, nameKo: '올가미 유인', factKo: '물러서는 척 덫 쪽으로 끌어들인다. 덫을 밟으면 다음 행동이 늦어진다. 기술을 추론한 뒤 방어 위주로 자리를 지키면 걸리지 않는다.',
      chance: 0.24, power: 1.3, telegraphed: true, timing: { windupMs: 900, recoverMs: 900, breakable: true } }],
  },
  largeNepenthes: {
    role: 'sprayer', id: 'largeNepenthes', nameKo: '라지 네펜데스', sprite: 'plant', art: 'greatPlant', canon: false,
    stats: { quickness: 4, footwork: 1, precision: 10, deception: 13, poise: 13, pressure: 12 },
    level: 5, hp: 190, atk: 16, def: 3, intervalMs: 2700, evasion: 0.01, pursuit: 0,
    field: { hp: 150, atk: 28, intervalMs: 1950 }, xp: 66, col: [18, 34], drops: [{ itemId: 'nepenthesSap', chance: 0.8 }],
    attack: { pattern: 'sweep', weapon: 'vine' }, timing: { windupMs: 650, recoverMs: 800, breakable: true },
    affinity: { thrust: 0.6, strike: 0.75, slash: 1.35, sweep: 1.3 },
    hintKo: '줄기가 굵어 베기가 가장 잘 듭니다. 주머니가 부풀면 옆으로 빠지세요.',
    abilities: [{ id: 'acidSpit', kind: 'acidSpit', attack: { pattern: 'spray', weapon: null }, nameKo: '산성액 폭포', factKo: '주머니를 부풀렸다가 산성액을 쏟아붓는다. 막거나 쳐낼 수 없다. 부푸는 동안 소드 스킬로 끊을 수 있다.',
      chance: 0.22, power: 1.75, unblockable: true, telegraphed: true, timing: { windupMs: 1250, recoverMs: 1200, breakable: true } }],
  },
  toughElemental: {
    role: 'bulwark', id: 'toughElemental', nameKo: '터프 엘리멘탈', sprite: 'elemental', art: 'boulders', canon: false,
    stats: { quickness: 3, footwork: 3, precision: 7, deception: 4, poise: 18, pressure: 15 },
    level: 7, hp: 230, atk: 21, def: 6, intervalMs: 2700, evasion: 0.01, pursuit: 0.04,
    field: { hp: 180, atk: 32, intervalMs: 1900 }, xp: 84, col: [21, 41], drops: [{ itemId: 'oreShard', chance: 0.35 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 700, recoverMs: 800, breakable: true },
    affinity: { slash: 0.65, sweep: 0.7, thrust: 0.8, strike: 1.4, slam: 1.4 },
    hintKo: '날붙이가 미끄러집니다. 타격과 내려찍기로 금을 내세요.',
    abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '바위 주먹', factKo: '두 팔을 하나로 뭉쳐 내려찍는다. 준비는 길지만 끊기지 않는다. 내려찍은 뒤 팔을 푸는 동안 빈틈이 크다.',
      chance: 0.2, power: 2.2, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1700, breakable: false } }],
  },
  /* ---- the ten that make the grounds of floor 1 differ (A86, C48): ours. Each teaches one thing, most by the manner of its move, and
     is met on one ground only. The first of a pair teaches it where it costs little, and the second asks for it again: the turtle and
     the shield, the monkey and the slinger, the marmot and the wolves of the forest, the kite and the porcupine. */
  drumHare: {
    role: 'skirmisher', id: 'drumHare', nameKo: '장단토끼', sprite: 'beast', art: 'hare', canon: false, canonRef: ['C48'],
    stats: { quickness: 9, footwork: 8, precision: 3, deception: 2, poise: 2, pressure: 4 },
    level: 1, hp: 42, atk: 6, def: 0, intervalMs: 2400, evasion: 0.05, pursuit: 0.08,
    field: { hp: 42, atk: 19, intervalMs: 1800 }, xp: 10, col: [3, 7], drops: [{ itemId: 'hareFur', chance: 0.3 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 450, recoverMs: 550, breakable: true },
    affinity: { sweep: 1.3, slash: 1.1, thrust: 0.85 },
    hintKo: '하나를 피해도 다음이 옵니다. 방어 위주로 세 번을 다 받아 낸 뒤에 치세요.', hintAt: 'ability:drumRoll',
    abilities: [{ id: 'drumRoll', kind: 'fieldMove', manner: 'flurry', blows: 3, attack: { pattern: 'strike', weapon: null }, nameKo: '앞발 북장단', factKo: '뒷발로 일어서서 앞발로 세 번을 잇달아 두드린다. 한 대는 가볍지만, 하나를 피해도 다음이 온다. 한 번 막아 내면 그대로 나머지도 막는다. 두드리는 도중에 소드 스킬로 끊으면 나머지는 오지 않는다.',
      chance: 0.6, power: 0.65, telegraphed: true, timing: { windupMs: 700, recoverMs: 1100, breakable: true } }],
  },
  lidTurtle: {
    role: 'bulwark', id: 'lidTurtle', nameKo: '솥뚜껑자라', sprite: 'beast', art: 'potTurtle', canon: false, canonRef: ['C48'],
    stats: { quickness: 2, footwork: 1, precision: 9, deception: 4, poise: 13, pressure: 5 },
    level: 2, hp: 70, atk: 9, def: 2, intervalMs: 3000, evasion: 0, pursuit: 0,
    field: { hp: 44, atk: 27, intervalMs: 2600 }, xp: 15, col: [5, 10], drops: [{ itemId: 'turtleLid', chance: 0.3 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 900, recoverMs: 800, breakable: true },
    front: { id: 'potLid', nameKo: '솥뚜껑 등딱지', chance: 0.5,
      factKo: '등딱지를 앞세우고 있을 때 앞에서 치면 절반만 들어간다. 물려고 목을 내밀 때와 균형을 잃었을 때는 제대로 들어간다. 등딱지는 제가 보는 쪽만 막으므로, 곁에 선 사람은 막지 못한다.' },
    affinity: { thrust: 1.25, strike: 1.1, slash: 0.85, sweep: 0.75 },
    hintKo: '등딱지를 앞세우면 아무리 쳐도 반만 들어갑니다. 목을 내밀 때를 노리세요.', hintAt: 'ability:potLid',
    abilities: [{ id: 'longNeck', seenAs: 'snap', kind: 'fieldMove', attack: { pattern: 'bite', weapon: 'fangs' }, nameKo: '목 길게 뻗기', factKo: '목을 등딱지 길이만큼 뽑아 깊이 문다. 준비가 아주 길고, 그동안 목이 다 드러난다. 소드 스킬로 끊을 수 있다.',
      chance: 0.25, power: 1.7, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1200, breakable: true } }],
  },
  whistleMarmot: {
    role: 'commander', id: 'whistleMarmot', nameKo: '휘파람마멋', sprite: 'beast', art: 'marmot', canon: false, canonRef: ['C48'],
    stats: { quickness: 7, footwork: 6, precision: 5, deception: 10, poise: 3, pressure: 3 },
    level: 2, hp: 46, atk: 7, def: 0, intervalMs: 2150, evasion: 0.04, pursuit: 0.04,
    field: { hp: 40, atk: 20, intervalMs: 1750 }, xp: 12, col: [4, 8], drops: [{ itemId: 'hoardBeans', chance: 0.4 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 450, recoverMs: 550, breakable: true },
    affinity: { charge: 1.3, thrust: 1.2, strike: 1.1, sweep: 0.85 },
    hintKo: '곧게 일어서면 동무를 부르려는 것입니다. 다 불기 전에 소드 스킬로 끊으세요.', hintAt: 'ability:lookoutWhistle',
    abilities: [{ id: 'lookoutWhistle', kind: 'packHowl', limit: 2, attack: null, nameKo: '파수 휘파람', factKo: '두 발로 곧게 서서 길게 휘파람을 분다. 다 불고 나면 싸움 뒤에 동무가 하나 더 나온다. 부는 동안 소드 스킬을 맞히면 끊긴다.',
      chance: 0.28, power: 0, telegraphed: true, timing: { windupMs: 1400, recoverMs: 900, breakable: true } }],
  },
  broomTail: {
    role: 'skirmisher', id: 'broomTail', nameKo: '빗자루꼬리', sprite: 'beast', art: 'broomTail', canon: false, canonRef: ['C48'],
    stats: { quickness: 5, footwork: 10, precision: 4, deception: 3, poise: 8, pressure: 6 },
    level: 2, hp: 66, atk: 8, def: 2, intervalMs: 2300, evasion: 0.03, pursuit: 0.08,
    field: { hp: 54, atk: 24, intervalMs: 1850 }, xp: 17, col: [6, 10], drops: [{ itemId: 'broomTuft', chance: 0.3 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 500, recoverMs: 600, breakable: true },
    affinity: { thrust: 1.25, slam: 1.15, slash: 0.85 },
    hintKo: '몸을 틀면 꼬리로 둘레를 씁니다. 비킬 자리가 없으니 방어 위주로 받아 내세요.', hintAt: 'ability:tailSweep',
    abilities: [{ id: 'tailSweep', kind: 'fieldMove', manner: 'wide', attack: { pattern: 'sweep', weapon: null }, nameKo: '꼬리 비질', factKo: '몸을 반 바퀴 틀어 굵은 꼬리로 둘레를 쓸어 낸다. 옆으로 비켜도 꼬리가 닿으니 피하기 어렵다. 막거나 쳐내면 그 자리에서 멎는다.',
      chance: 0.34, power: 1.5, telegraphed: true, timing: { windupMs: 950, recoverMs: 1050, breakable: true } }],
  },
  rockMonkey: {
    role: 'stinger', id: 'rockMonkey', nameKo: '돌팔매원숭이', sprite: 'beast', art: 'stoneMonkey', canon: false, canonRef: ['C48'],
    stats: { quickness: 7, footwork: 9, precision: 13, deception: 8, poise: 4, pressure: 5 },
    level: 3, hp: 62, atk: 10, def: 1, intervalMs: 2200, evasion: 0.06, pursuit: 0.12,
    field: { hp: 56, atk: 25, intervalMs: 1800 }, xp: 18, col: [5, 11], drops: [{ itemId: 'roundStone', chance: 0.32 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 500, recoverMs: 550, breakable: true },
    affinity: { charge: 1.3, strike: 1.2, sweep: 0.85 },
    hintKo: '던진 돌은 막거나 쳐내면 되돌아갑니다. 방어 위주로 서서 제 돌에 맞게 하세요.', hintAt: 'ability:stoneThrow',
    abilities: [{ id: 'stoneThrow', kind: 'fieldMove', manner: 'thrown', attack: { pattern: 'strike', weapon: null }, nameKo: '돌팔매', factKo: '비탈로 물러나 돌을 주워 들고, 무게를 한 번 재어 본 뒤에 던진다. 멀찍이 서서 던지므로 끊을 수 없다. 막거나 쳐낸 돌은 되돌아가 제가 맞는다.',
      chance: 0.45, power: 1.35, telegraphed: true, timing: { windupMs: 900, recoverMs: 900, breakable: false } }],
  },
  napeKite: {
    role: 'stinger', id: 'napeKite', nameKo: '뒷덜미솔개', sprite: 'bird', art: 'kite', canon: false, canonRef: ['C48'],
    stats: { quickness: 12, footwork: 11, precision: 9, deception: 7, poise: 2, pressure: 5 },
    level: 3, hp: 52, atk: 9, def: 0, intervalMs: 2400, evasion: 0.06, pursuit: 0.16,
    field: { hp: 46, atk: 25, intervalMs: 2000 }, xp: 16, col: [4, 9], drops: [{ itemId: 'kiteFeather', chance: 0.3 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 450, recoverMs: 550, breakable: true },
    affinity: { thrust: 1.25, sweep: 1.15, slam: 0.75 },
    hintKo: '떠오르면 헛치지 말고 기다렸다가, 내려앉아 날개를 접는 동안 치세요.', hintAt: 'ability:napeDive',
    abilities: [{ id: 'napeDive', kind: 'fieldMove', manner: 'aloft', attack: { pattern: 'slam', weapon: null }, nameKo: '뒷덜미 덮치기', factKo: '소리 없이 높이 떠올랐다가 등 뒤에서 뒷덜미로 내리꽂는다. 떠 있는 동안은 무엇도 닿지 않는다. 내려앉으면 날개를 접을 때까지 크게 빈다.',
      chance: 0.38, power: 1.5, telegraphed: true, timing: { windupMs: 1250, recoverMs: 1500, breakable: false } }],
  },
  vineSnake: {
    role: 'skirmisher', id: 'vineSnake', nameKo: '덩굴뱀', sprite: 'worm', art: 'vineSnake', canon: false, canonRef: ['C48'],
    stats: { quickness: 9, footwork: 7, precision: 8, deception: 13, poise: 5, pressure: 12 },
    level: 4, hp: 84, atk: 11, def: 1, intervalMs: 2100, evasion: 0.05, pursuit: 0.08,
    field: { hp: 66, atk: 24, intervalMs: 1700 }, xp: 29, col: [8, 16], drops: [{ itemId: 'snakeSkin', chance: 0.3 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 350, recoverMs: 500, breakable: true },
    affinity: { slash: 1.3, sweep: 1.1, strike: 0.8 },
    hintKo: '덩굴이 저 혼자 흔들리면 감으러 옵니다. 회피 위주로 빠져나오고, 감기면 소드 스킬로 끊으세요.', hintAt: 'ability:coil',
    abilities: [{ id: 'coil', kind: 'fieldMove', manner: 'grip', blows: 3, attack: { pattern: 'strike', weapon: null }, nameKo: '똬리 조이기', factKo: '덩굴인 척 늘어져 있다가 몸을 감고 세 번 죈다. 막을 수 없고, 한번 감기면 남은 것도 피하지 못한다. 처음에 비켜서면 빈 똬리만 남는다. 감긴 뒤에는 소드 스킬로 끊으면 풀린다.',
      chance: 0.3, power: 0.7, unblockable: true, telegraphed: true, timing: { windupMs: 850, recoverMs: 1000, breakable: true } }],
  },
  pauseMantis: {
    role: 'bruiser', id: 'pauseMantis', nameKo: '뜸들이사마귀', sprite: 'insect', art: 'mantis', canon: false, canonRef: ['C48'],
    stats: { quickness: 8, footwork: 5, precision: 10, deception: 16, poise: 4, pressure: 6 },
    level: 3, hp: 58, atk: 10, def: 1, intervalMs: 2450, evasion: 0.04, pursuit: 0.06,
    field: { hp: 46, atk: 24, intervalMs: 2050 }, xp: 19, col: [5, 11], drops: [{ itemId: 'mantisScythe', chance: 0.3 }],
    attack: { pattern: 'slash', weapon: null }, timing: { windupMs: 500, recoverMs: 600, breakable: true },
    affinity: { strike: 1.25, slam: 1.15, slash: 0.8 },
    hintKo: '낫을 들고 멈추면 아직 아닙니다. 한 박자 더 기다렸다 움직이세요.', hintAt: 'ability:heldCut',
    abilities: [{ id: 'heldCut', kind: 'fieldMove', manner: 'late', attack: { pattern: 'slash', weapon: null }, nameKo: '뜸 들인 낫질', factKo: '낫을 치켜든 채 멈춘다. 지금이다 싶을 때는 오지 않고, 한 박자 뒤에 벤다. 이 버릇을 추론하기 전에는 먼저 움직였다가 베이고, 알고 나면 보고 피할 수 있다.',
      chance: 0.36, power: 1.8, telegraphed: true, timing: { windupMs: 1500, recoverMs: 1000, breakable: false } }],
  },
  burrPorcupine: {
    role: 'bulwark', id: 'burrPorcupine', nameKo: '밤송이호저', sprite: 'beast', art: 'porcupine', canon: false, canonRef: ['C48'],
    stats: { quickness: 4, footwork: 5, precision: 7, deception: 7, poise: 14, pressure: 15 },
    level: 5, hp: 108, atk: 14, def: 2, intervalMs: 2500, evasion: 0.02, pursuit: 0.05,
    field: { hp: 88, atk: 28, intervalMs: 2000 }, xp: 43, col: [12, 23], drops: [{ itemId: 'porcupineQuill', chance: 0.32 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 550, recoverMs: 650, breakable: true },
    affinity: { strike: 1.25, thrust: 1.15, slash: 0.8, sweep: 0.85 },
    hintKo: '가시를 세우면 손을 멈추고, 들이받은 뒤 가시를 눕히는 동안 치세요.', hintAt: 'ability:quillBack',
    abilities: [{ id: 'quillBack', kind: 'fieldMove', manner: 'bristle', attack: { pattern: 'charge', weapon: null }, nameKo: '가시 등 들이받기', factKo: '등을 돌리고 가시를 세워 두 배로 부푼 뒤 뒷걸음으로 들이받는다. 가시를 세운 동안은 어디를 쳐도 절반만 들어간다. 들이받고 나면 가시를 눕히느라 크게 빈다.',
      chance: 0.36, power: 1.6, telegraphed: true, timing: { windupMs: 1200, recoverMs: 1400, breakable: false } }],
  },
  koboldShieldbearer: {
    role: 'bulwark', id: 'koboldShieldbearer', nameKo: '코볼트 방패잡이', sprite: 'humanoid', art: 'shieldKobold', canon: false, canonRef: ['C48'],
    stats: { quickness: 5, footwork: 6, precision: 8, deception: 4, poise: 17, pressure: 12 },
    level: 6, hp: 160, atk: 17, def: 4, intervalMs: 2500, evasion: 0.01, pursuit: 0.08,
    field: { hp: 105, atk: 25, intervalMs: 1900 }, xp: 60, col: [20, 38], drops: [{ itemId: 'koboldScrap', chance: 0.35 }],
    attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
    front: { id: 'shieldWall', nameKo: '앞세운 방패', chance: 0.5,
      factKo: '방패가 보는 쪽에서 치면 절반만 들어간다. 밀치려고 방패를 내릴 때와 균형을 잃었을 때는 제대로 들어간다. 방패는 하나뿐이라, 곁에 선 사람은 막지 못한다.' },
    affinity: { slam: 1.3, strike: 1.2, slash: 0.75 },
    hintKo: '방패를 보고 치면 반만 들어갑니다. 동료에게 앞을 맡기고 옆에서 치거나, 방패를 내릴 때 치세요.', hintAt: 'ability:shieldWall',
    abilities: [{ id: 'shieldShove', kind: 'fieldMove', attack: { pattern: 'strike', weapon: null }, nameKo: '방패째 밀치기', factKo: '방패를 한 뼘 내렸다가 몸무게를 실어 밀어붙인다. 내린 동안은 방패 위로 칼이 들어가고, 소드 스킬로 끊을 수 있다.',
      chance: 0.26, power: 1.6, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1100, breakable: true } }],
  },
  /* ---- the named ones of floor 1's stories (A47). They stand on no ground's table: only whoever is after them meets them. */
  greyMuzzle: {
    named: {}, role: 'charger', id: 'greyMuzzle', nameKo: '잿빛주둥이', sprite: 'canine', art: 'greyMuzzle', canon: false,
    stats: { quickness: 11, footwork: 14, precision: 12, deception: 9, poise: 11, pressure: 11 },
    level: 5, hp: 180, atk: 14, def: 3, intervalMs: 2100, evasion: 0.06, pursuit: 0.2,
    field: { hp: 170, atk: 24, intervalMs: 1700 }, xp: 110, col: [20, 34], drops: [{ itemId: 'wolfFang', chance: 1 }],
    attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 450, recoverMs: 550, breakable: true },
    affinity: { thrust: 1.2, sweep: 1.15, slam: 0.85 },
    hintKo: '늙어서 숨이 짧습니다. 덮친 뒤 숨을 고르는 순간을 노리세요.',
    abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '늙은 도약',
      factKo: '귀를 눕히고 한 번에 거리를 지운다. 착지하면 숨을 고르느라 오래 멈춘다.', chance: 0.26, power: 1.6,
      telegraphed: true, timing: { windupMs: 900, recoverMs: 1500, breakable: true } }],
  },
  oldTrapper: {
    named: { company: 'swampKoboldTrapper' }, role: 'skirmisher', id: 'oldTrapper', nameKo: '늙은 덫꾼', sprite: 'humanoid', art: 'greybeard', canon: false,
    stats: { quickness: 10, footwork: 10, precision: 12, deception: 17, poise: 10, pressure: 12 },
    level: 6, hp: 230, atk: 18, def: 4, intervalMs: 2200, evasion: 0.05, pursuit: 0.16,
    field: { hp: 220, atk: 31, intervalMs: 1700 }, xp: 190, col: [40, 64], drops: [{ itemId: 'trapCord', chance: 1 }],
    attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 550, recoverMs: 650, breakable: true },
    affinity: { sweep: 1.3, slash: 1.1, thrust: 0.85 },
    hintKo: '방울 소리가 나는 쪽으로 몸을 돌리지 마세요. 줄이 팽팽해지면 한 걸음 물러서세요.',
    abilities: [
      { id: 'bellSnare', kind: 'fieldMove', fieldEffect: 'lure', attack: { pattern: 'thrust', weapon: null }, nameKo: '방울 올가미',
        factKo: '방울을 울려 눈길을 끌고 올가미를 당긴다. 걸리면 다음 행동이 늦어진다. 기술을 추론한 뒤 방어 위주로 자리를 지키면 걸리지 않는다.',
        chance: 0.22, power: 1.35, telegraphed: true, timing: { windupMs: 950, recoverMs: 950, breakable: true } },
      { id: 'wetRope', kind: 'heavyCleave', attack: { pattern: 'sweep', weapon: null }, nameKo: '젖은 밧줄 후리기',
        factKo: '젖은 밧줄을 크게 돌려 후려친다. 준비가 길고, 휘두른 뒤 줄을 거두느라 멈춘다.',
        chance: 0.16, power: 1.8, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1400, breakable: true } },
    ],
  },
  nameThief: {
    named: { company: 'goblinLooter' }, role: 'skirmisher', id: 'nameThief', nameKo: '이름 꿴 도굴꾼', sprite: 'humanoid', art: 'tagger', canon: false,
    stats: { quickness: 14, footwork: 14, precision: 11, deception: 15, poise: 8, pressure: 10 },
    level: 6, hp: 220, atk: 17, def: 3, intervalMs: 1900, evasion: 0.07, pursuit: 0.2,
    field: { hp: 210, atk: 29, intervalMs: 1450 }, xp: 190, col: [50, 80], drops: [{ itemId: 'lootedTrinket', chance: 1 }],
    attack: { pattern: 'slash', weapon: 'blade' }, timing: { windupMs: 450, recoverMs: 550, breakable: true },
    affinity: { sweep: 1.3, strike: 1.1, thrust: 0.85 },
    hintKo: '목걸이가 흔들리면 파고듭니다. 휩쓸기로 길을 막으세요.',
    abilities: [
      { id: 'cutTag', kind: 'fieldMove', fieldEffect: 'snatch', attack: { pattern: 'slash', weapon: 'blade' }, nameKo: '이름표 끊기',
        factKo: '목과 허리의 끈을 노리고 파고든다. 막지 못하고 맞으면 이 개체의 콜 보상이 절반이 된다. 기술을 추론한 뒤 방어 위주로 싸우면 지킬 수 있다.',
        chance: 0.22, power: 1.3, telegraphed: true, timing: { windupMs: 750, recoverMs: 850, breakable: true } },
      { id: 'ruinLeap', kind: 'charge', attack: { pattern: 'charge', weapon: 'blade' }, nameKo: '담장 뛰어내리기',
        factKo: '무너진 담 위로 올라섰다가 몸을 던진다. 착지한 뒤에는 한동안 무릎을 펴지 못한다.',
        chance: 0.16, power: 1.7, telegraphed: true, timing: { windupMs: 1100, recoverMs: 1300, breakable: true } },
    ],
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
      { id: 'guards', atHp: 0.5, nameKo: '근위병 호출', factKo: '근위병을 불러들인다.', summon: { monsterId: 'ruinKoboldSentinel', count: 2 } },
      {
        id: 'weapon', atHp: 0.25, nameKo: '무기 교체', factKo: '도끼와 방패를 버리고 한 손에 창을 든다. 공격 간격이 짧아진다.',
        intervalMult: 0.75, atkMult: 1.15,
        abilities: [{ id: 'lordLeap', kind: 'lordLeap', swordSkill: true, attack: { pattern: 'slam', weapon: 'spear' }, nameKo: '도약 내려찍기', factKo: '뛰어올라 목표 지점을 창으로 내려찍는다. 착지 지점에 예고가 보인다.', chance: 0.3, power: 2.6, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1000, breakable: true } }],
      },
    ],
    raidWaves: {
      monsterId: 'ruinKoboldSentinel',
      gates: [{ x: 0.975, y: 0.12 }, { x: 0.975, y: 0.88 }],
      waves: [
        { id: 'guardsFirst', atHp: 0.75, count: 3, nameKo: '근위병 호출', factKo: '북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.' },
        { id: 'guards', atHp: 0.5, count: 3, nameKo: '근위병 호출', factKo: '북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.' },
        { id: 'guardsLast', atHp: 0.25, count: 3, nameKo: '근위병 호출', factKo: '북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.' },
      ],
    },
    canon: true, canonRef: ['C05'],
  },
  ...UPPER_MONSTERS,
  ...BEAST_MONSTERS,
};

/**
 * The phases of a boss as today's raids meet them, in the order they come: a raid wave takes the place of the older phase
 * with the same id. `joins`: how many guards come in with it.
 */
export function bossPhases(m: MonsterDef): { id: string; atHp: number; nameKo: string; factKo: string; joins: number }[] {
  const waves = m.raidWaves?.waves ?? [];
  const own = (m.phases ?? []).filter((p) => !waves.some((w) => w.id === p.id));
  return [
    ...waves.map(({ id, atHp, nameKo, factKo, count }) => ({ id, atHp, nameKo, factKo, joins: count })),
    ...own.map(({ id, atHp, nameKo, factKo, summon }) => ({ id, atHp, nameKo, factKo, joins: summon?.count ?? 0 })),
  ].sort((a, b) => b.atHp - a.atHp);
}

/** A boss phase by id, including its raid waves (their names and facts). */
export function phaseNameKo(m: MonsterDef | undefined, phaseId: string): string {
  return m?.phases?.find((p) => p.id === phaseId)?.nameKo ?? m?.raidWaves?.waves.find((w) => w.id === phaseId)?.nameKo ?? '';
}

/** What it is known for besides its ordinary attack: what is always so about it, then its moves. Each is a fact of its own, `ability:<id>`. */
export const habitsOf = (m: MonsterDef): readonly (MonsterHabit | MonsterAbility)[] => [m.front, m.keen, ...m.abilities].filter((h) => h !== undefined);

/** Those manners that are seen on the stage as something else than the kind of the attack. */
const SEEN_AS: Partial<Record<MoveManner, FoeMotion>> = { flurry: 'drum', grip: 'wrap', wide: 'whirl', late: 'hold', aloft: 'plunge', bristle: 'quills', thrown: 'throw',
  past: 'runby', lurk: 'pounce', grow: 'roll', flight: 'bound', feign: 'topple' };
const shapeOf = (p: AttackPattern): FoeMotion => (p === 'charge' ? 'rush' : p);
/** How an attack looks to whoever stands before it, whether or not there is a name for it: `null` for the ordinary one. */
export function motionOf(m: MonsterDef, abilityId: string | null): FoeMotion {
  const move = m.abilities.find((a) => a.id === abilityId);
  return move?.seenAs ?? (move?.manner && SEEN_AS[move.manner]) ?? (!move ? shapeOf(m.attack.pattern) : move.attack ? shapeOf(move.attack.pattern) : 'call');
}

/** Field cadence is independent of raid and duel presets. */
export function fieldInterval(mon: MonsterDef) {
  return mon.field?.intervalMs ?? mon.intervalMs;
}

export function getMonster(id: string): MonsterDef | undefined {
  return Object.prototype.hasOwnProperty.call(MONSTERS, id) ? MONSTERS[id] : undefined;
}
