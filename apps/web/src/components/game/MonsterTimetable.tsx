import { ArrowLeft, ArrowRight, Check, GripVertical, Magnet, Plus, X } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { ko, TABLE_SLOTS, TABLE_TRIGGERS, TABLE_DELAY_MAX, type SpeciesTables, type SpeciesTimetable, type TableSlot } from '@aincrad/shared';
import { counterWindow, fitCounter, openingAt, layoutTable, placeStep, setGap } from '../../lib/speciesTimetable.ts';
import { CHAIN_BASIC, CHAIN_MAX, CHAIN_WAIT, type Attributes, type KnownMonsterView, type LearnedRange,
  type MemberTimelineView, type SwordMasteryView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { responseLatency, timetablePrecision } from '@aincrad/game-engine/public';
import { Button } from '../ui/Button.tsx';

const tickMs = BALANCE.hunting.tickMs;
const tick = (ms: number) => Math.ceil(ms / tickMs) * tickMs;
const mid = (range: LearnedRange) => (range.low + range.high) / 2;
const seconds = (ms: number) => Number((ms / 1000).toFixed(3));
const band = ({ low, high }: LearnedRange, format = (value: number) => value) =>
  low === high ? String(format(low)) : format(low) + '–' + format(high);
const confidence = { observed: '관측', inferred: '추정', verified: '확인' };
const triggers: Record<string, string> = {
  default: '기본 사용', ambush: '기습당했을 때', single: '적 1마리', group: '적 2마리 이상',
  surrounded: '적 3마리 이상', lowHp: '내 HP 50% 이하', solo: '혼자 사냥', party: '파티 사냥', off: '보관만',
};
type Preview = { index: number; plan: SpeciesTimetable };

export function MonsterTimetable({ mon, scout, tables, timelineFor, moves, attributes, practice, preferred, onChange: update }: {
  practice?: import('@aincrad/shared').AbilityPractice;
  mon: KnownMonsterView;
  scout: boolean;
  tables: SpeciesTables;
  timelineFor: (chain: string[]) => MemberTimelineView;
  moves: SwordMasteryView[];
  attributes: Attributes;
  preferred?: string;
  onChange: (tables: SpeciesTables) => void;
}) {
  const [slot, setSlot] = useState<TableSlot>(() => TABLE_SLOTS.find(id => tables[id]) ?? '1');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [magnet, setMagnet] = useState(true);
  const [target, setTarget] = useState('');
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ pointer: number; start: number; anchor: number; source: number; id: string;
    duration: number; moved: boolean; result?: Preview } | null>(null);
  const plan = tables[slot];
  const cues = mon.conditions ?? [];
  const cue = cues.find(c => c.key === plan?.when);
  const label = (key = 'default') => triggers[key] ?? cues.find(c => c.key === key)?.label ?? '관측 필요';
  const option = (when: string) => {
    const owner = when !== 'off' && TABLE_SLOTS.find(id => id !== slot && tables[id] && (tables[id]?.when ?? 'default') === when);
    return <option key={when} value={when}>{label(when)}{owner ? ' (' + owner + '번은 보관)' : ''}</option>;
  };
  const available = cue && tick(responseLatency(attributes.reaction, attributes.judgment, cue.confidence, practice).totalMs);
  const view = (chain: string[]) => {
    const base = timelineFor(chain);
    return available ? { ...base, openMs: available } : base;
  };
  const timeline = !scout && plan ? view(plan.chain) : null;
  const observed = mon.moves.find(m => m.moveId === cue?.move);
  const window = cue?.phase === 'recover' ? observed?.recovery : observed?.windup;
  const onChange = (value?: SpeciesTimetable) => {
    const next = { ...tables };
    if (!value) delete next[slot];
    else {
      const when = value.when ?? 'default';
      // Moving a condition to another slot leaves the old plan intact in storage.
      for (const key of TABLE_SLOTS) {
        const other = tables[key];
        if (other && when !== 'off' && (other.when ?? 'default') === when) next[key] = { ...other, when: 'off' };
      }
      next[slot] = value;
    }
    update(next);
  };
  const interval = mon.interval;
  const start = (ms: number) => plan?.when === 'ambush' ? tickMs : openingAt(ms);
  const ambush = plan?.when === 'ambush';
  const opening = ambush ? tickMs : interval ? start(mid(interval)) : 0;
  const enemy = mon.moves.flatMap(move => {
    if (!move.windup || !move.recovery) return [];
    const wind = move.windup, recovery = move.recovery;
    const hit = opening + tick(mid(wind));
    const ready = hit + mid(recovery);
    const end = hit + Math.max(tick(mid(recovery)), interval ? mid(interval) - tick(mid(wind)) : 0);
    const early = start(interval?.low ?? 0) + tick(wind.low);
    const late = start(interval?.high ?? 0) + tick(wind.high);
    return [{ move, wind, recovery, hit, ready, end, early, late }];
  });
  const chain = plan?.chain ?? [];
  const layout = plan && timeline ? layoutTable(plan, timeline) : null;
  const steps = (layout?.steps ?? []).map(step => {
    const mastery = moves.find(m => m.id === step.id)?.rating;
    return { ...step, precision: Math.round(100 * timetablePrecision(attributes, mastery)) };
  });
  const visible = preview ? layoutTable(preview.plan, view(preview.plan.chain)) : layout;
  const span = Math.ceil(Math.max(5000, ...enemy.map(m => Math.max(m.end, m.late)), (layout?.end ?? 0) + 2500) / 1000) * 1000;
  const pointer = (source: number, id: string, duration: number) => ({
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0 || !track.current || !plan || !timeline) return;
      delete e.currentTarget.dataset.dragged;
      const rect = track.current.getBoundingClientRect();
      const anchor = source < 0 ? 0 : e.clientX - rect.left - steps[source]!.from / span * rect.width;
      dragging.current = { pointer: e.pointerId, source, id, duration, start: e.clientX, anchor, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      if (source >= 0) setPreview({ plan, index: source });
    },
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      const d = dragging.current;
      if (!d || d.pointer !== e.pointerId || !track.current || !timeline || !plan) return;
      const rect = track.current.getBoundingClientRect();
      if (!d.moved && Math.abs(e.clientX - d.start) < 3 && (source >= 0 || e.clientY > rect.bottom + 24)) return;
      d.moved = true;
      if (source < 0 && (e.clientY < rect.top - 24 || e.clientY > rect.bottom + 24)) {
        d.result = undefined;
        setPreview(null);
        return;
      }
      const target = (e.clientX - rect.left - d.anchor) / rect.width * span;
      const action = d.source < 0 ? view([d.id]).steps[0] : steps[d.source];
      const guide = magnet && !e.shiftKey && aimMarker && aim && action && action.kind !== 'wait'
        ? { window: aim, startupMs: action.startupMs, toleranceMs: tickMs / 2 + (e.pointerType === 'touch' ? 16 : 10) * span / rect.width }
        : undefined;
      d.result = placeStep(plan, timeline, d.source, d.id, d.duration, Math.min(span - tickMs, target), guide);
      setPreview(d.result);
    },
    onPointerUp(e: PointerEvent<HTMLButtonElement>) {
      const d = dragging.current;
      if (d?.pointer !== e.pointerId) return;
      if (d.result) onChange(d.result.plan);
      if (d.moved) e.currentTarget.dataset.dragged = 'true';
      dragging.current = null;
      setPreview(null);
    },
    onLostPointerCapture() { dragging.current = null; setPreview(null); },
  });
  const first = layout?.steps.find(step => step.kind !== 'wait');
  const focus = cue ? observed : (enemy.find(e => e.move.key === target) ?? enemy[0])?.move;
  const tell = cue ? window : focus?.windup;
  const aim = tell && counterWindow(interval, tell, cue ? 'cue' : ambush ? 'ambush' : 'contact');
  const recover = cue?.phase === 'recover';
  const h = BALANCE.hunting;
  const power = recover ? (focus?.swordSkill ? h.counterHitMult : 1)
    : focus?.swordSkill ? h.punish.interrupt : h.punish.technique;
  const defaultWhen = Object.values(tables).some(p => p && (p.when ?? 'default') === 'default') ? 'off' : 'default';
  const inWindow = aim && first && first.hit >= aim.first && first.hit <= aim.last;
  const realign = aim && plan && first && aim.first <= aim.last && fitCounter(
    { ...aim, first: first.hit > aim.last ? aim.last : aim.first }, first.hit - plan.offsetMs);
  const choices = moves.map(m => {
    const base = layoutTable({ chain: [m.id], offsetMs: 0 }, view([m.id])).steps[0]!;
    const fit = aim && fitCounter(aim, base.hit);
    const precision = timetablePrecision(attributes, m.rating);
    return { m, base, fit, precision };
  }).sort((a, b) => (b.fit?.slack ?? -1) - (a.fit?.slack ?? -1) || b.precision - a.precision || a.base.postMs - b.base.postMs);
  const place = (from: number, to = from) => ({ left: from / span * 100 + '%', width: (to - from) / span * 100 + '%' });
  const aimMarker = aim && aim.first <= aim.last && focus?.patternKo && <i className="mtt-window"
    style={place(aim.first - tickMs / 2, aim.last + tickMs / 2)} />;
  const moving = preview ? visible?.steps[preview.index] : first;
  const attacking = moving && moving.kind !== 'wait';
  const delta = aimMarker && aim && attacking
    ? moving.hit - Math.max(aim.first, Math.min(aim.last, moving.hit)) : undefined;
  const matched = delta === 0;
  const nearest = moving && delta !== undefined ? moving.hit - delta : aim?.first;
  const swap = (index: number, to: number) => {
    const edited = [...chain];
    edited.splice(to, 0, ...edited.splice(index, 1));
    if (plan) onChange({ ...plan, chain: edited });
  };
  const palette = [{ id: CHAIN_BASIC, nameKo: '평타' }, { id: CHAIN_WAIT, nameKo: '대기 0.5초' }, ...moves];
  return <section className="mtt" aria-label={mon.nameKo + ' 타임테이블'}>
    <header><h4>타임테이블</h4><span>{interval ? '공격 주기 ' + band(interval, seconds) + '초 · ' + confidence[interval.confidence] : '공격 주기 미측정'}</span></header>
    {!!mon.ratings?.length && <dl>{mon.ratings.map(({ name, band: range }) =>
      <div key={name}><dt>{name}</dt><dd>{band(range)}</dd></div>)}</dl>}
    {mon.roleHint && <p>{mon.roleHint}</p>}
    {mon.practiceHint && <p className="faint">{ko.hunting.trains(mon.practiceHint)}</p>}
    {!scout && <>
      <div className="mtt-slots" role="group" aria-label="시간표 선택">
        {TABLE_SLOTS.map(id => <button type="button" key={id} aria-pressed={slot === id}
          onClick={() => setSlot(id)}><b>{id}번</b><span>{tables[id] ? label(tables[id].when) : '비어 있음'}</span></button>)}
      </div>
      {plan ? <>
        <label className="mtt-condition">{slot}번 사용 조건
          <select className="select" value={plan.when ?? 'default'}
            onChange={e => onChange({ ...plan, when: e.target.value as SpeciesTimetable['when'] })}>
            <optgroup label="교전 시작">{TABLE_TRIGGERS.map(option)}</optgroup>
            {!!cues.length && <optgroup label={mon.nameKo + ' · 교전 중'}>{cues.map(c => option(c.key))}</optgroup>}
          </select>
        </label>
        {cue ? <div className="mtt-inactive">
          <strong>{cue.label} · {confidence[cue.confidence]}</strong>
          <p>판별 · {cue.skills.map(key => ko.attributes[key] + ' ' + attributes[key]).join(' / ')}</p>
          <p>감지 · 관찰력 {attributes.observation} / 동체시력 {attributes.accuracy}　대응 · 판단력 {attributes.judgment} / 반사신경 {attributes.reaction}</p>
          <p>동작을 알아채고 제때 행동할 수 있으면 한 번 실행한 뒤 원래 순서로 돌아갑니다. 대상 조건이 준비 조건보다 우선합니다.</p>
          {available && window && <p>기억·판단·반응에 약 {seconds(available)}초 · 기회 {band(window, seconds)}초
            {available + plan.offsetMs >= window.high && ' · 첫 지연을 포함하면 대응 시간이 부족합니다.'}</p>}
        </div> : <p>교전 시작 시 기습 → HP → 적 수 → 단독·파티 → 기본 순으로 선택합니다. 관측한 동작은 교전 중 조건으로 추가됩니다. 더 조사하면 대상과 빈틈도 구별합니다.</p>}
        {plan.when === 'off' && <p className="mtt-inactive">보관 중인 시간표입니다. 전투에 쓰려면 사용 조건을 선택하세요.</p>}
      </> : <div className="stl-palette">
        <Button size="sm" onClick={() => onChange({ offsetMs: 0,
          when: defaultWhen,
          chain: [moves.find(m => m.id === preferred)?.id ?? CHAIN_BASIC] })}>
          <Plus size={15} /> 내 타임테이블 만들기
        </Button>
        {TABLE_SLOTS.map(id => tables[id] && <Button size="sm" key={id} onClick={() => onChange({ ...tables[id]!, when: 'off' })}>{id}번 복사</Button>)}
      </div>}
    </>}
    {!enemy.length && <p>정보수집으로 공격을 관측하면 준비와 회복 시간이 표시됩니다.</p>}
    {(!!enemy.length || timeline) && <>
      <div className="mtt-key">
        <span data-part="prep">준비</span><span data-part="hit">발동</span>
        <span data-part="recover">후딜</span><span data-part="rest">휴식</span>
        {enemy.some(m => m.early !== m.late) && <span data-part="uncertain">발동 범위</span>}
        {aimMarker && <span data-part="window">{recover ? '후딜 공략' : '적중 목표'}</span>}
      </div>
      <div className="mtt-axis" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <span key={i}>{seconds(span * i / 4)}초</span>)}</div>
      {cue && window && <div>
        <div className="mtt-track" aria-hidden="true">
          <i data-part={cue.phase === 'recover' ? 'recover' : 'prep'} style={place(0, window.low)} />
          <i data-part="uncertain" style={place(window.low, window.high)} />
          {aimMarker}
        </div>
        <p>{cue.label} 기준 · 동작을 감지한 순간부터 표시합니다.</p>
      </div>}
      {!cue && enemy.map(({ move, wind, recovery, hit, ready, end, early, late }) =>
        <div key={move.key} className="mtt-foe" data-focus={focus === move}>
          <div className="mtt-track" aria-hidden="true">
            <i data-part="prep" style={place(opening, hit)} />
            <i data-part="recover" style={place(hit, ready)} />
            <i data-part="rest" style={place(ready, end)} />
            {early !== late ? <i data-part="uncertain" style={place(early, late)} /> : <i data-part="hit" style={place(hit)} />}
            {focus === move && aimMarker}
          </div>
          <div className="mtt-caption"><button type="button" aria-pressed={focus === move} onClick={() => setTarget(move.key)}>
            {move.swordSkill && '소드스킬 · '}{move.nameKo}</button>
            <span>{confidence[wind.confidence]} · 준비 {band(wind, seconds)}초 · 발동 {band({low: early, high: late, confidence: wind.confidence}, seconds)}초 · 후딜 {band(recovery, seconds)}초</span>
          </div>
        </div>)}
      {timeline && plan && visible && <div>
        {aimMarker && aim && <div className="mtt-align-head">
          <strong>{focus?.nameKo} · {aim.estimated ? '추정 목표' : '적중 목표'} {seconds(aim.first)}{aim.first !== aim.last && '–' + seconds(aim.last)}초</strong>
          <button type="button" aria-pressed={magnet} aria-label="목표에 자동 맞춤" onClick={() => setMagnet(!magnet)}>
            <Magnet size={15} aria-hidden="true" />끌 때 맞춤 {magnet ? '켬' : '끔'}
          </button>
        </div>}
        <div className="mtt-result" data-fit={!!matched} role="status" aria-atomic="true">
          <span>{moving?.nameKo} · {moving && seconds(moving.from)}초 시작</span>
          {moving && !attacking ? <b>{seconds(moving.end)}초까지 대기</b> :
            <b>{moving && seconds(moving.hit)}초 적중
              {matched ? <><Check size={16} aria-hidden="true" />목표 구간 안</> :
                delta !== undefined && <>{delta < 0 ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />}
                  {seconds(Math.abs(delta))}초 {delta < 0 ? '빠름' : '늦음'}</>}
            </b>}
        </div>
        <div className="mtt-align" data-drag={!!preview} data-fit={!!matched}>
          {aimMarker && aim && <div className="mtt-ruler" aria-hidden="true">
            <span className="mtt-zone" style={place(aim.first - tickMs / 2, aim.last + tickMs / 2)} />
            <span className="mtt-target" style={place(nearest ?? aim.first)} />
          </div>}
          {attacking && moving && <span className="mtt-impact" aria-hidden="true" style={place(Math.min(moving.hit, span))} />}
          <div className="mtt-track mtt-own" ref={track} role="group" aria-label="내 시간표 드래그 배치">
            {visible.steps.map((s, i) => <div key={i}>
              {s.kind === 'skill' && <>
                <i data-part="prep" style={place(s.from, s.hit)} />
                <i data-part="recover" style={place(s.hit, Math.min(s.end, s.hit + s.postMs))} />
              </>}
              <i data-part="rest" style={place(Math.min(s.end, s.hit + s.postMs), s.end)} />
              {s.kind !== 'wait' && <i data-part="hit" style={place(s.hit)} />}
            </div>)}
            {aimMarker}
            {visible.steps.map((shown, i) => {
              const s = steps[i] ?? shown;
              return <button key={i} type="button" className="mtt-drag" data-active={preview?.index === i || undefined}
                aria-label={i + 1 + '번 ' + s.nameKo + ' 시작 ' + seconds(s.from) + '초'} title="드래그하거나 방향키로 이동"
                style={place(shown.from, shown.end)} {...pointer(i, chain[i] ?? shown.id, s.ms)}
                onKeyDown={e => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  e.preventDefault();
                  onChange(setGap(plan, i, s.gap + (e.key === 'ArrowLeft' ? -tickMs : tickMs)));
                }}>{i + 1}<span> {shown.nameKo}</span></button>;
            })}
          </div>
        </div>
        <div className="mtt-caption"><b>{slot}번 · 내 행동</b>
          <span>{seconds(visible.end)}초{cue ? ' 후 원래 전술로 복귀' : '부터 순서 반복'}</span></div>
        {realign && !inWindow && aimMarker && <Button kind="quiet" size="sm"
          onClick={() => onChange(setGap(plan, 0, realign.offsetMs))}>순서 유지하고 첫 타격 맞추기</Button>}
        <div className="mtt-grips">
          {steps.map((s, i) => <button key={i} type="button" aria-label={i+1 + '번 ' + s.nameKo + ' 위치 조절'}
            {...pointer(i, chain[i]!, s.ms)} onClick={e => {
              if (!e.detail || !e.currentTarget.dataset.dragged) track.current?.querySelectorAll('button')[i]?.focus();
            }}><GripVertical size={14} />{i + 1}</button>)}
        </div>
        <div className="stl-palette mtt-palette">{palette.map(m =>
          <Button size="sm" key={m.id} disabled={chain.length >= CHAIN_MAX}
            {...pointer(-1, m.id, timelineFor([m.id]).steps[0]!.ms)}
            onClick={e => {
              if (e.detail && e.currentTarget.dataset.dragged) return;
              onChange({ ...plan, chain: [...chain, m.id], gapsMs: chain.map((_, i) => plan.gapsMs?.[i] ?? 0) });
            }}>+ {m.nameKo}</Button>)}</div>
        <p>{aimMarker && '◆ 적중점을 초록색 선에 맞추세요. '}행동을 눌러 추가하고, 막대나 번호를 끌어 옮기세요. 방향키로 0.25초씩 조절할 수 있습니다.</p>
      </div>}
      {!scout && focus && !!moves.length && <section className="mtt-guide" aria-label="소드스킬 추천">
        <header><strong>{focus.nameKo} · {recover ? '후딜' : '준비'} 공략</strong>
          {aimMarker && aim && <b>{aim.estimated && '추정 '}{seconds(aim.first)}{aim.first !== aim.last && '–' + seconds(aim.last)}초 적중{power > 1 && ' · 위력 ×' + power}</b>}
        </header>
        {!focus.patternKo ? <p>공격이 아닌 동작입니다. 준비 중 추가 피해가 없습니다.</p>
          : !aim ? <p>정보수집으로 공격 주기를 확인하면 첫 소드스킬을 맞출 수 있습니다.</p>
          : !choices[0]?.fit ? <p>{cue ? '동작을 보고 반응하면 늦습니다. 교전 시작 조건에서 미리 준비하세요.' : '준비가 짧아 첫 소드스킬을 맞추기 어렵습니다. 전열을 바꾸거나 스위치로 후딜을 보호하세요.'}</p>
          : <>
            <p>{cue ? '동작을 감지한 시점' : '교전 시작'} 기준입니다. {aim.estimated && '관측 오차가 있어 실제 발동은 다를 수 있습니다. '}
              {plan ? '첫 행동과 첫 지연만 바뀝니다.' : defaultWhen === 'off' ? '배치 후 사용 조건을 선택하세요.' : '배치하면 기본 시간표가 만들어집니다.'}</p>
            <div className="mtt-choices">
              {choices.map(({ m, fit, base, precision }, i) => {
                const applied = fit && chain[0] === m.id && plan?.offsetMs === fit.offsetMs;
                return <div key={m.id} className="mtt-choice" data-applied={!!applied}>
                  <div><b>{!i && '추천 · '}{m.nameKo}</b>
                    <small>{m.patternKo} · 준비 {seconds(base.hit - base.from)}초 · 후딜 {seconds(base.postMs)}초</small></div>
                  {fit ? <><div><strong>{seconds(base.from + fit.offsetMs)}초 시작 → {seconds(fit.hit)}초 적중</strong>
                    <small>정시 시작 {Math.round(precision * 100)}% · {fit.slack ? '지연 여유 ' + seconds(fit.slack) + '초' : '지연 여유 없음'}</small></div>
                    <Button size="sm" kind={i ? 'quiet' : undefined} disabled={!!applied}
                      aria-label={m.nameKo + ' ' + slot + '번 첫 행동에 배치'}
                      onClick={() => onChange({ ...(plan ?? { when: defaultWhen }), offsetMs: fit.offsetMs, chain: [m.id, ...chain.slice(1)] })}>
                      {applied ? '배치됨' : plan ? '첫 행동 교체' : slot + '번에 배치'}
                    </Button></> : <span>가장 빨라도 {seconds(base.hit)}초 · 늦음</span>}
                </div>;
              })}
            </div>
          </>}
        <p>스위치 · 동료가 미리 준비해 내 적중 뒤 {seconds(h.switch.staggerMs)}초 안에 이으면 연계 위력 ×{h.switch.relayPower} · 준비 공략과 합산 상한 ×{h.punish.combinedCap}</p>
      </section>}
      {!cue && !!enemy.length && <p>{interval ? (plan?.when === 'ambush' ? '기습당한 경우' : '기습이 없는 경우') + '의 첫 동작입니다. 공격 이름을 눌러 공략 대상을 바꾸세요. 실제 주기는 후딜과 경직에 따라 달라집니다.' : '적의 첫 준비 시작을 0초로 둔 상대 시간입니다. 주기를 관측하면 내 행동과 정렬됩니다.'}</p>}
    </>}
    {scout ? <p>정보수집 중에는 내 타임테이블을 실행하지 않습니다.</p> :
      plan && <>
        <header><strong>내 행동 {steps.length} / {CHAIN_MAX}</strong>
          <Button size="sm" kind="quiet" onClick={() => onChange(undefined)}>시간표 해제</Button>
        </header>
        <label>첫 행동 늦추기 <b>{seconds(plan.offsetMs)}초</b>
          <input type="range" min={0} max={TABLE_DELAY_MAX} step={tickMs} value={plan.offsetMs} aria-label="첫 행동 늦추기"
            onChange={e => onChange({ ...plan, offsetMs: e.currentTarget.valueAsNumber })} />
        </label>
        <ol>{steps.map((s, i) => {
          const rest = chain.filter((_, j) => j !== i);
          const canRemove = rest.some(id => id !== CHAIN_WAIT);
          return <li key={i}>
            <span><b>{i + 1}. {s.nameKo}</b> · {seconds(s.from)}초 시작
              <small>{s.kind === 'wait' ? seconds(s.ms) + '초 대기' : seconds(s.hit) + '초 발동 · 정시 시작 ' + s.precision + '%'}</small>
            </span>
            <Button size="sm" disabled={!i} aria-label={i+1 + '번 앞으로'} onClick={() => swap(i, i - 1)}><ArrowLeft size={14} /></Button>
            <Button size="sm" disabled={i === chain.length - 1} aria-label={i+1 + '번 뒤로'} onClick={() => swap(i, i + 1)}><ArrowRight size={14} /></Button>
            <Button size="sm" disabled={!canRemove} aria-label={i+1 + '번 삭제'} onClick={() => onChange({ ...plan, chain: rest,
              gapsMs: plan.gapsMs?.filter((_, j) => j !== Math.max(0, i - 1)) })}><X size={14} /></Button>
            {i > 0 && <label className="mtt-gap">앞 행동 후 쉬는 시간
              <input aria-label={i+1 + '번 앞 간격'} type="number" min={0} max={TABLE_DELAY_MAX / 1000} step={0.25}
                key={slot + '-' + s.gap} defaultValue={seconds(s.gap)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onBlur={e => {
                  const changed = setGap(plan, i, (e.currentTarget.valueAsNumber || 0) * 1000);
                  e.currentTarget.value = String(seconds(changed.gapsMs![i - 1]!));
                  if (changed.gapsMs![i - 1] !== s.gap) onChange(changed);
                }} />초
            </label>}
          </li>;
        })}</ol>
        <p>{cue ? '첫 지연은 상황을 판단한 시점부터 적용됩니다. 기회를 놓치면 원래 전술을 유지합니다.' : '첫 지연은 교전당 한 번, 행동 사이 간격은 매 순환에 적용됩니다.'} 정시 판정 실패 시 0.25~0.5초 늦어집니다.</p>
      </>}
  </section>;
}
