import type { StageBoutView, StageEventView, StageView } from './api.ts';
import { WAY_ECHOES } from './enums.ts';

export const FIELD_VERSION = 1;
export type CombatInterest = 'summary' | 'stage';
export interface StageSubscription { interest: CombatInterest; after?: number }

/** Sequence is the array offset, including when events share a timestamp. No gameplay inference. */
export function references(e: StageEventView) {
  const actor = e.actor ?? ('i' in e ? e.i ?? 0 :
    e.k === 'switch' ? e.from : e.k === 'flank' ? -1-e.side :
    e.k === 'wind' || e.k === 'mon' || e.k === 'enc' || e.k === 'read' ? -1 :
    e.k === 'break' ? e.by ?? 0 : 0);
  const target = e.target ?? (e.k === 'switch' ? e.to : e.k === 'read' ? e.who :
    e.k === 'mon' || e.k === 'flank' || e.k === 'wind' || e.k === 'aid' ? e.tgt ?? 0 :
    ['hit','miss','ally','act','dot','break','clash'].includes(e.k) ? -1 : actor);
  return { actor, target };
}

/** A blow that a way of fighting strikes beside the usual order of attacks (A67). */
export const isEcho = (e: StageEventView): boolean => (e.k === 'hit' || e.k === 'ally') && !!e.way && WAY_ECHOES.includes(e.way);

/** Run only on resolved, visibility-filtered payloads. Explicit action IDs take precedence. */
export function indexActions(events: StageEventView[]): StageEventView[] {
  const pending = new Map<number,number>();
  const switches = new Map<number,number>();
  return events.map((event,seq) => {
    const e = { ...event };
    const {actor} = references(e);
    if (e.k === 'enc') { pending.clear(); switches.clear(); }
    if (e.k === 'switch' && !e.cover) switches.set(e.to,seq);
    if (e.k === 'wind' || (e.k === 'act' && e.a !== 'wait')) {
      e.action ??= seq;
      pending.set(actor,e.action);
    }
    // a way's own blow (A67) is an action by itself: whatever its hunter is preparing goes on
    if (isEcho(e)) { e.action ??= seq; return e; }
    if (e.k === 'mon' || e.k === 'hit' || e.k === 'miss' || e.k === 'ally' || e.k === 'cut' || e.k === 'break') {
      const key = e.k === 'break' ? -1 : actor;
      e.action ??= pending.get(key) ?? seq;
      pending.delete(key);
      const link = switches.get(key);
      if (link !== undefined) {
        if (e.k !== 'cut') e.link ??= link;
        switches.delete(key);
      }
    }
    return e;
  });
}

/** Normalize a v0 snapshot once, reject unsupported wire generations. */
export function readBouts(stage: StageView): StageBoutView[] {
  if (stage.version !== undefined && stage.version !== FIELD_VERSION) throw Error('unsupported field protocol');
  return stage.version ? stage.bouts : stage.bouts.map(b => ({ ...b, encounterId:b.at, ev:indexActions(b.ev) }));
}
