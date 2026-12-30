import { MapPin, Package, PackageCheck } from 'lucide-react';
import { Link } from 'react-router';
import { ko, type ErrandMarkView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { useWide } from '../../lib/view.ts';
import { Plate } from '../ui/Plate.tsx';
import { NewMarker } from './Knowledge.tsx';

const E = ko.errand;
/** as many as fit one look beside what else goes on, fewer where all of it stands in one column; the quest page has them all */
const GLANCE = 5, GLANCE_NARROW = 2;

/** How far an errand has come, in few words: the full lots, or what there is of the first. */
export const errandCount = (m: ErrandMarkView) => (m.lots ? E.lots(m.lots) : m.items.map((w) => E.progress(w.have, w.need)).join(' · '));

/** That a full lot waits to be handed over: here, or in the town named. Nothing before there is one. */
export function ErrandTurn({ m }: { m: ErrandMarkView }) {
  if (!m.lots) return null;
  const Icon = m.ready ? PackageCheck : MapPin;
  return <span className="story-turn" data-here={m.ready ? '' : undefined}><Icon aria-hidden="true" strokeWidth={1.75} />{m.ready ? E.ready : E.waitsIn(m.giver.townKo)}</span>;
}

/** The errands taken on, as one line of a row: on a ground what it has for them, on a town what is waited for there. */
export function ErrandMarks({ marks, on }: { marks: ErrandMarkView[] | undefined; on: 'ground' | 'town' }) {
  if (!marks?.length) return null;
  const Icon = on === 'town' ? PackageCheck : Package;
  return (
    <span className="story-mark">
      <Icon aria-hidden="true" strokeWidth={1.75} />
      <span>{on === 'town' ? E.waiting : E.collects} · {marks.map((m) => `${on === 'town' ? `「${m.nameKo}」` : m.items.map((w) => w.nameKo).join(', ')} ${errandCount(m)}`).join(' · ')}</span>
    </span>
  );
}

/** The errands taken on at a glance, for the pages one watches a hunt on. Nothing is shown before the first is heard of. */
export function ErrandGlance() {
  const g = useGame().data?.quests, most = useWide() ? GLANCE : GLANCE_NARROW;
  if (!g || (!g.errands.length && !g.newErrands)) return null;
  const more = g.errands.length - most;
  return (
    <Plate id="errands" title={E.title} meta={<Link to="/quests#quests-errands">{E.open}</Link>}>
      {g.errands.length > 0 && (
        <ul className="errand-glance">
          {g.errands.slice(0, most).map((m) => (
            <li key={m.id}>
              <Link to={`/quests#errand-${m.id}`}>{m.nameKo}</Link>
              <span className="muted">{m.items.map((w) => w.nameKo).join(', ')} <strong className="num">{errandCount(m)}</strong></span>
              <ErrandTurn m={m} />
            </li>
          ))}
        </ul>
      )}
      {(more > 0 || g.newErrands > 0) && (
        <div className="glance-foot">
          {more > 0 && <p className="story-heard faint">{E.more(more)}</p>}
          {g.newErrands > 0 && <p className="story-heard"><NewMarker>{E.heardNew(g.newErrands)}</NewMarker></p>}
        </div>
      )}
    </Plate>
  );
}
