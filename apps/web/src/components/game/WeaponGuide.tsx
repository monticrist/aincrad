import { ArrowDown, ArrowUp, Check, Minus } from 'lucide-react';
import { FEATURES, STATUS_DEFINITIONS, ko, type AttributeKey, type Attributes, type FeatureId, type OriginView, type WeaponFitView, type WeaponGuideView } from '@aincrad/shared';
import { BALANCE, WEAPON_SKILLS, basicMixLabel, getSkill } from '@aincrad/game-data/public';
import { Tooltip } from '../ui/Tooltip.tsx';
import { effectLine } from '../../lib/kit.ts';

const C = ko.create;
const AVERAGE = BALANCE.creation.baseAttribute;
const seconds = (ms: number) => (ms / 1000).toFixed(2).replace(/0$/, '');
const TRAITS = Object.keys(C.traits) as (keyof WeaponGuideView['traits'])[];
const STEPS = { none: 0, low: 1, mid: 2, high: 3 } as const;

type Level = 'up' | 'even' | 'down';
const LEVEL_ICON = { up: ArrowUp, even: Minus, down: ArrowDown } as const;
/** a point beside the average is no strength or weakness worth naming */
const levelOf = (v: number): Level => (v > AVERAGE + 1 ? 'up' : v < AVERAGE - 1 ? 'down' : 'even');

function StatusLevel({ value }: { value: number }) {
  const level = levelOf(value);
  const Icon = LEVEL_ICON[level];
  return <span className="status-level" data-level={level}><Icon aria-hidden="true" strokeWidth={1.75} />{C.level[level]}</span>;
}

const helpLines = (key: AttributeKey) => Object.values((C.help as Partial<Record<AttributeKey, Record<string, string>>>)[key] ?? {});

/** The explanation of one status: its value, what it helps, the weapons it suits and what it does with the chosen one. */
export function StatusHelp({ attribute, attributes, fits, chosen }: {
  attribute: AttributeKey; attributes: Attributes; fits: OriginView['recommendations']; chosen?: WeaponFitView;
}) {
  const lines = helpLines(attribute);
  const suited = fits.filter((f) => f.guide.statuses.some((s) => s.key === attribute && s.core)).map((f) => ko.weapons[f.weapon]);
  const here = chosen?.guide.statuses.find((s) => s.key === attribute);
  return (
    <>
      <strong>{ko.attributes[attribute]} {C.against(attributes[attribute], AVERAGE)}</strong>
      <span className="tip-list" role="list" aria-label={C.helpTitle}>
        {lines.map((l) => <span key={l} role="listitem">{l}</span>)}
      </span>
      {C.helpNote[attribute] && <span className="tip-note">{C.helpNote[attribute]}</span>}
      <span className="tip-weapons">{suited.length ? `${C.suits}: ${suited.join(', ')}` : C.suitsAll}</span>
      {chosen && here?.swingPct !== undefined && <span className="tip-weapons">{C.swingPer(ko.weapons[chosen.weapon], here.swingPct)}</span>}
    </>
  );
}

/** Server-provided reasons rendered as Korean sentences; the client adds no judgement of its own. */
function reasonText(r: WeaponFitView['reasons'][number]): string {
  if (r.kind === 'tempo') return C.tempo(r.pct ?? 0);
  return C.featureReason(FEATURES[r.feature!].name, C.trait[r.trait!][r.sign === 1 ? 0 : 1], r.sign === 1);
}

/** The chosen weapon: how it fights, the statuses it leans on beside the character's own, the dispositions that like it. */
export function WeaponGuide({ fit, attributes, features }: { fit: WeaponFitView; attributes: Attributes; features: readonly FeatureId[] }) {
  const { weapon: w, guide, early } = fit;
  const core = guide.statuses.filter((s) => s.core);
  const count = (l: Level) => core.filter((s) => levelOf(attributes[s.key]) === l).length;
  const skill = getSkill(WEAPON_SKILLS[w].id)?.swordSkills.find((s) => s.id === early.skillId);
  // The delay a technique names does nothing under the present rules (it rocks the enemy by its impact): not promised here.
  const effect = skill && skill.effect.kind !== 'stagger' ? effectLine(skill.effect) : undefined;
  return (
    <section className="weapon-guide" aria-labelledby="weapon-guide-title">
      <header>
        {/* the tab above it already says so */}
        <h3 id="weapon-guide-title" className="sr-only">{C.fight(ko.weapons[w])}</h3>
        <p>{ko.weaponBlurb[w]}</p>
        <Tooltip className="fit-band fit-why" content={
          <>
            <strong>{C.mechanical} {C.bands[fit.mechanical.band]} · {C.behavioural} {C.bands[fit.behavioural.band]}</strong>
            {fit.reasons.length ? fit.reasons.map((r, i) => <span key={i}>{reasonText(r)}</span>) : <span>{C.noReason}</span>}
          </>
        }>{C.fit(C.bands[fit.band])}</Tooltip>
      </header>
      <div className="guide-core">
        <h4>{C.coreOf} <span className="muted">{C.verdict(count('up'), count('even'), count('down'))}</span></h4>
        <ul>
          {core.map((s) => (
            <li key={s.key} data-level={levelOf(attributes[s.key])}>
              <Tooltip content={<><strong>{ko.attributes[s.key]} {C.against(attributes[s.key], AVERAGE)}</strong>{s.by.map((b) => <span key={b}>{C.lever[b]}</span>)}</>}>
                <span>{ko.attributes[s.key]}</span> <b className="num">{attributes[s.key]}</b> <StatusLevel value={attributes[s.key]} />
              </Tooltip>
            </li>
          ))}
        </ul>
      </div>
      <dl className="guide-traits">
        {TRAITS.map((t) => (
          <div key={t}>
            <dt><Tooltip content={C.traits[t][1]}>{C.traits[t][0]}</Tooltip></dt>
            <dd>
              <span className="guide-pips" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-on={n <= STEPS[guide.traits[t]] ? '' : undefined} />)}</span>
              {C.grades[t][guide.traits[t]]}
            </dd>
          </div>
        ))}
      </dl>
      <p className="guide-liked">
        <span className="muted">{C.likedBy}</span>{' '}
        {guide.features.length === 0 ? C.likedByNone : guide.features.map((f) => (
          <span key={f} className="guide-feature" data-mine={features.includes(f) ? '' : undefined}>
            {features.includes(f) && <Check aria-hidden="true" strokeWidth={1.75} />}{FEATURES[f].name}{features.includes(f) && ` (${C.mine})`}
          </span>
        ))}
      </p>
      <p className="faint">
        {basicMixLabel(w)}<br />
        {C.early(seconds(early.intervalMs), seconds(early.skillMs), early.atk)}
        {skill && <><br />{C.firstSkill(skill.nameKo, effect)}</>}
      </p>
    </section>
  );
}

/** Strengths or weaknesses: each with its value and the first thing it does, so that the name means something to whoever is new. */
export function StatusSummary({ ids, attributes }: { ids: OriginView['strengths']; attributes: Attributes }) {
  return (
    <ul className="origin-sw">
      {ids.map((s) => {
        const { name, source } = STATUS_DEFINITIONS[s];
        const key = source.kind === 'attribute' ? source.key : null;
        return (
          <li key={s}>
            <span>{name}</span> <b className="num">{key && attributes[key]}</b> <span className="muted">{key && helpLines(key)[0]}</span>
          </li>
        );
      })}
    </ul>
  );
}
