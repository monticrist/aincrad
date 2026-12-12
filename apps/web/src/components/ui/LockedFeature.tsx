import { Lock } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { Plate } from './Plate.tsx';

/** Placeholder for a module that is not built yet. States what unlocks it; never shows fake content. */
export function LockedFeature({ title, milestone, description }: { title: string; milestone: number; description: string }) {
  return (
    <Plate title={title} headingLevel="h1">
      <div className="locked">
        <Lock className="locked-icon" aria-hidden="true" strokeWidth={1.5} />
        <p><strong>{ko.locked.title}</strong> — {ko.locked.milestone(milestone)}</p>
        <p className="muted">{description}</p>
      </div>
    </Plate>
  );
}
