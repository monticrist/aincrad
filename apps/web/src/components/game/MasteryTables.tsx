import { BALANCE, getSkill, getSwordSkill } from '@aincrad/game-data/public';
import { ko, type CharacterView, type SwordMasteryView } from '@aincrad/shared';
import { fmt } from '../../lib/format.ts';
import { Plate } from '../ui/Plate.tsx';

const t = ko.mastery;
const { min, max } = BALANCE.familiarity;
const range = ko.familiarity.range(min, max);

export function SwordMasteryTable({ moves, groups, weapon, onSelect, selected }: {
  moves?: SwordMasteryView[];
  /** several weapon skills in one table, each under its name */
  groups?: { id: string; name: string; moves: SwordMasteryView[] }[];
  weapon?: string;
  onSelect?: (move: SwordMasteryView) => void;
  selected?: string;
}) {
  const rows = (list: SwordMasteryView[]) => list.map((s) => (
    <tr key={s.id} data-selected={selected === s.id || undefined}>
      <th scope="row">
        {onSelect ? (
          <button type="button" className="move-select" aria-pressed={selected === s.id} onClick={() => onSelect(s)}>
            {s.nameKo}<span>{s.patternKo}</span>
          </button>
        ) : <>{s.nameKo}<span>{s.patternKo}</span></>}
      </th>
      <td>{t.count(fmt(s.uses))}</td>
      <td data-practised={s.uses > 0 || undefined}>{s.rating}</td>
      <td>×{(getSwordSkill(s.id)?.power ?? 1).toFixed(1)}</td>
      <td>{s.startupMs} / {s.postMotionDelayMs} ms</td>
    </tr>
  ));
  return (
    <table className="mastery-table num" aria-label={[weapon, t.swords].filter(Boolean).join(' ')}>
      <thead>
        <tr><th scope="col">{t.sword}</th><th scope="col">{t.uses}</th><th scope="col">{t.rating}</th><th scope="col">{t.power}</th><th scope="col">{t.timing}</th></tr>
      </thead>
      {moves && <tbody>{rows(moves)}</tbody>}
      {groups?.map((g) => (
        <tbody key={g.id}>
          <tr><th scope="rowgroup" colSpan={5} className="attr-group-title">{g.name}</th></tr>
          {rows(g.moves)}
        </tbody>
      ))}
    </table>
  );
}

export function MasteryTables({ c }: { c: CharacterView }) {
  const weapons = c.skills.filter((s) => getSkill(s.skillId)?.kind === 'weapon');
  return (
    <div className="mastery-grid">
      <Plate id="weapon-training" title={t.weapons} meta={`0~${BALANCE.proficiency.max}`}>
        <table className="mastery-table num" aria-label={t.weapons}>
          <thead>
            <tr><th scope="col">{t.weapon}</th><th scope="col">{t.uses}</th><th scope="col">{ko.skills.proficiency}</th><th scope="col">{t.next}</th></tr>
          </thead>
          <tbody>
            {weapons.map((s) => {
              const def = getSkill(s.skillId);
              if (!def?.weapon) return null;
              const uses = c.familiarity.use.find((f) => f.id === def.weapon)?.seen ?? 0;
              const unlock = s.nextSwordSkill && getSwordSkill(s.nextSwordSkill.id);
              return (
                <tr key={s.skillId}>
                  <th scope="row">{def.nameKo}<span>{t.type(ko.weapons[def.weapon])}</span></th>
                  <td>{t.count(fmt(uses))}</td>
                  <td data-practised={s.proficiency > 0 || undefined}>{s.proficiency.toFixed(1)}</td>
                  <td>{unlock ? `${unlock.nameKo} · ${unlock.unlockAt}` : ko.skills.allUnlocked}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="field-hint">{t.weaponHint}</p>
      </Plate>
      <Plate id="sword-mastery" title={t.swords} meta={range}>
        <SwordMasteryTable groups={weapons.map((s) => ({ id: s.skillId, name: getSkill(s.skillId)?.nameKo ?? s.skillId, moves: s.swordMastery }))} />
        <p className="field-hint">{t.swordHint}</p>
      </Plate>
    </div>
  );
}
