import { useState } from 'react';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { SkillMasteryRow } from '../components/game/SkillMasteryRow.tsx';

export function SkillsPage() {
  const { data, mutate } = useGame();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = data?.character;
  if (!c) return null;
  const used = new Set(c.skills.filter((s) => s.slot !== null).map((s) => s.slot));
  const freeSlot = Array.from({ length: c.skillSlots }, (_, i) => i).find((i) => !used.has(i)) ?? null;
  const act = async (skillId: string, slot: number | null) => {
    setBusy(skillId);
    setError(null);
    const err = await mutate(() => api.slotSkill(skillId, slot));
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };
  return (
    <div className="page-grid">
      <Plate title={ko.skills.title} headingLevel="h1" meta={<span className="num">{ko.skills.slots(used.size, c.skillSlots)}</span>} flush>
        <p className="muted skills-note">{ko.skills.growthNote} 슬롯은 레벨 6, 12, 20…에서 늘어납니다.</p>
        <ul className="skill-list">
          {c.skills.map((s) => (
            <SkillMasteryRow
              key={s.skillId}
              skill={s}
              freeSlot={freeSlot}
              busy={busy === s.skillId}
              onEquip={(slot) => act(s.skillId, slot)}
              onUnequip={() => act(s.skillId, null)}
            />
          ))}
        </ul>
        {error && <div style={{ padding: 16 }}><StatusLine tone="danger" role="alert">{error}</StatusLine></div>}
      </Plate>
    </div>
  );
}
