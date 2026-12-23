import { ko, type CharacterView } from '@aincrad/shared';
import { BALANCE, usedSkillSlots } from '@aincrad/game-data/public';
import { fmt } from '../../lib/format.ts';
import { HealthBar } from './HealthBar.tsx';
import { AdventurerPortrait } from './AdventurerPortrait.tsx';
import { StressMeter } from './StressMeter.tsx';

/** How far the next level is, or why there is none to be had here. */
export function XpLine({ c }: { c: CharacterView }) {
  const pct = c.xpForNext > 0 ? Math.min(100, (c.xp / c.xpForNext) * 100) : 0;
  if (c.level >= BALANCE.xp.maxLevel) return <p className="xp">최고 레벨 달성</p>;
  if (c.practice.limits.levelCap != null && c.level >= c.practice.limits.levelCap)
    return <p className="xp">{c.practice.floor}층 레벨 상한 도달 · 숙련과 정보 수집은 계속됩니다</p>;
  return (
    <div className="xp">
      <div className="hp-label">
        <span>{ko.character.xp}</span>
        <span className="num">{fmt(c.xp)} / {fmt(c.xpForNext)}</span>
      </div>
      <div className="meter" role="meter" aria-label={ko.character.xp} aria-valuemin={0} aria-valuemax={c.xpForNext} aria-valuenow={c.xp}>
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function CharacterSummary({ c }: { c: CharacterView }) {
  const weapon = c.inventory.find((item) => item.equippedSlot === 'weapon')?.weapon?.type;
  return (
    <div className="char-summary">
      <div className="char-id">
        <AdventurerPortrait />
        <div>
          <p className="char-name title-face">{c.name}</p>
          <p className="faint char-sub">{weapon ? ko.weapons[weapon] : ko.equipment.none} · {ko.character.floorN(c.floor)}</p>
        </div>
        <div className="char-level">
          <span className="faint">{ko.character.level}</span>
          <strong className="num">{c.level}</strong>
        </div>
      </div>
      <HealthBar hp={c.hp} maxHp={c.maxHp} />
      {c.stress !== undefined && <StressMeter value={c.stress} />}
      <XpLine c={c} />
      <dl className="char-facts">
        <div><dt>{ko.character.col}</dt><dd className="num">{fmt(c.col)}</dd></div>
        <div><dt>스킬 슬롯</dt><dd className="num">{usedSkillSlots(c.skills).size}/{c.skillSlots}</dd></div>
      </dl>
    </div>
  );
}
