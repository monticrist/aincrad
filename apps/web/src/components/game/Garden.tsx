import { Sprout, Wheat } from 'lucide-react';
import { activeSkill, growMinutes, MATERIAL_LABELS, RECIPES } from '@aincrad/game-data/public';
import { ko, type CharacterView, type LifeAction } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { duration } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';

const T = ko.workshop.garden;
const CROPS = RECIPES.filter((r) => r.grow);

/** The kitchen garden (A52): what stands in the beds, and what can be sown in the empty ones. It grows while one is away. */
export function Garden({ c, away, busy, onAct }: { c: CharacterView; away: string | null; busy: boolean; onAct: (action: LifeAction) => Promise<boolean> }) {
  const { now } = useGame();
  const { beds, sown } = c.garden!;
  const skill = c.skills.find((s) => s.skillId === 'farming')!;
  const ripe = sown.filter((s) => Date.parse(s.readyAt) <= now).length;
  const free = beds - sown.length;
  return <div className="garden">
    <ul className="garden-beds" aria-label={T.beds}>
      {Array.from({ length: beds }, (_, bed) => {
        const plant = sown.find((s) => s.bed === bed);
        const left = plant ? Date.parse(plant.readyAt) - now : 0;
        const state = !plant ? 'empty' : left <= 0 ? 'ripe' : 'growing';
        return <li key={bed} data-state={state}>
          {plant && (state === 'ripe' ? <Wheat aria-hidden="true" strokeWidth={1.75} /> : <Sprout aria-hidden="true" strokeWidth={1.75} />)}
          <strong>{plant ? MATERIAL_LABELS[plant.crop] : T.empty}</strong>
          {plant && <span className="num">{state === 'ripe' ? T.ripe : T.left(duration(left))}</span>}
        </li>;
      })}
    </ul>
    {ripe > 0 && <Button kind="primary" disabled={busy || !!away} disabledReason={away ?? undefined} onClick={() => onAct({ kind: 'harvest' })}>{T.harvest(ripe)}</Button>}
    <p className="muted">{T.rule}</p>
    {CROPS.map((r) => {
      const { col, hours } = r.grow!;
      const count = Math.min(free, Math.floor(c.col / col));
      const why = away ?? (skill.proficiency < r.need ? T.need(r.need) : !activeSkill(skill) ? T.slot : free < 1 ? T.full : count < 1 ? T.poor : null);
      return <div className="work-line work-recipe" key={r.id}>
        <div>
          <strong>{r.name}</strong>
          <p className="muted">{T.crop(duration(growMinutes(hours, skill.proficiency) * 60_000), r.quantity)} · {T.use[r.id]}</p>
        </div>
        <button className="btn" disabled={busy || !!why} onClick={() => onAct({ kind: 'sow', id: r.id, beds: count, free })}>{why ?? T.sow(count, count * col)}</button>
      </div>;
    })}
  </div>;
}
