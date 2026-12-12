import { ko, type SkillView } from '@aincrad/shared';
import { getSkill, BALANCE } from '@aincrad/game-data';
import { Button } from '../ui/Button.tsx';

export function SkillMasteryRow({ skill, freeSlot, onEquip, onUnequip, busy }: {
  skill: SkillView;
  freeSlot: number | null;
  onEquip: (slot: number) => void;
  onUnequip: () => void;
  busy: boolean;
}) {
  const def = getSkill(skill.skillId);
  const max = BALANCE.proficiency.max;
  const next = skill.nextSwordSkill ? def?.swordSkills.find((s) => s.id === skill.nextSwordSkill!.id) : null;
  const slotted = skill.slot !== null;
  return (
    <li className="skill-row" data-slotted={slotted ? '' : undefined}>
      <div className="skill-main">
        <div className="skill-name">
          <strong>{def?.nameKo ?? skill.skillId}</strong>
          <span className="skill-slot faint">{slotted ? `${ko.skills.slotted} · ${skill.slot! + 1}` : ko.skills.unslotted}</span>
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
        {def && def.swordSkills.length > 0 && (
          <div className="skill-ss">
            <span className="faint">{ko.skills.swordSkills}</span>
            <ul className="chips">
              {def.swordSkills.map((s) => (
                <li key={s.id} className="chip" data-on={skill.unlockedSwordSkills.includes(s.id) ? '' : undefined}>
                  {skill.unlockedSwordSkills.includes(s.id) ? s.nameKo : `${s.nameKo} · ${s.unlockAt}`}
                </li>
              ))}
            </ul>
            <span className="faint skill-next">{next ? ko.skills.next(next.nameKo, next.unlockAt) : ko.skills.allUnlocked}</span>
          </div>
        )}
      </div>
      <div className="skill-actions">
        {slotted ? (
          <Button size="sm" onClick={onUnequip} busy={busy}>{ko.skills.unequip}</Button>
        ) : (
          <Button size="sm" onClick={() => freeSlot !== null && onEquip(freeSlot)} busy={busy} disabledReason={freeSlot === null ? ko.skills.noSlot : null}>
            {ko.skills.equip}
          </Button>
        )}
      </div>
    </li>
  );
}
