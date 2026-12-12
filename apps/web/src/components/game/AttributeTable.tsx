import { ATTRIBUTE_GROUPS, ko, type AttributeGroup, type AttributeKey, type Attributes } from '@aincrad/shared';
import { attributeBand } from '@aincrad/game-engine';

/** Football-Manager-style attribute table: one column per group, values coloured by band (not by semantic status). */
export function AttributeTable({ attributes, deltas, groups }: {
  attributes: Attributes;
  deltas?: Partial<Record<AttributeKey, number>>;
  groups?: AttributeGroup[];
}) {
  const shown = groups ?? (Object.keys(ATTRIBUTE_GROUPS) as AttributeGroup[]);
  return (
    <div className="attr-grid">
      {shown.map((g) => (
        <div key={g} className="attr-group">
          <h3 className="attr-group-title">{ko.attributes.groups[g]}</h3>
          <dl>
            {ATTRIBUTE_GROUPS[g].map((k) => {
              const v = attributes[k];
              const d = deltas?.[k];
              return (
                <div key={k} className="attr-row" data-changed={d ? '' : undefined}>
                  <dt>{ko.attributes[k]}</dt>
                  <dd className="num" data-band={attributeBand(v)} title={ko.attributes.bands[attributeBand(v)]}>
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
