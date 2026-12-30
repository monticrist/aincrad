import { ko } from '@aincrad/shared';
import { NO_FLOOR } from '../../lib/floors.ts';

/** Which floor a list on the page shows, where one knows something of several; with one floor there is nothing to choose, and nothing is shown. */
export function FloorChips({ floors, value, onPick }: { floors: readonly number[]; value: number | undefined; onPick: (floor: number) => void }) {
  if (floors.length < 2) return null;
  return (
    <div className="kn-floors" role="group" aria-label={ko.knowledge.chart.floors}>
      {floors.map((f) => (
        <button key={f} type="button" className="chip-btn" aria-pressed={f === value} onClick={() => onPick(f)}>
          {f === NO_FLOOR ? ko.knowledge.noFloor : ko.character.floorN(f)}
        </button>
      ))}
    </div>
  );
}
