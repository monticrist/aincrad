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
}

export const ENCOUNTERS: readonly EncounterDef[] = [
  { id: 'f1-e1', floor: 1, areaId: 'f1-west-field', nameKo: '평원의 무리', level: 1, enemies: [{ monsterId: 'frenzyBoar', count: 4 }], bonusCol: 10 },
  { id: 'f1-e2', floor: 1, areaId: 'f1-horunka-forest', nameKo: '숲 속의 습격', level: 3, enemies: [{ monsterId: 'forestWolf', count: 3 }, { monsterId: 'littleNepenthes', count: 1 }], bonusCol: 25 },
  { id: 'f1-e3', floor: 1, areaId: 'f1-labyrinth-outskirts', nameKo: '미궁 외곽 순찰대', level: 5, enemies: [{ monsterId: 'ruinKoboldTrooper', count: 3 }], bonusCol: 60 },
  {
    id: 'f1-boss', floor: 1, areaId: 'f1-labyrinth-outskirts', nameKo: '제1층 보스 방', level: 8,
    enemies: [{ monsterId: 'koboldLord', count: 1 }, { monsterId: 'ruinKoboldSentinel', count: 3 }], bonusCol: 300, boss: true,
  },
];

export function getEncounter(id: string): EncounterDef | undefined {
  return ENCOUNTERS.find((e) => e.id === id);
}
