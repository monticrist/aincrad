import type { ReactNode } from 'react';
import { Plus, Star } from 'lucide-react';
import { ATTRIBUTE_GROUPS, ko, type AttributeGroup, type AttributeKey, type Attributes } from '@aincrad/shared';
import { attributeBand } from '@aincrad/game-engine/public';
import { Tooltip } from '../ui/Tooltip.tsx';

/** Whether a status is core to the chosen weapon or helps with any: icon and word, never colour alone. */
export function StatusMark({ core }: { core: boolean }) {
  const Icon = core ? Star : Plus;
  return (
    <span className="attr-mark" data-core={core ? '' : undefined}>
      <Icon aria-hidden="true" strokeWidth={1.75} />{core ? ko.create.core : ko.create.helps}
    </span>
  );
}

/** Football-Manager-style attribute table: one column per group, values coloured by band (not by semantic status). */
export function AttributeTable({ attributes, deltas, groups, practice, marks, explain }: {
  attributes: Attributes;
  practice?: Partial<Attributes>;
  deltas?: Partial<Record<AttributeKey, number>>;
  groups?: AttributeGroup[];
  /** statuses that matter for something chosen elsewhere: true = core, false = helps */
  marks?: Partial<Record<AttributeKey, boolean>>;
  /** makes every row, name and number, open an explanation */
  explain?: (key: AttributeKey) => ReactNode;
}) {
  const shown = groups ?? (Object.keys(ATTRIBUTE_GROUPS) as AttributeGroup[]);
  return (
    <div className="attr-grid">
      {shown.map((g) => (
        <div key={g} className="attr-group">
          <h3 className="attr-group-title">{ko.attributes.groups[g]}</h3>
          <dl>
            {ATTRIBUTE_GROUPS[g].filter(k => k !== 'positioning' || !!deltas?.positioning).map((k) => {
              const v = attributes[k];
              const d = deltas?.[k];
              const gained = practice?.[k];
              const mark = marks?.[k];
              const band = ko.attributes.bands[attributeBand(v)];
              return (
                <div key={k} className="attr-row" data-changed={d ? '' : undefined}
                  data-mark={mark === undefined ? undefined : mark ? 'core' : 'helps'} data-explained={explain ? '' : undefined}>
                  <dt>{explain ? <Tooltip className="attr-tip" content={explain(k)}>{ko.attributes[k]}</Tooltip> : ko.attributes[k]}</dt>
                  {mark !== undefined && <dd className="attr-marked"><StatusMark core={mark} /></dd>}
                  {gained && <dd className="attr-practice num">
                    <span className="sr-only">{ko.character.practice} </span>{ko.character.practiceGain(gained)}
                  </dd>}
                  <dd className="num" data-band={attributeBand(v)} title={explain ? undefined : band}>
                    {v}
                    {d ? <span className="attr-delta">+{d}</span> : null}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}
