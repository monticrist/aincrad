import { ko, type CharacterEventView } from '@aincrad/shared';
import { BALANCE, getSkill, getSwordSkill, getWay } from '@aincrad/game-data/public';
import { isWayLevel, wayLevelOf } from '@aincrad/game-engine/public';
import { appointment, relativeTime, fmt, walkMinutes } from '../../lib/format.ts';
import { EmptyState } from '../ui/EmptyState.tsx';

const E = ko.events;

/** rests and camp breaks of a settled stretch of hunting, if it says */
const restsIn = (camp: unknown) => { const c = camp as { rests?: number; breaks?: number } | undefined; return (c?.rests ?? 0) + (c?.breaks ?? 0); };

export function describe(e: CharacterEventView, now: number): string {
  const p = e.payload as Record<string, unknown>;
  const skillName = (id: unknown) => (typeof id === 'string' ? getSkill(id)?.nameKo ?? id : '');
  const technique = typeof p.swordSkillId === 'string' ? getSwordSkill(p.swordSkillId)?.nameKo : undefined;
  /** events from before towns were places of their own do not say which one it was */
  const town = typeof p.townKo === 'string' ? p.townKo : '마을';
  switch (e.type) {
    case 'garden_sown': return ko.workshop.garden.sown(String(p.name), Number(p.beds), Number(p.cost));
    case 'life_learned': return skillName(p.skillId) + ' 입문 · −' + p.cost + ' Col';
    case 'life_started': return String(p.name) + ' · ' + p.count + '회 시작';
    case 'weapon_enhanced': return ko.workshop.enhance.event[p.ok ? 'took' : 'missed'](String(p.name), Number(p.level)) + ' · −' + fmt(Number(p.cost)) + ' ' + ko.character.col
      + (Number(p.gain) > 0 ? ' · 숙련 +' + Number(p.gain).toFixed(1) : '');
    case 'life_stopped': return '생활 작업 중지 · 재료 또는 스킬을 확인하세요.';
    case 'life_meal': return String(p.name) + ' · 스트레스 −' + Number(p.relief).toFixed(1);
    case 'life_output': return String(p.name) + ' × ' + p.quantity + ' · 숙련 +' + Number(p.gain).toFixed(1)
      + (p.short ? ' · 재료 부족으로 중지' : p.finished ? ' · 완료' : '');
    case 'activity_settled':
      return `${technique ? technique + ' ' : ''}훈련 ${fmt(Number(p.bouts))}회 · 경험치 +${fmt(Number(p.xp))} · ${skillName(p.skillId)} 숙련도 +${Number(p.proficiency).toFixed(1)}`;
    case 'level_up':
      return ko.levelUp.reached(Number(p.level), isWayLevel(Number(p.level)) ? 'way' : wayLevelOf(Number(p.level)) === null ? 'growth' : null);
    case 'growth_chosen':
      if (typeof p.way === 'string') return ko.ways.event(String(p.level), getWay(p.way)?.nameKo ?? p.way);
      return `레벨 ${p.level} ${ko.archetypes[p.archetype as keyof typeof ko.archetypes] ?? ''} 적용`;
    case 'sword_skill_unlocked':
      return `소드 스킬 「${technique ?? p.swordSkillId}」 개방`;
    case 'activity_started':
      return p.activity === 'strike' ? E.strike_started : p.activity === 'travel' ? E.travel_started(town)
        : p.activity === 'hunting' ? E.hunt_started(p.walk ? walkMinutes(Number(p.walk)) : null) : `${technique || skillName(p.skillId)} 훈련 시작`;
    case 'hunt_settled':
      return `사냥 ${fmt(Math.max(1, Math.round((Number(p.bouts) * BALANCE.hunting.boutSeconds) / 60)))}분 · 처치 ${fmt(Number(p.kills))}${Number(p.chiefs) > 0 ? ` (${ko.away.sum.chiefs} ${p.chiefs})` : ''} · 경험치 +${fmt(Number(p.xp))} · 콜 +${fmt(Number(p.col))}${Number(p.potionsUsed) > 0 ? ` · 포션 ${p.potionsUsed}` : ''} · 최저 HP ${p.minHp}%`
        + (restsIn(p.camp) > 0 ? ` · ${ko.hunting.rest.feed(restsIn(p.camp))}` : '')
        + (Number(p.newFragments) || Number(p.upgradedFragments) ? ` · ${ko.hunting.rules.gains(Number(p.newFragments ?? 0), Number(p.upgradedFragments ?? 0))}` : '')
        + (Number(p.predictedEvades) > 0 ? ` · ${ko.familiarity.predicted(Number(p.predictedEvades))}` : '');
    case 'hunt_recall': return E.hunt_recall(town, p.reason === 'raid');
    case 'npc_rest_requested': return E.npc_rest_requested(String(p.name ?? '동료'), p.atDeparture === true);
    case 'weapon_broke': return E.weapon_broke(String(p.name), typeof p.next === 'string' ? p.next : null);
    case 'weapon_given': return E.weapon_given(String(p.name), town);
    case 'weapon_repaired': return E.weapon_repaired(String(p.name), town);
    case 'town_found': return E.town_found(town, String(p.by), p.turned === true);
    case 'party_joined': return E.party_joined(String(p.name));
    case 'party_left': return E.party_left(String(p.name), String(p.how));
    case 'party_led': return E.party_led(String(p.name), String(p.party));
    case 'party_ended': return E.party_ended(String(p.party));
    case 'party_dismissed': return E.party_dismissed(String(p.party));
    case 'party_asked': return E.party_asked(String(p.name), Number(p.level));
    case 'invited_came': return E.invited_came(String(p.name));
    case 'invited_by': return E.invited_by(String(p.name));
    case 'party_invited': return E.party_invited(String(p.name), String(p.party));
    case 'party_accepted': return E.party_accepted(String(p.party));
    case 'party_refused': return E.party_refused(String(p.party));
    case 'party_declined': return E.party_declined(String(p.name));
    case 'raid_joined': return E.raid_joined(String(p.party), typeof p.stays === 'string' ? p.stays : null);
    case 'raid_booked': return E.raid_booked(String(p.raid), appointment(Date.parse(String(p.startsAt)), now));
    case 'raid_unbooked': return E.raid_unbooked(String(p.raid));
    case 'raid_lapsed': return E.raid_lapsed(String(p.raid), String(p.why));
    case 'raid_left_behind': return E.raid_left_behind(String(p.raid), String(p.why));
    case 'raid_called_off': return E.raid_called_off(Number(p.floor));
    case 'floor_cleared': return E.floor_cleared(Number(p.floor));
    case 'tale_heard': return E.tale_heard(String(p.name), String(p.titleKo));
    case 'quest_lead': return E.quest_lead(String(p.questKo));
    case 'cake_eaten': return E.cake_eaten(fmt(Number(p.cost)), Number(p.tries), Array.isArray(p.shared) ? p.shared.join(', ') : '');
    case 'cake_shared': return E.cake_shared(String(p.by), Number(p.tries));
    case 'rock_layer': return E.rock_layer(String(p.questKo), Number(p.layer), Number(p.layers));
    case 'skill_taught': return E.skill_taught(skillName(p.skillId), p.slotted === true);
    case 'chest_opened': return E.chest_opened(String(p.name), String(p.got));
    case 'sight_found': return E.sight_found(String(p.name), String(p.got));
    case 'chest_seen': return E.chest_seen(String(p.name));
    case 'chest_lost': return E.chest_lost(String(p.name));
    case 'quest_scene': return E.quest_scene(String(p.questKo), String(p.sceneKo));
    case 'errand_heard': return E.errand_heard(String(p.errandKo), String(p.giverKo));
    case 'errand_taken': return E.errand_taken(String(p.errandKo));
    case 'errand_filled': return E.errand_filled(String(p.errandKo), String(p.townKo));
    case 'errand_handed': return E.errand_handed(String(p.errandKo), String(p.payKo));
    case 'beast_met': return E.beast_met(String(p.nameKo), Boolean(p.won), Boolean(p.felled));
    case 'work_given': return E.work_given(String(p.workKo), String(p.townKo), fmt(Number(p.amount)));
    case 'work_paid': return E.work_paid(String(p.workKo), String(p.townKo), String(p.wayKo));
    case 'incident_won': return E.incident_won(String(p.incidentKo), Number(p.kills));
    case 'incident_lost': return E.incident_lost(String(p.incidentKo), Number(p.kills));
    case 'incident_thanked': return E.incident_thanked(String(p.incidentKo), String(p.payKo));
    case 'quest_published': return E.quest_published(String(p.questKo));
    case 'quest_copied': return E.quest_copied(String(p.questKo), Number(p.n));
    // the floor's main quest goes without a name: there is one
    case 'quest_accepted': return typeof p.questKo === 'string' ? E.quest_begun(p.questKo) : E.quest_accepted;
    case 'quest_done': return typeof p.endingKo === 'string' ? E.quest_ended(String(p.questKo), p.endingKo) : E.quest_done;
    case 'hunt_policy_changed':
      return '사냥 중 운용 방식을 바꿨습니다 — 지금부터 적용';
    case 'hunt_withdrawn': return E.hunt_withdrawn(town, p.reason === 'player' || p.travelTo ? '' : String(p.reason));
    case 'hunt_escaped': return E.hunt_escaped(town);
    case 'shop_buy':
      return `구입 · 콜 -${fmt(Number(p.cost))}`;
    case 'shop_sell':
      return `판매 · 콜 +${fmt(Number(p.gain))}`;
    case 'equipped':
      return '장비 교체';
    case 'activity_stopped':
      return p.reason === 'player' ? '활동을 중단했습니다' : p.reason === 'replaced' ? '이전 활동을 교체했습니다' : '활동이 종료되었습니다';
    case 'character_created':
      return `${String(p.name)}, 시작의 도시에 도착`;
    default: {
      const label = E[e.type as keyof typeof E];
      return typeof label === 'string' ? label : e.type;
    }
  }
}

export function ProgressFeed({ events, now }: { events: CharacterEventView[]; now: number }) {
  if (events.length === 0) return <EmptyState>{ko.dashboard.noEvents}</EmptyState>;
  return (
    <ol className="feed">
      {events.map((e) => (
        <li key={e.id} className="feed-row" data-type={e.type}>
          <span className="feed-text">{describe(e, now)}</span>
          <time className="faint num" dateTime={e.createdAt}>{relativeTime(e.createdAt, now)}</time>
        </li>
      ))}
    </ol>
  );
}
