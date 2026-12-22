import { FIELD_VERSION, indexActions, type StageView, type WeaponType } from '@aincrad/shared';
import type { ChoreographyEventExt } from '../../choreography/adapter.ts';
import type { MonsterSprite } from '../../choreography/types.ts';

export const CHOREOGRAPHY_SCENARIOS = [
  'basic_melee',
  'skill_success',
  'prep_hit_continue',
  'prep_hit_delay',
  'prep_hit_cancel',
  'recovery_hit',
  'multi_hit_skill',
  'offensive_switch',
  'defensive_switch_protect',
  'monster_break',
  'coop_chain',
  'novice_vs_expert',
] as const;

export type ChoreographyScenarioId = (typeof CHOREOGRAPHY_SCENARIOS)[number];

export interface ScenarioMeta {
  id: ChoreographyScenarioId;
  nameKo: string;
  summaryKo: string;
  defaultSkillId?: string;
  paired: boolean;
  suggestCompare?: boolean;
}

export const SCENARIO_CATALOG: Record<ChoreographyScenarioId, ScenarioMeta> = {
  basic_melee: {
    id: 'basic_melee',
    nameKo: '1. 기본 근접 공격',
    summaryKo: '짧은 예비 동작, 직선 폭발 접근, 타격 정지, 곡선 공중 이탈과 착지의 비대칭 리듬.',
    paired: false,
  },
  skill_success: {
    id: 'skill_success',
    nameKo: '2. 소드 스킬 정상 발동',
    summaryKo: '고유 준비 자세와 무기 발광 축적 후 권위 발동 시점에 맞춰 돌진·타격·후딜레이·이탈.',
    defaultSkillId: 'slant',
    paired: false,
  },
  prep_hit_continue: {
    id: 'prep_hit_continue',
    nameKo: '3. 준비 중 피격 — 유지 (Outcome A)',
    summaryKo: '준비 중 방어/경미 피격: 현재 준비 포즈에서 즉각 반동 후 발광과 자세를 복원해 정시 발동.',
    defaultSkillId: 'slant',
    paired: false,
  },
  prep_hit_delay: {
    id: 'prep_hit_delay',
    nameKo: '4. 준비 중 피격 — 경직 지연 (Outcome B)',
    summaryKo: '준비 중 피격 경직: 현재 포즈가 흐트러진 뒤 균형 회복·재조준을 거쳐 권위 지연 시각에 발동.',
    defaultSkillId: 'vertical',
    paired: false,
  },
  prep_hit_cancel: {
    id: 'prep_hit_cancel',
    nameKo: '5. 준비 중 피격 — 완전 취소 (Outcome C)',
    summaryKo: '적 소드 스킬에 준비 중단(cut): 포즈 붕괴·무기 발광 소멸·중단 경직, 취소된 공격은 절대 실행 안 됨.',
    defaultSkillId: 'horizontal',
    paired: false,
  },
  recovery_hit: {
    id: 'recovery_hit',
    nameKo: '6. 소드 스킬 후딜레이 중 피격',
    summaryKo: '타격 직후 후딜레이 취약 상태에서 카운터 피격: 아이들 리셋 없이 현재 복귀 자세에서 강한 반동.',
    defaultSkillId: 'vorpalStrike',
    paired: false,
  },
  multi_hit_skill: {
    id: 'multi_hit_skill',
    nameKo: '7. 다단 히트 소드 스킬',
    summaryKo: '호리즌탈 스퀘어 4연격: 타격 사이 아이들 복귀 없이 직전 피니시 포즈에서 다음 연격을 연속 연결.',
    defaultSkillId: 'horizontalSquare',
    paired: false,
  },
  offensive_switch: {
    id: 'offensive_switch',
    nameKo: '8. 공격 스위치 (Offensive Switch)',
    summaryKo: '선행자 공중 곡선 이탈과 후속자 폭발적 단거리 진입이 겹치며 교차 후 권위 타격·진형 영속.',
    defaultSkillId: 'slant',
    paired: true,
  },
  defensive_switch_protect: {
    id: 'defensive_switch_protect',
    nameKo: '9. 방어 스위치 (준비 아군 보호)',
    summaryKo: '소드 스킬 준비 중인 아군 앞을 동료가 긴급 가로막아 방어(허구 반격 없음)하고 아군은 준비 유지 후 발동.',
    defaultSkillId: 'vertical',
    paired: true,
  },
  monster_break: {
    id: 'monster_break',
    nameKo: '10. 몬스터 공격 중단 (BREAK)',
    summaryKo: '적의 긴 예비 동작을 플레이어 소드 스킬로 선제 타격해 브레이크 경직과 텔레그래프 붕괴 연출.',
    defaultSkillId: 'sonicLeap',
    paired: false,
  },
  coop_chain: {
    id: 'coop_chain',
    nameKo: '11. 연속 협동 공격',
    summaryKo: '선공 소드 스킬 -> 공격 스위치 교차 -> 파트너 연격 -> 재교대 마무리로 이어지는 연속 협동 검술.',
    defaultSkillId: 'verticalArc',
    paired: true,
  },
  novice_vs_expert: {
    id: 'novice_vs_expert',
    nameKo: '12. 초보자 vs 달인 비교',
    summaryKo: '동일 전투 이벤트에서 입문(큰 예비동작·긴 시각 복귀)과 달인(절제된 준비·정확한 궤적)을 나란히 비교.',
    defaultSkillId: 'slant',
    paired: false,
    suggestCompare: true,
  },
};

export interface EnemyPreset {
  id: string;
  nameKo: string;
  sprite: MonsterSprite;
  abilityKo: string;
  scene: import('@aincrad/shared').FieldScene;
}

export const ENEMY_PRESETS: readonly EnemyPreset[] = [
  { id: 'frenzyBoar', nameKo: '프렌지 보어', sprite: 'beast', abilityKo: '돌진', scene: 'meadow' },
  { id: 'littleNepenthes', nameKo: '리틀 네펜데스', sprite: 'plant', abilityKo: '산성액', scene: 'forest' },
  { id: 'forestWolf', nameKo: '숲 늑대', sprite: 'canine', abilityKo: '물기', scene: 'forest' },
  { id: 'ruinKoboldTrooper', nameKo: '루인 코볼트 트루퍼', sprite: 'humanoid', abilityKo: '호월 베기', scene: 'ruins' },
];

/**
 * Build a reproducible StageView v1 packet for any of the 12 mandatory choreography scenarios.
 */
export function buildScenarioFixture(
  scenario: ChoreographyScenarioId,
  options: { weapon?: WeaponType; skillId?: string; skillNameKo?: string; enemyId?: string } = {},
): StageView {
  const weapon: WeaponType = options.weapon ?? 'oneHandedSword';
  const enemy = ENEMY_PRESETS.find((e) => e.id === options.enemyId) ?? ENEMY_PRESETS[0]!;
  const skillId = options.skillId ?? SCENARIO_CATALOG[scenario].defaultSkillId ?? 'slant';
  const skillName = options.skillNameKo ?? skillId;
  const ev: ChoreographyEventExt[] = [
    { t: 0, k: 'enc', name: enemy.nameKo, sprite: enemy.sprite, amb: false, level: 3 },
  ];

  const paired = SCENARIO_CATALOG[scenario].paired;

  switch (scenario) {
    case 'basic_melee':
      ev.push(
        { t: 280, k: 'act', a: 'basic', d: 780 },
        { t: 480, k: 'hit', skill: null, dmg: 16, m: 0.84 },
        { t: 1220, k: 'act', a: 'basic', d: 780 },
        { t: 1420, k: 'hit', skill: null, dmg: 18, m: 0.66 },
      );
      break;

    case 'skill_success':
    case 'novice_vs_expert':
      ev.push(
        { t: 260, k: 'act', a: 'skill', skill: skillName, skillId, s: 760, d: 1620, baseStartupMs: 760 },
        { t: 1020, k: 'hit', skill: skillName, dmg: 38, m: 0.62 },
        { t: 2050, k: 'act', a: 'basic', d: 760 },
        { t: 2240, k: 'hit', skill: null, dmg: 16, m: 0.46 },
      );
      break;

    case 'prep_hit_continue':
      // Hit during preparation (guarded/grazing) -> Outcome A: recoils from exact prep pose, restores, activates at original t=1120
      ev.push(
        { t: 220, k: 'wind', ability: enemy.abilityKo, w: 540 },
        { t: 320, k: 'act', a: 'skill', skill: skillName, skillId, s: 800, d: 1650, baseStartupMs: 800 },
        { t: 760, k: 'mon', res: 'guard', ability: enemy.abilityKo, dmg: 9, h: 91, startup: 1, prepOutcome: 'continue' },
        { t: 1120, k: 'hit', skill: skillName, dmg: 40, m: 0.6 },
      );
      break;

    case 'prep_hit_delay':
      // Hit during preparation causes hitStaggerMs delay -> Outcome B: disrupts prep, staggers & re-anchors, activates late at t=1420
      ev.push(
        { t: 200, k: 'wind', ability: enemy.abilityKo, w: 580 },
        { t: 300, k: 'act', a: 'skill', skill: skillName, skillId, s: 1120, d: 1960, baseStartupMs: 820 },
        { t: 780, k: 'mon', res: 'counter', ability: enemy.abilityKo, dmg: 24, h: 76, startup: 1, prepOutcome: 'delay', staggerMs: 320 },
        { t: 1420, k: 'hit', skill: skillName, dmg: 39, m: 0.61 },
      );
      break;

    case 'prep_hit_cancel':
      // Enemy Sword Skill hits during preparation -> Outcome C: explicit `cut`, pose collapses, glow dissipates, zero attack!
      ev.push(
        { t: 180, k: 'wind', ability: '호월 베기', w: 680 },
        { t: 300, k: 'act', a: 'skill', skill: skillName, skillId, s: 560, d: 1060, baseStartupMs: 860 },
        { t: 860, k: 'mon', res: 'counter', ability: '호월 베기', dmg: 34, h: 66, startup: 1, prepOutcome: 'cancel' },
        { t: 860, k: 'cut', skill: skillName },
      );
      break;

    case 'recovery_hit':
      // Sword Skill lands cleanly at t=1000, then enemy counter-hits during post-motion recovery at t=1320
      ev.push(
        { t: 240, k: 'act', a: 'skill', skill: skillName, skillId, s: 760, d: 1800 },
        { t: 620, k: 'wind', ability: enemy.abilityKo, w: 700 },
        { t: 1000, k: 'hit', skill: skillName, dmg: 48, m: 0.52 },
        { t: 1320, k: 'mon', res: 'counter', ability: enemy.abilityKo, dmg: 32, h: 68 },
      );
      break;

    case 'multi_hit_skill': {
      const mId = skillId === 'verticalArc' || skillId === 'daggerTwinFang' || skillId === 'horizontalSquare'
        ? skillId
        : 'horizontalSquare';
      const hits = mId === 'horizontalSquare' ? 4 : 2;
      const stepMs = 240;
      ev.push({ t: 260, k: 'act', a: 'skill', skill: skillName, skillId: mId, s: 780, d: 780 + hits * stepMs + 520 });
      for (let n = 0; n < hits; n++) {
        ev.push({
          t: 1040 + n * stepMs,
          k: 'hit',
          action: 1,
          skill: skillName,
          dmg: 18,
          m: Math.max(0.1, Number((1 - (n + 1) * (0.72 / hits)).toFixed(2))),
        });
      }
      break;
    }

    case 'offensive_switch':
      ev.push(
        { t: 240, k: 'act', a: 'skill', skill: skillName, skillId, s: 680, d: 1450 },
        { t: 640, k: 'act', a: 'skill', i: 1, skill: '슬랜트', skillId: 'slant', s: 680, d: 1400 },
        { t: 920, k: 'hit', skill: skillName, dmg: 34, m: 0.66 },
        { t: 960, k: 'switch', from: 0, to: 1, prepared: 1 },
        { t: 1320, k: 'ally', i: 1, skill: '슬랜트', dmg: 38, m: 0.28 },
      );
      break;

    case 'defensive_switch_protect':
      // Hunter 0 prepares a Sword Skill while Enemy winds up; Partner 1 triggers Defensive Switch (cover: 1)
      // to intercept the blow without inventing a counter-attack, letting Hunter 0 complete preparation safely!
      ev.push(
        { t: 240, k: 'wind', ability: enemy.abilityKo, w: 940, tgt: 0 },
        { t: 360, k: 'act', a: 'skill', skill: skillName, skillId, s: 1240, d: 2100 },
        { t: 920, k: 'switch', from: 0, to: 1, cover: 1 },
        { t: 1180, k: 'mon', res: 'guard', ability: enemy.abilityKo, dmg: 14, h: 100, tgt: 1, ah: 86 },
        { t: 1600, k: 'hit', skill: skillName, dmg: 44, m: 0.56 },
      );
      break;

    case 'monster_break':
      ev.push(
        { t: 200, k: 'wind', ability: enemy.abilityKo, w: 1250 },
        { t: 320, k: 'act', a: 'skill', skill: skillName, skillId, s: 720, d: 1550 },
        { t: 1040, k: 'hit', skill: skillName, dmg: 42, m: 0.58, punish: 1.6 },
        { t: 1040, k: 'break', ability: enemy.abilityKo, by: 0 },
      );
      break;

    case 'coop_chain':
      ev.push(
        { t: 220, k: 'act', a: 'skill', skill: skillName, skillId, s: 640, d: 1380 },
        { t: 540, k: 'act', a: 'skill', i: 1, skill: '호리즌탈', skillId: 'horizontal', s: 680, d: 1400 },
        { t: 860, k: 'hit', skill: skillName, dmg: 30, m: 0.7 },
        { t: 880, k: 'switch', from: 0, to: 1, prepared: 1 },
        { t: 1220, k: 'ally', i: 1, skill: '호리즌탈', dmg: 32, m: 0.38 },
        { t: 1460, k: 'act', a: 'skill', skill: '레이지 스파이크', skillId: 'rageSpike', s: 580, d: 1350 },
        { t: 1640, k: 'switch', from: 1, to: 0, prepared: 1 },
        { t: 2040, k: 'hit', skill: '레이지 스파이크', dmg: 38, m: 0, sw: 1 },
        { t: 2040, k: 'kill', h: 100, effort: 1, col: 18, drops: [], xp: 24 },
      );
      break;
  }

  const normalized = indexActions(ev);
  return {
    version: FIELD_VERSION,
    scene: enemy.scene,
    weapon,
    boutMs: 15000,
    cursor: 15000,
    bouts: [
      {
        encounterId: `choreo/${scenario}`,
        at: new Date(0).toISOString(),
        phase: 'hunting',
        h0: 100,
        maxHp: 100,
        dur: normalized.at(-1)?.t ?? 0,
        slots: paired ? [0, 3] : [0],
        ev: normalized,
        party: paired
          ? [{ name: '바렌', role: 'tank', weapon: 'oneHandedSword', kind: 'npc', hp: 100, maxHp: 100 }]
          : [],
      },
    ],
  };
}
