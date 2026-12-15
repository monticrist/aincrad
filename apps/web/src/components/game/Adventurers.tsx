import { useState } from 'react';
import { Eye } from 'lucide-react';
import { ATTRIBUTE_KEYS, FEATURES, POSITION_IDS, ko, type AttributeKey, type NpcHireView, type NpcPlan, type PositionId } from '@aincrad/shared';
import { SKILLS, positionFor, styleFor, stylesFor, weaponSkillFor } from '@aincrad/game-data/public';
import { npcTimeline, positionLines, styleLines } from '../../lib/kit.ts';
import { Button } from '../ui/Button.tsx';
import { Plate } from '../ui/Plate.tsx';
import { AttributeTable } from './AttributeTable.tsx';
import { PartyTimeline } from './PartyTimeline.tsx';
import { SkillTimeline } from './SkillTimeline.tsx';

const P = ko.party;
const L = P.recruit;
const seconds = (ms: number) => (ms / 1000).toFixed(2);
const stats: AttributeKey[] = ['strength', 'agility', 'endurance', 'guarding', 'evasion', 'reaction'];

export function Adventurers({ npcs, blocked, busy, hire, preview, onPreview }: {
  npcs: NpcHireView[]; blocked: string | null; busy: string | null; hire?: (id: string) => void;
  /** the candidate shown in the party timeline, and how to choose one (omitted: no party timeline on this page) */
  preview?: string | null; onPreview?: (id: string | null) => void;
}) {
  const [sort, setSort] = useState<AttributeKey | 'fee' | 'interval'>('fee');
  const criteria = sort === 'interval' || sort === 'fee' ? stats : [sort, ...stats.filter((key) => key !== sort)].slice(0, 6);
  const sorted = [...npcs].sort((a, b) => sort === 'fee' ? a.fee - b.fee : sort === 'interval'
    ? a.intervalMs - b.intervalMs : b.attributes[sort] - a.attributes[sort]);
  return (
    <Plate title={P.hireTitle} id="party-hire" flush>
      <div className="adv-tools">
        <p className="muted">{blocked || P.hireLead}</p>
        <label>{L.sort}
          <select value={sort} className="select" onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="fee">{L.lowFee}</option>
            <option value="interval">{L.fast}</option>
            {ATTRIBUTE_KEYS.filter(k => k !== 'positioning').map((k) => <option key={k} value={k}>{ko.attributes[k]}</option>)}
          </select>
        </label>
      </div>
      <ul className="adv-list">
        {sorted.map((n) => (
          <li className="adv-row" key={n.id} data-hired={n.hired ? '' : undefined}>
            <div className="adv-head">
              <div><strong>{n.nameKo}</strong> <span className="muted">Lv {n.level} · {ko.weapons[n.weapon]} · HP {n.hp}</span></div>
              <div><span className="num">{P.fee(String(n.fee))}</span>
                {n.hired ? <strong className="chip" data-on="">{P.hired}</strong> : hire &&
                  <Button size="sm" busy={busy === 'hire-' + n.id} disabled={!!blocked || !!busy || n.career?.activity==='dead'} onClick={() => hire(n.id)}>{P.hire}</Button>}
              </div>
            </div>
            <dl className="adv-stats">{criteria.map((k) => (
              <div data-focus={sort === k ? '' : undefined} key={k}><dt>{ko.attributes[k]}</dt><dd className="num">{n.attributes[k]}</dd></div>
            ))}</dl>
            <p><strong>{n.strengths.map((k) => `${ko.attributes[k]} ${n.attributes[k]}`).join(' · ')}</strong>　{L.interval(seconds(n.intervalMs))}{n.supplies ? ' · ' + L.supplies(n.supplies) : ''}</p>
            {n.career && <p className="field-hint">{n.career.activity==='dead'?'사망':n.career.paused?'고용 중 · 자율 활동 정지':n.career.activity==='training'?'훈련 중':n.career.activity==='hunting'?(n.career.areaNameKo??'필드')+' 탐험 중':'마을에서 휴식'} · 자율 활동 {n.career.steps}회 · 처치 {n.career.kills}회</p>}
            {!!n.features?.length && <p className="adv-kit">{n.features.map(id => <span key={id} className="chip" title={FEATURES[id].description}>{FEATURES[id].name}{n.acquiredFeatures?.includes(id)?' · 후천적':''}</span>)}</p>}
            <p className="adv-kit">
              <span className="chip" data-on="">{positionFor(n.plan.position, n.role, true).nameKo}</span>
              <span className="chip">{styleFor(n.weapon, n.plan.style, n.role).nameKo}</span>
              <span className="faint">{positionLines(positionFor(n.plan.position, n.role, true))[0]}</span>
            </p>
            <PartyTimeline lanes={[{ key: n.id, name: n.nameKo, timeline: npcTimeline(n) }]} spanMs={6000} bare />
            {onPreview && !n.hired && (
              <Button size="sm" kind="quiet" icon={<Eye aria-hidden="true" strokeWidth={1.75} />} aria-pressed={preview === n.id}
                onClick={() => onPreview(preview === n.id ? null : n.id)}>
                {preview === n.id ? P.previewing : P.preview}
              </Button>
            )}
            <details>
              <summary>{L.more}</summary>
              <p>{L.floor(n.floor)} · {n.noteKo}</p>
              <p>{n.equipment} · {L.prof(n.proficiency)}</p>
              {n.skills.map((skill) => <p key={skill.id}><b>{skill.nameKo}</b> · {L.time(seconds(skill.startupMs), seconds(skill.postMotionDelayMs))}</p>)}
              <AttributeTable attributes={n.attributes} />
            </details>
          </li>
        ))}
      </ul>
    </Plate>
  );
}

/**
 * Hired adventurers' plans (A32): each companion follows the same rules as the character — a position (its opening
 * and Switch turn), a weapon style, and its own timeline run as a timetable. Only the leader of a forming party edits.
 */
export function CompanionPlans({ npcs, readOnly, busy, save }: {
  npcs: NpcHireView[]; readOnly: boolean; busy: string | null;
  save: (id: string, plan: NpcPlan) => Promise<boolean>;
}) {
  const [drafts, setDrafts] = useState<Record<string, NpcPlan | undefined>>({});
  const rows = npcs.filter((n) => n.hired);
  if (rows.length === 0) return null;
  return (
    <Plate title={L.title} id="npc-plan">
      <div className="adv-plan">
        <p className="muted">{L.planLead}</p>
        {rows.map((n) => {
          const plan = drafts[n.id] ?? n.plan;
          const edit = (next?: NpcPlan) => setDrafts((prev) => ({ ...prev, [n.id]: next }));
          const dirty = JSON.stringify(plan) !== JSON.stringify(n.plan);
          const pos = positionFor(plan.position, n.role, true);
          const style = styleFor(n.weapon, plan.style, n.role);
          const tl = npcTimeline(n, plan);
          const all = SKILLS[weaponSkillFor(n.weapon)]?.swordSkills ?? [];
          const moves = n.skills.map((s) => ({ ...s, patternKo: '', rating: 0, uses: 0 }));
          return (
            <section className="adv-track" key={n.id} aria-label={n.nameKo}>
              <div className="adv-head"><strong>{n.nameKo}</strong><span>{dirty ? L.dirty : ko.weapons[n.weapon]}</span></div>
              <fieldset className="adv-kitedit" disabled={readOnly || !!busy}>
                <label>{ko.kit.position}
                  <select className="select" value={pos.id} onChange={(e) => edit({ ...plan, position: e.target.value as PositionId })}>
                    {POSITION_IDS.map((id) => <option key={id} value={id}>{positionFor(id).nameKo}</option>)}
                  </select>
                </label>
                <label>{ko.kit.style}
                  <select className="select" value={style.id} onChange={(e) => edit({ ...plan, style: e.target.value })}>
                    {stylesFor(n.weapon).map((s) => <option key={s.id} value={s.id}>{s.nameKo} · {ko.kit.fit[s.fit]}</option>)}
                  </select>
                </label>
              </fieldset>
              <div className="adv-kitlines">
                <div><strong>{ko.kit.position} · {pos.nameKo}</strong><ul className="kit-lines">{positionLines(pos).map((l) => <li key={l}>{l}</li>)}</ul></div>
                <div><strong>{ko.kit.style} · {style.nameKo}</strong><ul className="kit-lines">{styleLines(style).map((l) => <li key={l}>{l}</li>)}</ul></div>
              </div>
              <SkillTimeline
                chain={plan.steps} moves={moves} all={all} basicMs={tl.basicMs} switchMode="mutual" enemies={null} label={n.nameKo}
                disabled={readOnly || !!busy} onChange={(steps) => edit({ ...plan, steps })}
              />
              {readOnly ? <p className="faint">{L.limit}</p> : dirty && (
                <div className="adv-head">
                  <Button size="sm" disabled={!!busy} kind="quiet" onClick={() => edit()}>{L.reset}</Button>
                  <Button size="sm" kind="primary" disabled={!!busy} busy={busy === 'plan-' + n.id}
                    onClick={async () => { if (await save(n.id, plan)) edit(); }}>{L.save}</Button>
                </div>
              )}
            </section>
          );
        })}
        <p className="faint">{L.field}</p>
      </div>
    </Plate>
  );
}
