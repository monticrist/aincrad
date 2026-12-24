import { DEFENSE_STYLES, SWORD_SKILL_USAGES, ko, type HuntingAreaView, type HuntingPolicy, type MonsterRule, type SwordMasteryView, type WeaponType } from '@aincrad/shared';
import { swordSkillPattern } from '@aincrad/game-data/public';
import { Button } from '../ui/Button.tsx';
import { Folds } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { FactSlot } from './Knowledge.tsx';
import { MonsterMoves } from './MonsterMoves.tsx';
import { MonsterTimetable } from './MonsterTimetable.tsx';
import { speciesTables, type Attributes, type RoleId } from '@aincrad/shared';
import { myTimeline } from '../../lib/kit.ts';

const r = ko.hunting.rules;
const d = ko.doctrine;
const t = ko.tactics;

/** Where a link to one species' rules leads: `/hunting#timetable-<id>`. */
export const speciesId = (monsterId: string) => `timetable-${monsterId}`;

/** What a species' rule comes to, in a line. */
function ruleLine(rule: MonsterRule | undefined, moves: SwordMasteryView[]): string {
  if (!rule) return r.inherit;
  const tables = Object.values(speciesTables(rule)).filter(Boolean).length;
  const move = moves.find((m) => m.id === rule.swordSkillId)?.nameKo;
  return [r.custom, rule.mode && (rule.mode === 'avoid' ? r.avoid : rule.mode === 'scout' ? d.engageOpts.scout : d.defenseOpts[rule.mode]),
    rule.swordSkills && t.usageOpts[rule.swordSkills], move, tables > 0 && r.tables(tables)].filter(Boolean).join(' · ');
}

/** One line for each species met here, opened one at a time; the only one there is stands open. Preserve other species (including those in other areas) when a single exception is reset. */
export function MonsterRules({ area, policy, moves, weapon, attributes, practice, positionOverride, role, weaponIntervalMs, onChange, busy, open, onOpen }: {
  open: string | null; onOpen: (id: string | null) => void;
  practice?: import('@aincrad/shared').AbilityPractice;
  positionOverride?: HuntingPolicy['position'];
  attributes: Attributes;
  role: RoleId | null;
  weaponIntervalMs: number;
  area: HuntingAreaView;
  weapon: WeaponType;
  policy: HuntingPolicy;
  moves: SwordMasteryView[];
  onChange: (p: HuntingPolicy) => void;
  busy: boolean;
}) {
  const rules = policy.monsterRules ?? [];
  const change = (rule: MonsterRule) => {
    const next = rules.filter((item) => item.monsterId !== rule.monsterId);
    if (rule.mode || rule.swordSkills || rule.swordSkillId || rule.timetable || rule.timetables) next.push(rule);
    onChange({ ...policy, monsterRules: next.length ? next : undefined });
  };
  const base = policy.engage === 'scout' ? d.engageOpts.scout
    : `${d.engageOpts[policy.engage ?? 'all']} · ${d.defenseOpts[policy.defenseStyle ?? 'balanced']}`;
  return (
    <Plate id="monster-rules" title={r.title} meta={area.nameKo} flush>
      <div className="fold-lead">
        <p className="muted">{area.knownMonsters.length ? r.hint : r.empty}</p>
        {area.knownMonsters.some((mon) => mon.moves.length > 0) && <p className="faint">{ko.hunting.moves.lead}</p>}
        {/* why one of them is left alone has to be seen without opening its line */}
        {area.knownMonsters.map((mon) => mon.sparedFor && <p key={mon.id} className="monster-note"><strong>{mon.nameKo}</strong> · {r.sparedFor(mon.sparedFor)}</p>)}
      </div>
      <Folds label={r.title} open={open ?? (area.knownMonsters.length === 1 ? speciesId(area.knownMonsters[0]!.id) : null)} onOpen={(id) => onOpen(id ?? '')}
        items={area.knownMonsters.map((mon) => {
        const rule = rules.find((item) => item.monsterId === mon.id);
        const set = (fields: Partial<MonsterRule>) => change({ monsterId: mon.id, ...rule, ...fields });
        const scout = rule?.mode ? rule.mode === 'scout' : policy.engage === 'scout';
        const off = (rule?.swordSkills ?? policy.swordSkills) === 'none';
        const tables = speciesTables(rule);
        const hasDefault = Object.values(tables).some(p => p && (p.when ?? 'default') === 'default');
        const selected = !scout && !off && !hasDefault && rule?.swordSkillId ? `affinity-${swordSkillPattern(weapon, rule.swordSkillId)}` : null;
        const timelineFor = (chain: string[]) => myTimeline({
          policy: { ...policy, position: positionOverride ?? policy.position, defenseStyle: rule?.mode && rule.mode !== 'scout' && rule.mode !== 'avoid' ? rule.mode : policy.defenseStyle, chain },
          weapon, weaponIntervalMs, agility: attributes.agility, moves: off ? [] : moves, role,
        });
        const affinities = mon.facts.filter((f) => f.category === 'affinity');
        const observations = mon.facts.filter((f) => f.category !== 'affinity');
        return { id: speciesId(mon.id), title: mon.nameKo, set: !!rule, now: ruleLine(rule, moves), body: (
          <fieldset className="monster-rule" disabled={busy}>
            <legend className="sr-only">{mon.nameKo}</legend>
            {mon.toldBy && <p className="faint">{r.toldBy(mon.toldBy)}</p>}
            <div className="monster-fields">
              <label>{r.mode}
                <select className="select" value={rule?.mode ?? ''}
                  onChange={(e) => set({ mode: (e.target.value || undefined) as MonsterRule['mode'] })}>
                  <option value="">{r.defaultMode(base)}</option>
                  {DEFENSE_STYLES.map((mode) => <option key={mode} value={mode}>{d.defenseOpts[mode]}</option>)}
                  <option value="scout">{d.engageOpts.scout}</option>
                  <option value="avoid">{r.avoid}</option>
                </select>
              </label>
              {!scout && moves.length > 0 && <>
                <label>{t.usage}
                  <select className="select" value={rule?.swordSkills ?? ''}
                    onChange={(e) => set({ swordSkills: (e.target.value || undefined) as MonsterRule['swordSkills'] })}>
                    <option value="">{r.inherit} · {t.usageOpts[policy.swordSkills]}</option>
                    {SWORD_SKILL_USAGES.map((usage) => <option key={usage} value={usage}>{t.usageOpts[usage]}</option>)}
                  </select>
                </label>
                {!hasDefault && <label>{r.move}
                  <select className="select" disabled={off} value={rule?.swordSkillId ?? ''}
                    onChange={(e) => set({ swordSkillId: e.target.value || undefined })}>
                    <option value="">{r.inherit}</option>
                    {moves.map((move) => <option key={move.id} value={move.id}>{move.nameKo} · {move.patternKo}</option>)}
                  </select>
                </label>}
              </>}
            </div>
            {rule?.mode === 'avoid' && <p className="monster-note">{r.avoidNote}</p>}
            {scout ? <p className="monster-note">{r.scout}</p> : moves.length === 0 ? <p>{t.noWeaponSkill}</p> : off && <p>{r.none}</p>}
            {!scout && !hasDefault && policy.chain?.length && (rule?.swordSkills || rule?.swordSkillId) && <p className="monster-note">{r.overrideChain}</p>}
            <MonsterTimetable mon={mon} scout={scout} tables={tables} timelineFor={timelineFor}
              moves={off ? [] : moves} attributes={attributes} practice={practice} preferred={rule?.swordSkillId}
              onChange={next => set({ timetable: undefined, timetables: Object.values(next).some(Boolean) ? next : undefined })} />
            {!!mon.moves.length && <details><summary>동작별 대응과 경직 판정</summary>
              <MonsterMoves moves={mon.moves} techniques={moves} />
            </details>}
            {affinities.length > 0 && <ul className="fact-grid">{affinities.map((f) =>
              <FactSlot key={f.key} slot={f} selected={selected === f.key} />)}</ul>}
            {observations.length > 0 && (
              <details>
                <summary>{r.intel(observations.length)}</summary>
                <ul className="fact-grid">{observations.map((f) => <FactSlot key={f.key} slot={f} />)}</ul>
              </details>
            )}
            {!mon.facts.length && <p className="faint">{r.noIntel}</p>}
            {rule && <div className="monster-reset">
              <strong>{r.custom}</strong>
              <Button size="sm" kind="quiet" onClick={() => change({ monsterId: mon.id })}>{r.reset}</Button>
            </div>}
          </fieldset>
        ) };
      })} />
    </Plate>
  );
}
