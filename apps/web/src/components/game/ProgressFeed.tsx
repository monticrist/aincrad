import { ko, type CharacterEventView } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data';
import { relativeTime, fmt } from '../../lib/format.ts';
import { EmptyState } from '../ui/EmptyState.tsx';

function describe(e: CharacterEventView): string {
  const p = e.payload as Record<string, unknown>;
  const skillName = (id: unknown) => (typeof id === 'string' ? getSkill(id)?.nameKo ?? id : '');
  switch (e.type) {
    case 'activity_settled':
      return `훈련 ${fmt(Number(p.bouts))}회 · 경험치 +${fmt(Number(p.xp))} · ${skillName(p.skillId)} 숙련도 +${Number(p.proficiency).toFixed(1)}`;
    case 'level_up':
      return `레벨 ${p.level} 도달 — 성장 선택 대기`;
    case 'growth_chosen':
      return `레벨 ${p.level} ${ko.archetypes[p.archetype as keyof typeof ko.archetypes] ?? ''} 적용`;
    case 'sword_skill_unlocked': {
      const ss = getSkill(String(p.skillId))?.swordSkills.find((s) => s.id === p.swordSkillId);
      return `소드 스킬 「${ss?.nameKo ?? p.swordSkillId}」 개방`;
    }
    case 'activity_started':
      return `${skillName(p.skillId)} 훈련 시작`;
    case 'activity_stopped':
      return p.reason === 'player' ? '활동을 중단했습니다' : p.reason === 'replaced' ? '이전 활동을 교체했습니다' : '활동이 종료되었습니다';
    case 'character_created':
      return `${String(p.name)}, 시작의 도시에 도착`;
    default:
      return ko.events[e.type as keyof typeof ko.events] ?? e.type;
  }
}

export function ProgressFeed({ events, now }: { events: CharacterEventView[]; now: number }) {
  if (events.length === 0) return <EmptyState>{ko.dashboard.noEvents}</EmptyState>;
  return (
    <ol className="feed">
      {events.map((e) => (
        <li key={e.id} className="feed-row" data-type={e.type}>
          <span className="feed-text">{describe(e)}</span>
          <time className="faint num" dateTime={e.createdAt}>{relativeTime(e.createdAt, now)}</time>
        </li>
      ))}
    </ol>
  );
}
