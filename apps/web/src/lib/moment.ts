import { indexActions, type StageBoutView, type StageEventView } from '@aincrad/shared';
import { closestMoment } from '@aincrad/game-engine/public';

/**
 * A recorded bout told as a scene (A62): the fight in which somebody came nearest to death, and the few lines it comes down to.
 * Everything here is read out of the fight as the server wrote it down; nothing is made up, and what the record does not say
 * is not said.
 */
export type Beat = {
  /** fight time of it (ms), and the HP it is about at that point (0–1) */
  t: number;
  hp: number;
} & (
  /** `amb`: they came unseen; `camp`: and at a rest; `big`: the one in front was the leader of its kind (A63) or a great beast (A76) */
  | { k: 'met'; foes: { name: string; n: number }[]; amb: boolean; camp: boolean; big?: 'chief' | 'great' }
  /** hit so often up to the worst of it, and the heaviest blow among them */
  | { k: 'hurt'; n: number; foe: string; ability: string | null; dmg: number }
  /** somebody stepped in for whoever was in danger: in front of them, or in their turn */
  | { k: 'cover' | 'step' | 'aid'; by: string }
  | { k: 'drank' }
  /** broke off what the enemy was winding up for */
  | { k: 'broke'; by: string }
  /** `last`: of several */
  | { k: 'won'; by: string; skill: string | null; foe: string; last: boolean }
  /** the blow that was one too many */
  | { k: 'dead'; foe: string; ability: string | null }
  | { k: 'fled' | 'crystal' | 'fell' | 'parted' }
);
export interface Tale {
  /** whose moment it was; 나 for the character */
  who: string;
  low: number;
  /** the moment itself */
  t: number;
  beats: Beat[];
  /** what turned it: the help that came, or how it was over */
  turn: Beat | null;
}

/** What a headline can hang on: what turned it, or something else that is true of that fight. */
export type Hook = { k: 'turn' } | { k: 'big'; foe: string } | { k: 'camp' | 'ambush' } | { k: 'crowd' | 'many'; n: number } | { k: 'one'; foe: string; ability: string | null };
const CROWD = 3, MANY = 4;
/** How a fight was lost or left goes before everything, and then that it was a great beast; otherwise there is more than one thing to say of it. */
export function hooksOf({ turn, beats }: Tale): Hook[] {
  if (turn && ['dead', 'fell', 'fled', 'crystal'].includes(turn.k)) return [{ k: 'turn' }];
  const met = beats.find((b) => b.k === 'met'), hurt = beats.find((b) => b.k === 'hurt'), foes = met?.foes.reduce((n, f) => n + f.n, 0) ?? 0;
  const big = met?.big ? [{ k: 'big' as const, foe: met.foes[0]!.name }] : [];
  if (met?.big === 'great') return big;
  return [
    ...(turn ? [{ k: 'turn' as const }] : []), ...big, ...(met?.camp ? [{ k: 'camp' as const }] : met?.amb ? [{ k: 'ambush' as const }] : []),
    ...(foes >= CROWD ? [{ k: 'crowd' as const, n: foes }] : []),
    ...(hurt?.n === 1 ? [{ k: 'one' as const, foe: hurt.foe, ability: hurt.ability }] : hurt && hurt.n >= MANY ? [{ k: 'many' as const, n: hurt.n }] : []),
  ];
}

const ME = '나';
const isFight = (e: StageEventView) => e.k === 'enc' && !e.continuing;

/** The fight of a bout its closest moment lies in, by itself: what came before it is taken into account and not shown. */
export function closestFight(b: StageBoutView): StageBoutView {
  const at = closestMoment(b);
  if (!at) return b;
  const met = b.ev.flatMap((e, i) => (isFight(e) ? [i] : []));
  const from = met.filter((i) => b.ev[i]!.t <= at.t).at(-1) ?? 0, next = met.find((i) => i > from) ?? b.ev.length;
  const start = from === met[0] ? 0 : from, before = b.ev.slice(0, start);
  if (!start && next === b.ev.length) return b;
  const slots = b.slots && [...b.slots];
  for (const e of before) if (slots && e.k === 'switch') [slots[e.from], slots[e.to]] = [slots[e.to]!, slots[e.from]!];
  // the references between events count from the beginning of the record, so they are taken anew
  const ev = indexActions(b.ev.slice(start, next).map((e) => { const { action: _, link: __, ...rest } = e; return rest as StageEventView; }));
  return {
    ...b, ev, ...(slots && { slots }), h0: Math.round(hpAt(b, 0, before) * b.maxHp),
    ...(b.party && { party: b.party.map((p, i) => ({ ...p, hp: Math.round(hpAt(b, i + 1, before) * p.maxHp) })) }),
  };
}

/** The share of HP somebody (0 = the character) is left with after these events. */
function hpAt(b: StageBoutView, who: number, events: readonly StageEventView[]): number {
  const mate = b.party?.[who - 1], max = who ? mate?.maxHp ?? 1 : b.maxHp;
  let hp = who ? mate?.hp ?? max : b.h0;
  for (const e of events) {
    if (!who && 'h' in e && e.k !== 'strain' && e.k !== 'regen') hp = e.h;
    else if ((e.k === 'strain' || e.k === 'regen') && e.i === who) hp = e.h;
    else if ((e.k === 'mon' || e.k === 'flank') && e.tgt === who && who) hp = e.ah ?? hp;
    else if (e.k === 'down' && e.i === who) hp = 0;
  }
  return Math.max(0, Math.min(1, hp / max));
}

/** Tells the fight `closestFight` has cut out; null when nobody was hurt in it. */
export function taleOf(b: StageBoutView): Tale | null {
  const at = closestMoment(b);
  if (!at) return null;
  const { ev } = b, { who } = at;
  const name = (i: number) => (i ? b.party?.[i - 1]?.name ?? '' : ME);
  // of several blows in the same instant the last one is the worst; where a crystal was used unhurt there is none
  const isBlow = (e: StageEventView) => (e.k === 'mon' || e.k === 'flank') && (e.tgt ?? 0) === who && e.dmg > 0;
  const meet = ev.findIndex(isFight), blow = ev.findLastIndex((e) => e.t <= at.t && isBlow(e)), worst = blow >= 0 ? blow : ev.findIndex((e) => e.t === at.t);
  const beat = <B>(i: number, what: B) => ({ t: ev[i]!.t, hp: hpAt(b, who, ev.slice(0, i + 1)), ...what });
  const beats: Beat[] = [];

  const enc = ev[meet];
  if (enc?.k === 'enc') {
    const foes: { name: string; n: number }[] = [];
    for (let i = 0; i < (enc.pack ?? 1); i++) {
      const foe = i ? enc.others?.[i - 1]?.name ?? enc.name : enc.name, seen = foes.find((f) => f.name === foe);
      if (seen) seen.n++; else foes.push({ name: foe, n: 1 });
    }
    beats.push(beat(meet, { k: 'met' as const, foes, amb: enc.amb, camp: enc.amb && ev.slice(0, meet).some((e) => e.k === 'camp' || e.k === 'rest'), ...((enc.great || enc.chief) && { big: enc.great ? 'great' as const : 'chief' as const }) }));
  }

  // every blow on them up to the worst one, and who dealt the heaviest
  const blows: { foe: string; ability: string | null; dmg: number }[] = [];
  let front = '', others: { name: string }[] = [];
  for (const e of ev.slice(0, worst + 1)) {
    if (e.k === 'enc') { front = e.name; others = e.others ?? []; }
    if ((e.k !== 'mon' && e.k !== 'flank') || !isBlow(e)) continue;
    blows.push({ foe: e.k === 'flank' ? others[e.side - 1]?.name ?? front : front, ability: e.k === 'mon' ? e.ability : null, dmg: e.dmg });
  }
  const final = blows.at(-1);
  if (final) beats.push(beat(worst, { k: 'hurt' as const, n: blows.length, ...blows.reduce((x, y) => (y.dmg > x.dmg ? y : x)) }));

  // who came to their side: the first to step in and the first potion after it, or else the last of either before
  const help = (e: StageEventView, i: number): { k: 'cover' | 'step' | 'aid'; by: string } | { k: 'drank' } | null => {
    if (e.k === 'switch' && e.from === who) return { k: e.cover ? 'cover' : 'step', by: name(e.to) };
    if (e.k === 'aid' && (e.tgt ?? 0) === who) return { k: 'aid', by: name(e.i) };
    if (e.k === 'potion' && !who) return { k: 'drank' };
    // of a companion's potion only its working is written down: it drank where that begins, unless one was thrown to it
    if (who && e.k === 'regen' && e.potion && e.i === who) {
      const was = ev.slice(0, i).findLast((x) => (x.k === 'regen' && x.i === who) || (x.k === 'aid' && x.tgt === who));
      return was && (was.k === 'aid' || (was.k === 'regen' && was.potion)) ? null : { k: 'drank' };
    }
    return null;
  };
  const helped = ev.flatMap((e, i) => { const h = help(e, i); return h ? [{ i, h }] : []; });
  const after = helped.filter((x) => x.i > worst), stepped = after.find((x) => x.h.k === 'cover' || x.h.k === 'step'), healed = after.find((x) => x.h.k === 'aid' || x.h.k === 'drank');
  const came = after.length ? [stepped, healed].filter((x) => x !== undefined) : helped.filter((x) => x.i < worst && x.h.k !== 'step').slice(-1);
  const cut = came.length ? -1 : ev.findIndex((e, i) => i > worst && e.k === 'break');
  if (cut >= 0) came.push({ i: cut, h: { k: 'broke', by: name((ev[cut] as { by?: number }).by ?? 0) } as never });
  const aid = came.map((x) => beat(x.i, x.h) as Beat);

  // how it was over
  let last: Beat | null = null;
  for (let i = ev.length - 1; i >= 0 && !last; i--) {
    const e = ev[i]!;
    if (e.k === 'dead') last = beat(i, { k: 'dead' as const, foe: final?.foe ?? front, ability: final?.ability ?? null });
    else if (e.k === 'crystal' && e.done) last = beat(i, { k: 'crystal' as const });
    else if (e.k === 'flee' && e.ok) last = beat(i, { k: 'fled' as const });
    else if (e.k === 'reset' || e.k === 'gone') last = beat(i, { k: 'parted' as const });
    else if (e.k === 'kill') {
      const struck = ev.slice(0, i).findLast((x) => (x.k === 'hit' || x.k === 'ally' || x.k === 'dot') && x.dmg > 0), foe = ev.slice(0, i).findLast((x) => x.k === 'enc');
      last = beat(i, { k: 'won' as const, by: name(struck && 'i' in struck ? struck.i ?? 0 : 0), skill: struck && 'skill' in struck ? struck.skill ?? null : null, foe: foe?.k === 'enc' ? foe.name : '', last: ev.some((x) => x.k === 'enc' && x.continuing) });
    }
  }
  const down = who ? ev.findIndex((e) => e.k === 'down' && e.i === who) : -1;
  if (down >= 0) aid.push(beat(down, { k: 'fell' as const }));
  beats.push(...aid, ...(last ? [last] : []));
  beats.sort((x, y) => x.t - y.t);
  const over = last && last.k !== 'won' && last.k !== 'parted' ? last : null, then = aid.filter((x) => x.t >= at.t);
  const turn = over ?? (['fell', 'cover', 'aid'] as const).map((k) => then.find((x) => x.k === k)).find((x) => x) ?? then[0] ?? last;
  // a won fight takes strength of its own, and the bar may end lower than the worst blow had left it
  return { who: name(who), low: Math.min(at.low, ...beats.map((x) => x.hp)), t: at.t, beats, turn };
}
