import { useState } from 'react';
import { Eye } from 'lucide-react';
import { DIRECT_ORDER_MIN, NPC_COMMAND_MIN, PARTY_ORDER_INFO, type PartyView, type FieldCommandRequest } from '@aincrad/shared';
import { ATTRIBUTE_KEYS, FEATURES, POSITION_IDS, ko, type AttributeKey, type NpcHireView, type NpcPlan, type PositionId } from '@aincrad/shared';
import { SKILLS, positionFor, styleFor, stylesFor, weaponSkillFor } from '@aincrad/game-data/public';
import { npcTimeline, positionLines, styleLines } from '../../lib/kit.ts';
import { Button } from '../ui/Button.tsx';
import { Plate } from '../ui/Plate.tsx';
import { Split, SplitNow, type Picked } from '../ui/Split.tsx';
import { AttributeTable } from './AttributeTable.tsx';
import { PartyTimeline, type PartyLane } from './PartyTimeline.tsx';
import { SkillTimeline } from './SkillTimeline.tsx';

const P = ko.party;
const L = P.recruit;
const seconds = (ms: number) => (ms / 1000).toFixed(2);
const ownSequence = (n: NpcHireView) => n.ownPlan.steps.map(id =>
  n.skills.find(s => s.id === id)?.nameKo ?? (id === 'wait' ? '대기' : '평타')).join(' → ');
const stats: AttributeKey[] = ['strength', 'agility', 'endurance', 'guarding', 'evasion', 'reaction'];

export function Adventurers({ npcs, blocked, busy, hire, lanes }: {
  npcs: NpcHireView[]; blocked: string | null; busy: string | null; hire?: (id: string) => void;
  /** the party as it is, to try a candidate in (omitted: there is no party yet) */
  lanes?: PartyLane[];
}) {
  const [open, setOpen] = useState<Picked>();
  /** the candidate shown among the party before hiring */
  const [preview, setPreview] = useState<string | null>(null);
  const [sort, setSort] = useState<AttributeKey | 'fee' | 'interval'>('fee');
  const criteria = sort === 'interval' || sort === 'fee' ? stats : [sort, ...stats.filter((key) => key !== sort)].slice(0, 6);
  const sorted = [...npcs].sort((a, b) => sort === 'fee' ? a.fee - b.fee : sort === 'interval'
    ? a.intervalMs - b.intervalMs : b.attributes[sort] - a.attributes[sort]);
  return (
    <Plate title={P.hireTitle} id="party-hire" className="split-plate" flush>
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
      <Split open={open} onOpen={setOpen} items={sorted.map((n) => ({
        id: `adv-${n.id}`, title: n.nameKo, set: n.hired,
        now: (
          <SplitNow>
            <span>Lv {n.level} · {ko.weapons[n.weapon]}{sort !== 'fee' && sort !== 'interval' && ` · ${ko.attributes[sort]} ${n.attributes[sort]}`}</span>
            {n.hired && <strong className="chip" data-on="">{P.hired}</strong>}
          </SplitNow>
        ),
        body: (
          <div className="adv-one">
            <div className="adv-head">
              <span className="muted">Lv {n.level} · {ko.weapons[n.weapon]} · HP {n.hp}</span>
              <div><span className="num">{P.fee(String(n.fee))}</span>
                {!n.hired && hire &&
                  <Button size="sm" kind="primary" busy={busy === 'hire-' + n.id} disabled={!!blocked || !!busy || n.career?.activity==='dead'} onClick={() => hire(n.id)}>{P.hire}</Button>}
              </div>
            </div>
            <dl className="adv-stats">{criteria.map((k) => (
              <div data-focus={sort === k ? '' : undefined} key={k}><dt>{ko.attributes[k]}</dt><dd className="num">{n.attributes[k]}</dd></div>
            ))}</dl>
            <p><strong>통솔력 {n.leadership}{n.leadership >= NPC_COMMAND_MIN && ' · 지휘 가능'}</strong>　자율 전술 · {ownSequence(n)}</p>
            <p><strong>{n.strengths.map((k) => `${ko.attributes[k]} ${n.attributes[k]}`).join(' · ')}</strong>　{L.interval(seconds(n.intervalMs))}{n.supplies ? ' · ' + L.supplies(n.supplies) : ''}</p>
            {n.career && <p className="field-hint">{n.career.activity==='dead'?'사망':n.career.paused?'고용 중 · 자율 활동 정지':n.career.activity==='training'?'훈련 중':n.career.activity==='hunting'?(n.career.areaNameKo??'필드')+' 탐험 중':'마을에서 휴식'} · 자율 활동 {n.career.steps}회 · 처치 {n.career.kills}회</p>}
            {!!n.features?.length && <p className="adv-kit">{n.features.map(id => <span key={id} className="chip" title={FEATURES[id].description}>{FEATURES[id].name}{n.acquiredFeatures?.includes(id)?' · 후천적':''}</span>)}</p>}
            <p className="adv-kit">
              <span className="chip" data-on="">{positionFor(n.plan.position, n.role, true).nameKo}</span>
              <span className="chip">{styleFor(n.weapon, n.plan.style, n.role).nameKo}</span>
              <span className="faint">{positionLines(positionFor(n.plan.position, n.role, true))[0]}</span>
            </p>
            <PartyTimeline lanes={[{ key: n.id, name: n.nameKo, timeline: npcTimeline(n) }]} spanMs={6000} bare />
            {lanes && !n.hired && (
              <Button size="sm" kind="quiet" icon={<Eye aria-hidden="true" strokeWidth={1.75} />} aria-pressed={preview === n.id}
                onClick={() => setPreview(preview === n.id ? null : n.id)}>
                {preview === n.id ? P.previewing : P.preview}
              </Button>
            )}
            {lanes && !n.hired && preview === n.id && (
              <section aria-label={ko.kit.party}>
                <PartyTimeline lanes={[...lanes, { key: `preview-${n.id}`, name: n.nameKo, preview: true, timeline: npcTimeline(n) }]} />
              </section>
            )}
            <details>
              <summary>{L.more}</summary>
              <p>{L.floor(n.floor)} · {n.noteKo}</p>
              <p>{n.equipment} · {L.prof(n.proficiency)}</p>
              {n.skills.map((skill) => <p key={skill.id}><b>{skill.nameKo}</b> · {L.time(seconds(skill.startupMs), seconds(skill.postMotionDelayMs))}</p>)}
              <AttributeTable attributes={n.attributes} />
            </details>
          </div>
        ),
      }))} />
    </Plate>
  );
}

/**
 * Hired adventurers' plans (A32): each companion follows the same rules as the character — a position (its opening
 * and Switch turn), a weapon style, and its own timeline run as a timetable. Only the leader of a forming party edits.
 */
export type PlanDrafts = Record<string, NpcPlan | undefined>;

export function CompanionPlans({ npcs, readOnly, busy, save, party, command, drafts, setDrafts }: {
  /** changes not applied yet: they outlive a look at another view of the page */
  drafts: PlanDrafts; setDrafts: (change: (prev: PlanDrafts) => PlanDrafts) => void;
  party: PartyView;
  command: (request: FieldCommandRequest) => Promise<boolean>;
  npcs: NpcHireView[]; readOnly: boolean; busy: string | null;
  save: (id: string, plan: NpcPlan) => Promise<boolean>;
}) {
  const [open, setOpen] = useState<Picked>();
  const rows = npcs.filter((n) => n.hired);
  const lead = party.fieldSuggestion;
  const direct = party.myLeadership >= DIRECT_ORDER_MIN;
  if (rows.length === 0) return null;
  return (
    <Plate title={L.title} id="npc-plan" className="split-plate" flush>
      <p className="fold-lead muted">{L.planLead} {L.field}</p>
      <Split open={open} onOpen={setOpen} items={[{
        id: 'npc-command', title: '사냥 지휘', now: `내 통솔력 ${party.myLeadership.toFixed(2)}`, set: lead?.reply === 'accepted',
        body: <div className="adv-one">
          {party.isLeader && <label className="adv-head">현장 지휘관
            <select className="select" value={lead?.npcId ?? ''} disabled={readOnly || !!busy}
              onChange={e => void command({ action: 'appoint', npcId: e.target.value || null })}>
              <option value="">직접 지휘</option>
              {rows.map(n => <option key={n.id} disabled={n.leadership < NPC_COMMAND_MIN || n.career?.activity === 'dead'} value={n.id}>
                {n.nameKo} · 통솔 {n.leadership}</option>)}
            </select>
          </label>}
          <p className="faint">통솔 {NPC_COMMAND_MIN} 이상의 동료에게 지휘를 맡길 수 있습니다. 파티원마다 제안 수락 여부를 정합니다.</p>
          {lead && <div className="mtt">
            <header><strong>{lead.name}의 제안</strong><span>{lead.reply === 'accepted' ? '수락함' : lead.reply === 'declined' ? '거절함' : '응답 대기'}</span></header>
            <strong>{positionFor(lead.position).nameKo} · {lead.tempo === 'disciplined' ? '규율 중시' : '효율 중시'} · 상호 스위치</strong>
            <p>{PARTY_ORDER_INFO[lead.order].name} · {PARTY_ORDER_INFO[lead.order].description}</p>
            <p>지휘관과 사냥할 때만 적용됩니다. 내 기술 순서와 HP 안전 기준은 유지됩니다.</p>
            <div className="stl-palette">
              <Button kind="primary" size="sm" disabled={!!busy || party.status !== 'forming' || lead.reply === 'accepted'}
                onClick={() => void command({ action: 'reply', npcId: lead.npcId, accept: true })}>제안 수락</Button>
              <Button size="sm" disabled={!!busy || party.status !== 'forming' || lead.reply === 'declined'}
                onClick={() => void command({ action: 'reply', npcId: lead.npcId, accept: false })}>거절하고 내 전술 유지</Button>
            </div>
          </div>}
          {party.isLeader && <p>{direct ? '직접 지시 가능 · 선호 기술을 포함해 전체 순서를 변경할 수 있습니다.' :
            '기본 조정 · 동료의 선호 기술을 하나 이상 남겨주세요. 통솔 ' + DIRECT_ORDER_MIN + '부터 전체 변경을 지시할 수 있습니다.'}</p>}
        </div>,
      }, ...rows.map((n) => {
          const plan = drafts[n.id] ?? n.plan;
          const edit = (next?: NpcPlan) => setDrafts((prev) => ({ ...prev, [n.id]: next }));
          const dirty = JSON.stringify(plan) !== JSON.stringify(n.plan);
          const preferred = n.ownPlan.steps.filter(id => id !== 'basic' && id !== 'wait');
          const needsLead = !direct && preferred.length > 0 && !preferred.some(id => plan.steps.includes(id));
          const pos = positionFor(plan.position, n.role, true);
          const style = styleFor(n.weapon, plan.style, n.role);
          const tl = npcTimeline(n, plan);
          const all = SKILLS[weaponSkillFor(n.weapon)]?.swordSkills ?? [];
          const moves = n.skills.map((s) => ({ ...s, patternKo: '', rating: 0, uses: 0 }));
          return {
            id: `plan-${n.id}`, title: n.nameKo, set: dirty,
            now: <SplitNow>{dirty && <strong>{L.dirty}</strong>}<span>{ko.weapons[n.weapon]} · {pos.nameKo} · {style.nameKo}</span></SplitNow>,
            body: <div className="adv-one">
              <div className="adv-head"><span>자율 전술 · {ownSequence(n)}</span>
                {!readOnly && party.members.some(m => m.npcId === n.id && m.npcPlan) &&
                  <Button size="sm" kind="quiet" disabled={!!busy} onClick={async () => {
                    if (await command({action: 'reset', npcId: n.id})) edit();
                  }}>자율 전술 복원</Button>}
              </div>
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
                    disabledReason={needsLead ? ko.errors.leadership_required : plan.steps.every(id => id === 'wait') ? '공격을 하나 이상 넣어주세요.' : null}
                    onClick={async () => { if (await save(n.id, plan)) edit(); }}>{L.save}</Button>
                </div>
              )}
            </div>,
          };
        })]} />
    </Plate>
  );
}
