import { Workshop } from '../components/game/Workshop.tsx';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Check, Sparkles } from 'lucide-react';
import { activeSkill, getSkill, usedSkillSlots } from '@aincrad/game-data/public';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Board } from '../components/ui/Board.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { SkillMasteryRow } from '../components/game/SkillMasteryRow.tsx';
import { useView } from '../lib/view.ts';

const VIEWS = ['combat', 'workshop'] as const;

export function SkillsPage() {
  const { data, mutate } = useGame();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const c = data?.character;
  const sent = useSearchParams()[0].get('enhance');
  const [view, open] = useView(VIEWS, (id) => VIEWS.find((v) => v === id), !!c);
  if (!c) return null;
  const equipped = c.inventory.find((item) => item.equippedSlot === 'weapon')?.weapon?.type;
  const selected = c.skills.find((s) => s.skillId === selectedId)
    ?? c.skills.find((s) => s.skillId === c.activity?.skillId)
    ?? c.skills.find((s) => equipped && getSkill(s.skillId)?.weapon === equipped)
    ?? c.skills[0];
  const used = usedSkillSlots(c.skills);
  const freeSlot = Array.from({ length: c.skillSlots }, (_, i) => i).find((i) => !used.has(i)) ?? null;
  const act = async (skillId: string, slot: number | null) => {
    setBusy(skillId);
    setError(null);
    const err = await mutate(() => api.slotSkill(skillId, slot));
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };
  return (
    <Board className="skills">
      <ViewTabs label={ko.skills.title} value={view} onChange={open} tabs={VIEWS.map((id) => ({ id, label: ko.skills.views[id] }))} />
      <ViewPanel view={view}>
      {view === 'workshop' ? <Workshop c={c} freeSlot={freeSlot} sent={sent} /> : (
      <Plate id="combat-skills" title={ko.skills.title} headingLevel="h1" meta={<span className="num">{ko.skills.slots(used.size, c.skillSlots)}</span>} flush>
        {error && <div className="skills-note"><StatusLine tone="danger" role="alert">{error}</StatusLine></div>}
        <div className="skill-browser">
          <div role="tablist" aria-label={ko.skills.choose} className="skill-tabs">
            {c.skills.map((s, i) => {
              const def = getSkill(s.skillId);
              const active = selected?.skillId === s.skillId;
              return (
                <button key={s.skillId} type="button" role="tab" id={`tab-${s.skillId}`}
                  aria-selected={active} aria-controls="skill-panel" tabIndex={active ? 0 : -1}
                  onClick={() => { setSelectedId(s.skillId); setError(null); }}
                  onKeyDown={(event) => {
                    const n = c.skills.length;
                    const positions: Record<string, number> = {
                      ArrowUp: (i + n - 1) % n, ArrowLeft: (i + n - 1) % n,
                      ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1,
                    };
                    const target = positions[event.key];
                    if (typeof target !== 'number') return;
                    event.preventDefault();
                    document.getElementById(`tab-${c.skills[target]?.skillId}`)?.focus();
                  }}>
                  {def?.weapon ? <WeaponGlyph weapon={def.weapon} size={36} /> : <Sparkles aria-hidden="true" />}
                  <span>{def?.nameKo ?? s.skillId}<small className="num">{s.proficiency.toFixed(1)}</small></span>
                  {activeSkill(s) && <Check aria-label={ko.skills.slotted} size={16} />}
                </button>
              );
            })}
          </div>
          {selected && (
            <div role="tabpanel" id="skill-panel" aria-labelledby={`tab-${selected.skillId}`}>
              <ul className="skill-list">
                <SkillMasteryRow key={selected.skillId} skill={selected} freeSlot={freeSlot}
                  busy={busy !== null} occupied={!!c.activity}
                  onEquip={(slot) => act(selected.skillId, slot)}
                  onUnequip={() => act(selected.skillId, null)} />
              </ul>
            </div>
          )}
        </div>
        <details className="attr-effects skills-note">
          <summary>{ko.skills.aboutSlots}</summary>
          <p>{ko.skills.slotCost}</p>
          <p>{ko.skills.growthNote} {ko.skills.slotHint}</p>
        </details>
      </Plate>)}
      </ViewPanel>
    </Board>
  );
}
