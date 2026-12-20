import type { AttackPattern } from './attacks.ts';

/** Each role poses a different decision. Species own their moves and damage affinities.
 * exposure scales the chance of a sidestep against a particular attack. */
interface MonsterRole {
  nameKo: string;
  cueKo: string;
  /** Do not reveal a counter until its underlying fact is verified. */
  evidence: string;
  mobility: number;
  exposure: Partial<Record<AttackPattern, number>>;
}

export const MONSTER_ROLES = {
  charger: { evidence: 'ability:charge', nameKo: '돌진형', cueKo: '몸을 낮추면 돌진에 대비하고, 지나간 직후를 노리세요.',
    mobility: 0.65, exposure: { thrust: 0.45 } },
  sprayer: { evidence: 'ability:acidSpit', nameKo: '분사형', cueKo: '산성액은 가드와 패링을 뚫습니다. 회피할 시간을 남기세요.',
    mobility: 0, exposure: {} },
  skirmisher: { evidence: 'affinity:sweep', nameKo: '교란형', cueKo: '빠르게 움직이므로 휩쓸기로 이동 경로를 덮으세요.',
    mobility: 1, exposure: { sweep: 0.25, charge: 0.6 } },
  stinger: { evidence: 'affinity:thrust', nameKo: '급습형', cueKo: '공중에서 멈추면 찌르기로 날아들기 전에 견제하세요.',
    mobility: 0.8, exposure: { thrust: 0.3 } },
  bruiser: { evidence: 'ability:heavyCleave', nameKo: '강격형', cueKo: '도끼를 높이 들면 방어를 우선하고 내려찍은 뒤 반격하세요.',
    mobility: 0.8, exposure: { thrust: 0.65 } },
  bulwark: { evidence: 'affinity:strike', nameKo: '수비형', cueKo: '단단한 방어를 뚫으려면 타격을 쓰세요.',
    mobility: 0.5, exposure: { strike: 0.35, slam: 0.35 } },
  commander: { evidence: 'defense', nameKo: '지휘형', cueKo: '공격과 방어를 맡을 인원을 나누세요.',
    mobility: 0, exposure: {} },
} as const satisfies Record<string, MonsterRole>;

export type MonsterRoleId = keyof typeof MONSTER_ROLES;
export function monsterRole(id: MonsterRoleId): MonsterRole {
  return MONSTER_ROLES[id];
}
