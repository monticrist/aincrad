import { CHAIN_BASIC, CHAIN_WAIT, ko, type MemberTimelineView } from '@aincrad/shared';
import { BALANCE, getSwordSkill, positionFor, styleFor } from '@aincrad/game-data';
import { stepMs, type HuntAlly } from '@aincrad/game-engine';

/**
 * A hunter's timeline as the field simulation runs it (A32): the same steps, timings, style and opening for the
 * character, a hired adventurer or another player. The swing interval includes the style's always-on change.
 */
export function timelineOf(al: HuntAlly): MemberTimelineView {
  const style = styleFor(al.weapon, al.style, al.role);
  const position = positionFor(al.position, al.role, al.kind === 'npc');
  const basicMs = Math.round(al.intervalMs * (1 + (style.base.interval ?? 0)));
  return {
    weapon: al.weapon, style: style.id, position: position.id, openMs: position.openMs + (al.delayMs ?? 0), switch: al.switch, basicMs,
    steps: al.chain.map((id) => {
      const s = al.skills.find((x) => x.id === id);
      if (s) {
        return {
          id, kind: 'skill' as const, nameKo: getSwordSkill(id)?.nameKo ?? id, ms: Math.round(stepMs('skill', s.startupMs, s.postMotionDelayMs, basicMs)),
          startupMs: Math.round(s.startupMs), postMs: Math.round(s.postMotionDelayMs),
        };
      }
      return id === CHAIN_WAIT
        ? { id, kind: 'wait' as const, nameKo: ko.doctrine.timeline.wait, ms: BALANCE.hunting.wait.ms, startupMs: 0, postMs: 0 }
        : { id: CHAIN_BASIC, kind: 'basic' as const, nameKo: ko.doctrine.timeline.basic, ms: basicMs, startupMs: 0, postMs: 0 };
    }),
  };
}
