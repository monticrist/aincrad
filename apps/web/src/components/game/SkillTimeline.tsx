import { useState, type DragEvent } from 'react';
import { ArrowLeft, ArrowRight, Plus, Repeat, X } from 'lucide-react';
import { CHAIN_BASIC, CHAIN_MAX, CHAIN_WAIT, ko, type SwitchMode, type SwordMasteryView } from '@aincrad/shared';
import { BALANCE, type SwordSkillDef } from '@aincrad/game-data/public';
import { openingWindow, stepMs } from '@aincrad/game-engine/public';
import { effectOf } from '../../lib/kit.ts';
import { Button } from '../ui/Button.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const T = ko.doctrine.timeline;
const H = BALANCE.hunting;
const secs = (ms: number) => (ms / 1000).toFixed(1);
/** timeline scale: at least this many px per second (the strip scrolls when it is wider than the plate) */
const PX_PER_S = 84;

type Kind = 'skill' | 'basic' | 'wait';
interface Block { i: number; id: string; kind: Kind; name: string; skill: SwordMasteryView | null; ms: number; at: number; power: number; read: number }

/** A monster whose attack rhythm this account has measured (interval known at inferred or better). */
export interface EnemyRhythm { id: string; nameKo: string; intervalMs: number; windupMs: number | null }

/**
 * Read stage of each technique block in steady state, by the engine's rule (A31): the same technique again (basic
 * attacks and holds in between do not matter) is read one stage deeper, fading a stage per `fadeMs`; a different
 * technique resets it. Two passes over the loop give the repeating value.
 */
function readStages(blocks: Omit<Block, 'read'>[], cycleMs: number): number[] {
  const out = blocks.map(() => 0);
  let key: string | null = null;
  let stack = 0;
  let last = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (const b of blocks) {
      if (b.kind !== 'skill') continue;
      const t = pass * cycleMs + b.at;
      const faded = Math.floor((t - last) / H.learn.fadeMs);
      last = t;
      if (b.id === key) stack = Math.min(H.learn.maxStacks, Math.max(0, stack - faded) + 1);
      else { key = b.id; stack = 0; }
      if (pass === 1) out[b.i] = stack;
    }
  }
  return out;
}

/**
 * The player's own rotation as a timetable (A30): Sword Skills, basic attacks and holds laid out on a time axis, each
 * block exactly as wide as the time it commits (startup + post-motion for a technique, one swing for a basic attack).
 * In battle the character runs it as written, whatever the monster does, so the enemy's measured attack rhythm is
 * drawn underneath on the same scale. Blocks are added from the palette, dragged (or moved with the arrow buttons)
 * and removed. The server runs it.
 */
export function SkillTimeline({ chain, moves, all, basicMs, switchMode, enemies, onChange, disabled, label, openMs = 0 }: {
  chain: string[];
  moves: SwordMasteryView[];
  all: readonly SwordSkillDef[];
  /** the equipped weapon's base swing interval */
  basicMs: number;
  switchMode: SwitchMode;
  /** measured enemy rhythms to draw underneath; null hides the enemy row (a companion's editor) */
  enemies: EnemyRhythm[] | null;
  onChange: (chain: string[]) => void;
  disabled?: boolean;
  /** whose timeline (prefixes the track's accessible name) */
  label?: string;
  openMs?: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [enemyId, setEnemyId] = useState<string | null>(null);
  const enemy = enemies?.find((e) => e.id === enemyId) ?? enemies?.[0] ?? null;
  const full = chain.length >= CHAIN_MAX;

  let at = 0;
  const raw = chain.map((id, i) => {
    const m = moves.find((x) => x.id === id) ?? null;
    const kind: Kind = m ? 'skill' : id === CHAIN_WAIT ? 'wait' : 'basic';
    // the engine's step length: a technique also takes a short recovery before the next step
    const ms = stepMs(kind, m?.startupMs ?? 0, m?.postMotionDelayMs ?? 0, basicMs);
    const b = {
      i, id: m ? id : kind === 'wait' ? CHAIN_WAIT : CHAIN_BASIC, kind, skill: m, ms, at,
      name: m ? m.nameKo : kind === 'wait' ? T.wait : T.basic,
      power: m ? all.find((s) => s.id === id)?.power ?? 1 : kind === 'wait' ? 0 : 1,
    };
    at += ms;
    return b;
  });
  const cycleMs = Math.max(1, at);
  const stages = readStages(raw, cycleMs);
  const blocks: Block[] = raw.map((b) => ({ ...b, read: stages[b.i]! }));
  const power = blocks.reduce((n, b) => n + b.power, 0);
  const techniques = blocks.filter((b) => b.skill).length;
  const width = `max(100%, ${Math.round((cycleMs / 1000) * PX_PER_S)}px)`;
  const pct = (ms: number) => `${(ms / cycleMs) * 100}%`;
  // enemy attacks landing within one loop of the timetable (phase differs fight to fight)
  const first = blocks.find(b => b.kind !== 'wait');
  const window = enemy && enemy.windupMs !== null
    ? openingWindow(enemy.intervalMs, enemy.windupMs, openMs, first?.skill?.startupMs ?? 0) : null;
  const firstLand = window?.end ?? enemy?.intervalMs ?? Infinity;
  const lands = enemy ? Array.from({ length: Math.max(0, 1 + Math.floor((cycleMs - firstLand) / enemy.intervalMs)) },
    (_, k) => firstLand + k * enemy.intervalMs) : [];
  const skillAt = window && first ? window.land + first.i * H.wait.ms : 0;
  const aligned = window && skillAt > window.start && skillAt < window.end;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= chain.length || from === to) return;
    const next = [...chain];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    onChange(next);
    setSel(to);
  };
  const remove = (i: number) => {
    onChange(chain.filter((_, j) => j !== i));
    setSel(null);
  };
  const add = (id: string) => {
    if (full) return;
    onChange([...chain, id]);
    setSel(chain.length);
  };
  const drop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (drag !== null) move(drag, to);
    setDrag(null);
  };

  return (
    <div className="stl">
      <div className="stl-palette" role="group" aria-label={T.palette}>
        {[{ id: CHAIN_BASIC, nameKo: T.basic }, { id: CHAIN_WAIT, nameKo: T.wait }, ...moves].map((m) => (
          <Button
            key={m.id} size="sm" kind={m.id === CHAIN_BASIC || m.id === CHAIN_WAIT ? 'quiet' : 'secondary'}
            icon={<Plus aria-hidden="true" strokeWidth={1.75} />}
            disabled={disabled} disabledReason={full ? T.full(CHAIN_MAX) : null} onClick={() => add(m.id)} aria-label={T.add(m.nameKo)}
          >
            {m.nameKo}
          </Button>
        ))}
      </div>

      <div className="stl-track-wrap">
        <div className="stl-scroll">
          <div className="stl-rows" style={{ width }}>
            <ol className="stl-track" aria-label={label ? T.trackOf(label, secs(cycleMs)) : T.track(secs(cycleMs))}>
              {blocks.map((b) => {
                const startPct = b.skill ? (b.skill.startupMs / b.ms) * 100 : b.kind === 'basic' ? 12 : 100;
                const postPct = b.skill ? (b.skill.postMotionDelayMs / b.ms) * 100 : 0;
                const fx = b.skill ? effectOf(b.id) : null;
                return (
                  <li
                    key={`${b.i}-${b.id}`} className="stl-block" style={{ flexGrow: b.ms }}
                    data-kind={b.kind} data-sel={sel === b.i ? '' : undefined} data-read={b.read >= 2 ? '' : undefined}
                    data-drag={drag === b.i ? '' : undefined}
                    draggable={!disabled} onDragStart={() => setDrag(b.i)} onDragEnd={() => setDrag(null)}
                    onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, b.i)}
                  >
                    <button
                      type="button" className="stl-block-btn" disabled={disabled} aria-pressed={sel === b.i}
                      aria-label={T.blockAria(b.i + 1, b.name, secs(b.ms), b.read)} onClick={() => setSel(sel === b.i ? null : b.i)}
                    >
                      <span className="stl-name">{b.name}</span>
                      {fx && <span className="stl-fx">{ko.kit.fx[fx.kind]}</span>}
                      <span className="stl-bar" aria-hidden="true">
                        <span data-k={b.kind === 'skill' ? 'startup' : b.kind === 'wait' ? 'wait' : 'swing'} style={{ width: `${startPct}%` }} />
                        {b.skill && <span data-k="post" style={{ width: `${postPct}%` }} />}
                        {b.kind !== 'wait' && <span data-k="cool" style={{ width: `${100 - startPct - postPct}%` }} />}
                      </span>
                      <span className="stl-meta num" aria-hidden="true">
                        {secs(b.ms)}s
                        {b.skill && <span className="stl-hate">{T.hate(H.hate.swordSkill)}</span>}
                        {b.kind === 'wait' && <span>{T.waitEffect}</span>}
                      </span>
                      {b.skill && switchMode !== 'off' && <span className="stl-switch" aria-hidden="true">{T.switchMark}</span>}
                      {b.read > 0 && <span className="stl-read" data-n={b.read}>{T.read(b.read)}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
            {enemy && (
              <div className="stl-enemy" aria-hidden="true">
                {lands.map((l) => (
                  <span key={l} className="stl-enemy-hit" style={{ left: pct(Math.max(0, l - (enemy.windupMs ?? 0))), width: pct(enemy.windupMs ?? 0) }} />
                ))}
                {lands.map((l) => <span key={`l${l}`} className="stl-enemy-land" style={{ left: pct(l) }} />)}
              </div>
            )}
            <div className="stl-axis num" aria-hidden="true">
              <span>0s</span><span>{secs(cycleMs / 2)}s</span><span>{secs(cycleMs)}s</span>
            </div>
          </div>
        </div>
        <Repeat className="stl-loop" aria-hidden="true" strokeWidth={1.75} />
      </div>

      {enemies === null ? null : enemies.length > 0 ? (
        <div className="stl-enemy-pick">
          <label>
            <span className="tac-label">{T.enemy}</span>
            <select className="select" value={enemy?.id ?? ''} onChange={(e) => setEnemyId(e.target.value)}>
              {enemies.map((e) => <option key={e.id} value={e.id}>{e.nameKo}</option>)}
            </select>
          </label>
          {enemy && <span className="faint num">{T.enemyLine(secs(enemy.intervalMs), enemy.windupMs === null ? null : secs(enemy.windupMs), lands.length)}</span>}
        </div>
      ) : <p className="faint">{T.enemyUnknown}</p>}

      {enemies && <p className="tac-now">준비 중 소드스킬 적중 · 일반 공격 공략 ×{H.punish.technique} · 소드스킬 공략 ×{H.punish.interrupt} · 명중률 최대 +{H.punish.accuracy * 100}%p</p>}
      {window && first?.skill && (
        <div className="stl-enemy-pick">
          <span className="num">기습이 없을 때 첫 일반 공격 준비 {secs(window.start)}~{secs(window.end)}초 · {first.name} {secs(skillAt)}초 적중 예상</span>
          {aligned ? <strong>준비 중 적중 예상</strong> : window.waits !== null && chain.length - first.i + window.waits <= CHAIN_MAX &&
            <Button size="sm" kind="quiet" disabled={disabled} onClick={() => {
              if (window.waits === null) return;
              setSel(null);
              onChange([...Array<string>(window.waits).fill(CHAIN_WAIT), ...chain.slice(first.i)]);
            }}>첫 대기 {window.waits}칸으로 맞추기</Button>}
        </div>
      )}

      {sel !== null && blocks[sel] && (
        <div className="stl-edit" role="group" aria-label={T.editing(sel + 1, blocks[sel]!.name)}>
          <span className="stl-edit-label">{T.editing(sel + 1, blocks[sel]!.name)}</span>
          <Button size="sm" kind="quiet" icon={<ArrowLeft aria-hidden="true" strokeWidth={1.75} />} disabled={disabled}
            disabledReason={sel === 0 ? T.first : null} onClick={() => move(sel, sel - 1)}>{T.earlier}</Button>
          <Button size="sm" kind="quiet" icon={<ArrowRight aria-hidden="true" strokeWidth={1.75} />} disabled={disabled}
            disabledReason={sel === chain.length - 1 ? T.last : null} onClick={() => move(sel, sel + 1)}>{T.later}</Button>
          <Button size="sm" kind="quiet" icon={<X aria-hidden="true" strokeWidth={1.75} />} disabled={disabled}
            disabledReason={chain.length <= 1 ? T.keepOne : null} onClick={() => remove(sel)}>{T.remove}</Button>
        </div>
      )}

      <p className="stl-sum num">{T.summary(secs(cycleMs), techniques, (power / (cycleMs / 1000)).toFixed(2), techniques * H.hate.swordSkill)}</p>
      {blocks.some((b) => b.read >= 2) && <StatusLine tone="caution">{ko.doctrine.repeatWarn}</StatusLine>}
      {chain.length > 1 && techniques === chain.length && <StatusLine tone="caution">{ko.doctrine.allSkillsWarn}</StatusLine>}
    </div>
  );
}
