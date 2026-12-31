import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Signpost } from 'lucide-react';
import { ko, type SightView, type StageView } from '@aincrad/shared';
import { useWide } from '../../lib/view.ts';
import { FieldPicture } from './FieldPicture.tsx';
import { drawSight } from './sightArt.ts';

const S = ko.knowledge.sight;
const height = (w: number) => w * 0.62;

export const SightIcon = () => <Signpost aria-hidden="true" strokeWidth={1.75} />;

function SightPicture({ s, scene }: { s: SightView; scene: StageView['scene'] }) {
  const { look } = s;
  const draw = useCallback((c: CanvasRenderingContext2D, x: number, y: number, H: number) => {
    // the ground steps back, so that grey stone shows on grey ruins
    c.fillStyle = '#eef4ea70';
    c.fillRect(-H, -H, H * 5, H * 3);
    drawSight(c, look, x, y + H * 0.1, H);
  }, [look]);
  return <FieldPicture scene={scene} label={s.nameKo} className="sight-scene" height={height} lift={0.08} draw={draw} />;
}

/**
 * The places of a ground one has stood at (A77), and what one knows from there. That there are more is not said. On a phone what one
 * read there opens at a touch, one at a time.
 */
export function Sights({ sights, scene }: { sights: SightView[]; scene: StageView['scene'] }) {
  const wide = useWide(), [open, setOpen] = useState<string | null>(null);
  if (!sights.length) return null;
  return (
    <div className="kn-sights">
      <h3 className="attr-group-title">{S.title}</h3>
      <ul>{sights.map((s) => (
        <li key={s.id}>
          <SightPicture s={s} scene={scene} />
          <div>
            {wide ? <p><strong>{s.nameKo}</strong></p>
              : <button type="button" className="sight-open" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}><strong>{s.nameKo}</strong><ChevronDown aria-hidden="true" strokeWidth={1.75} /></button>}
            {(wide || open === s.id) && <p className="muted">{s.noteKo}</p>}
            {s.gaveKo.map((g) => <p key={g} className="sight-gave">{g}</p>)}
            {s.story && <p><Link to={`/quests#quest-${s.story.id}`} aria-label={S.openStory(s.story.nameKo)}>{S.story(s.story.nameKo)}</Link></p>}
          </div>
        </li>
      ))}</ul>
    </div>
  );
}
