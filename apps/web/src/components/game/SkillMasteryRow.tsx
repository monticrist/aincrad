import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, LockKeyhole, X } from 'lucide-react';
import { fmt } from '../../lib/format.ts';
import { ko, type SkillView } from '@aincrad/shared';
import { effectLine } from '../../lib/kit.ts';
import { activeSkill, getSwordSkill, skillSpace, getSkill, BALANCE } from '@aincrad/game-data/public';
import { Button } from '../ui/Button.tsx';
import { SwordMasteryTable } from './MasteryTables.tsx';

/** What a skill without techniques does, with the numbers of this character. */
function utilityDoes(id: string, proficiency: number): string[] {
  const { power: [from, to], everyMs } = BALANCE.weapon.martial;
  return id === 'martialArts' ? ko.utility.martialArts(Math.round((from! + (to! - from!) * proficiency / BALANCE.proficiency.max) * 100), everyMs / 1000)
    : id === 'searching' || id === 'hiding' ? ko.utility[id] : [];
}

export function SkillMasteryRow({ skill, freeSlot, onEquip, onUnequip, busy, occupied }: {
  skill: SkillView;
  freeSlot: number | null;
  onEquip: (slot: number) => void;
  onUnequip: () => void;
  busy: boolean;
  occupied: boolean;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [moveId, setMoveId] = useState<string>();
  const move = skill.swordMastery.find((m) => m.id === moveId) ?? skill.swordMastery[0];
  const def = getSkill(skill.skillId);
  const max = BALANCE.proficiency.max;
  const next = skill.nextSwordSkill ? def?.swordSkills.find((s) => s.id === skill.nextSwordSkill!.id) : null;
  const slotted = activeSkill(skill);
  const automatic = def?.slotCost === 0;
  const technique = move && getSwordSkill(move.id);
  const details = move && (
    <div className="move-detail">
      <strong>{move.nameKo} · {move.patternKo}</strong>
      {technique && <>
        <p>{technique.hits}타 · 총 위력 ×{technique.power} · 사거리 {technique.reach}m</p>
        <p className="muted">동작 폭 {(2 * skillSpace(technique.id).lateral).toFixed(2)}m · 사냥 효과 {effectLine(technique.effect)}</p>
      </>}
      <dl className="facts num">
        <div><dt>{ko.mastery.rating}</dt><dd>{move.rating} / {BALANCE.familiarity.max}</dd></div>
        <div><dt>{ko.mastery.uses}</dt><dd>{ko.mastery.count(fmt(move.uses))}</dd></div>
        <div><dt>{ko.mastery.timing}</dt><dd>{move.startupMs} / {move.postMotionDelayMs} ms</dd></div>
      </dl>
      {!slotted || occupied ? (
        <p className="muted">{!slotted ? ko.skills.needsSlot : ko.skills.inProgress}</p>
      ) : (
        <Link className="btn" data-kind="primary" to="/" state={{ training: { skillId: skill.skillId, moveId: move.id } }}>
          {ko.skills.trainMove(move.nameKo)}<ArrowRight aria-hidden="true" />
        </Link>
      )}
    </div>
  );
  return (
    <li className="skill-row" data-slotted={slotted ? '' : undefined}>
      <div className="skill-main">
        <div className="skill-name">
          <strong>{def?.nameKo ?? skill.skillId}</strong>
          {def?.weapon && <span className="skill-slot muted">{ko.mastery.type(ko.weapons[def.weapon])}</span>}
          <span className="skill-slot faint">{automatic ? '자동 적용 · 0칸' : slotted ? `${ko.skills.slotted} · ${skill.slot! + 1}` : ko.skills.unslotted}</span>
          {!automatic && <div className="skill-actions">
            {slotted ? (
              <Button size="sm" onClick={onUnequip} busy={busy}>{ko.skills.unequip}</Button>
            ) : (
              <Button size="sm" onClick={() => freeSlot !== null && onEquip(freeSlot)} busy={busy} disabledReason={freeSlot === null ? ko.skills.noSlot : null}>
                {ko.skills.equip}
              </Button>
            )}
          </div>}
        </div>
        <div className="skill-prof">
          <div className="meter" role="meter" aria-label={`${def?.nameKo} ${ko.skills.proficiency}`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={skill.proficiency}>
            <div className="meter-fill" style={{ width: `${(skill.proficiency / max) * 100}%` }} />
            {def?.swordSkills.filter((s) => s.unlockAt > 0).map((s) => (
              <span key={s.id} className="meter-tick" data-reached={skill.proficiency >= s.unlockAt ? '' : undefined} style={{ left: `${(s.unlockAt / max) * 100}%` }} title={`${s.nameKo} ${s.unlockAt}`} />
            ))}
          </div>
          <span className="num skill-prof-num">{skill.proficiency.toFixed(1)}<span className="faint"> / {max}</span></span>
        </div>
        {def?.kind === 'utility' && <ul className="skill-does">{utilityDoes(def.id, skill.proficiency).map((line) => <li key={line}>{line}</li>)}</ul>}
        {def && def.swordSkills.length > 0 && (
          <div className="skill-ss">
            <p className="muted">추가 슬롯 0칸 · {skill.unlockedSwordSkills.length}개 해금 · {slotted ? '해당 무기를 들면 사용 가능' : '무기 숙련 장착 시 사용 가능'}</p>
            <strong>{ko.mastery.swords} · {ko.familiarity.range(BALANCE.familiarity.min, BALANCE.familiarity.max)}</strong>
            <div className="move-browser">
              <SwordMasteryTable moves={skill.swordMastery} weapon={def.nameKo} selected={move?.id}
                onSelect={(item) => {
                  setMoveId(item.id);
                  if (window.matchMedia('(max-width: 767px)').matches) sheet.current?.showModal();
                }} />
              {details}
            </div>
            <dialog className="move-sheet" ref={sheet} aria-label={ko.skills.details}>
              <button type="button" className="btn" data-kind="quiet" aria-label={ko.skills.close}
                onClick={() => sheet.current?.close()}><X aria-hidden="true" /></button>
              {details}
            </dialog>
            <span className="skill-next">{next ? ko.skills.next(next.nameKo, next.unlockAt) : ko.skills.allUnlocked}</span>
            <ul className="unlock-list" aria-label={ko.skills.unlocks}>
              {def.swordSkills.filter((s) => !skill.unlockedSwordSkills.includes(s.id)).map((s) => (
                <li key={s.id}>
                  <LockKeyhole aria-hidden="true" size={14} /> {s.nameKo} · {s.hits}타 · {s.reach}m
                  <span className="num">{ko.skills.proficiency} {s.unlockAt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </li>
  );
}
