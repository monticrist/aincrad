import type { WeaponType } from '@aincrad/shared';

/**
 * Tactical (party) combat content. Original rules (adaptations A20–A22): roles, NPC adventurers, directive catalog,
 * encounter groups and the battlefield shapes of monster abilities are game design, not canon.
 */

export const ROLES = ['tank', 'striker', 'support'] as const;
export type Role = (typeof ROLES)[number];

export const DIRECTIVE_CATEGORIES = [
  'formation', 'offense', 'defense', 'targetPriority', 'switch', 'swordSkill', 'mechanic', 'recovery', 'withdrawal', 'timing',
] as const;
export type DirectiveCategory = (typeof DIRECTIVE_CATEGORIES)[number];

/** A directive can require knowledge about the encounter's monsters. Evaluated by the server for the commander. */
export interface DirectiveRequirement {
  /** 'interval' = every monster type's attack interval; 'ability' = at least one telegraphed ability */
  fact: 'interval' | 'ability';
  min: 'observed' | 'inferred' | 'verified';
}

export interface DirectiveDef {
  id: string;
  category: DirectiveCategory;
  nameKo: string;
  effectKo: string;
  requires?: DirectiveRequirement;
}

const d = (category: DirectiveCategory, id: string, nameKo: string, effectKo: string, requires?: DirectiveRequirement): DirectiveDef =>
  ({ id, category, nameKo, effectKo, ...(requires ? { requires } : {}) });

export const DIRECTIVES: readonly DirectiveDef[] = [
  d('formation', 'line', '기본 대형', '방패병이 앞에서 막고, 공격수는 옆에서, 지원은 뒤에서 움직입니다.'),
  d('formation', 'spread', '산개', '서로 거리를 벌립니다. 범위 공격에 여럿이 함께 맞지 않지만 지원이 닿기 어렵습니다.'),
  d('formation', 'tight', '밀집', '붙어서 움직입니다. 지원이 빨리 닿지만 범위 공격에 함께 맞기 쉽습니다.'),
  d('offense', 'balanced', '균형', '각자 맡은 적을 상대합니다.'),
  d('offense', 'focus', '집중 공격', '모두 우선 목표 하나에 공격을 모읍니다.'),
  d('offense', 'cautious', '틈 노리기', '적의 공격 간격을 읽고, 반격당하지 않을 틈에만 공격합니다.', { fact: 'interval', min: 'inferred' }),
  d('defense', 'standard', '기본 방어', '회피·쳐내기·막기를 상황에 맞게 씁니다.'),
  d('defense', 'guard', '막기 중시', '막기가 늘고 회피가 줄며, 공격이 조금 느려집니다.'),
  d('defense', 'evade', '회피 중시', '회피와 예비 동작 읽기가 늘고 막기가 줄어듭니다.'),
  d('targetPriority', 'threat', '방패병의 적', '방패병이 붙잡고 있는 적을 먼저 칩니다.'),
  d('targetPriority', 'weakest', '약한 적부터', '체력이 가장 낮아 보이는 적을 먼저 쓰러뜨립니다.'),
  d('targetPriority', 'nearest', '가까운 적', '가장 가까운 적을 칩니다. 이동이 적습니다.'),
  d('switch', 'on', '스위치 · 효율 중시', '각자 준비되는 대로 공격하고 동료가 만든 경직 안에 기술이 닿으면 교대합니다.'),
  d('switch', 'disciplined', '스위치 · 규율 중시', '동료가 준비 중이면 잠시 기다려 두 기술의 타격을 엇갈리게 합니다.'),
  d('switch', 'off', '스위치 안 함', '각자 따로 공격합니다.'),
  d('swordSkill', 'opportunistic', '기회될 때', '적의 다음 공격 전에 끝낼 수 있을 때만 소드 스킬을 씁니다.'),
  d('swordSkill', 'finisher', '마무리용', '적의 체력이 낮을 때만 소드 스킬을 씁니다.'),
  d('swordSkill', 'aggressive', '적극적', '쓸 수 있을 때마다 씁니다. 빠르지만 후딜레이에 반격당하기 쉽습니다.'),
  d('mechanic', 'react', '보고 피하기', '예비 동작을 본 사람이 각자 피합니다.'),
  d('mechanic', 'preempt', '미리 벌리기', '알고 있는 특수 공격의 예비 동작이 보이면 모두 범위 밖으로 물러납니다.', { fact: 'ability', min: 'inferred' }),
  d('mechanic', 'hold', '버티기', '피하지 않고 공격을 이어 갑니다. 방패병의 막기에 맡깁니다.'),
  d('recovery', 'standard', '보통', '체력 50%에서 포션을 마십니다.'),
  d('recovery', 'early', '일찍', '체력 65%에서 포션을 마십니다. 포션이 빨리 떨어집니다.'),
  d('recovery', 'late', '늦게', '체력 30%에서 포션을 마십니다.'),
  d('withdrawal', 'individual', '각자 후퇴', '각자의 후퇴선에서 전장을 벗어납니다.'),
  d('withdrawal', 'early', '이른 후퇴', '후퇴선보다 15% 높은 체력에서 벗어납니다.'),
  d('withdrawal', 'together', '함께 후퇴', '두 명 이상이 위급해지면 전원이 함께 물러납니다.'),
  // R1.6b (combat-1.1): how members time their own impacts against their allies'. Personal/party sequencing, not the
  // raid's mission schedule; each member still judges by what it sees and its own attributes.
  d('timing', 'chain', '연계', '동료의 기술이 닿는 때를 보고, 그 직후에 이어서 닿도록 자기 기술의 시작을 맞춥니다.'),
  d('timing', 'independent', '각자', '동료의 타이밍과 상관없이 각자 준비되는 대로 기술을 씁니다.'),
  d('timing', 'sync', '동시', '동료와 같은 순간에 기술이 닿도록 시작을 맞춥니다. 짧은 틈에 한꺼번에 쏟아붓습니다.'),
  d('timing', 'opportunistic', '틈 노리기', '적의 경직·회복처럼 눈에 보이는 틈이 생길 때 기술을 넣습니다.'),
];

export const DEFAULT_DIRECTIVES: Record<DirectiveCategory, string> = {
  formation: 'line', offense: 'balanced', defense: 'standard', targetPriority: 'threat', switch: 'on',
  swordSkill: 'opportunistic', mechanic: 'react', recovery: 'standard', withdrawal: 'individual', timing: 'chain',
};

export function getDirective(category: string, id: string): DirectiveDef | undefined {
  return DIRECTIVES.find((x) => x.category === category && x.id === id);
}

/**
 * The drawn figures of the stage, by the companions they were drawn after: everybody in the gate town has seen these six.
 * All other companions are the server's to tell of (companions.ts), so the client carries nobody its player has not met.
 */
export const STAGE_FIGURES: readonly { nameKo: string; armor: string; weapon: WeaponType }[] = [
  { nameKo: '바렌', armor: 'leatherCoat', weapon: 'oneHandedSword' }, { nameKo: '도르카', armor: 'leatherCoat', weapon: 'mace' },
  { nameKo: '리안', armor: 'clothTunic', weapon: 'rapier' }, { nameKo: '카이엔', armor: 'clothTunic', weapon: 'oneHandedSword' },
  { nameKo: '미오', armor: 'clothTunic', weapon: 'dagger' }, { nameKo: '세라', armor: 'leatherCoat', weapon: 'spear' },
];
