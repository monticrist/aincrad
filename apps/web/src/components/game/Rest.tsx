import { BedSingle, CookingPot, Fish, Hourglass, Tent, Users, Utensils, type LucideIcon } from 'lucide-react';
import { ko, restLine, type ActivityView, type CampReportView, type CampView, type CharacterView, type CountView, type HuntingPolicy } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { breaksAt, calmLine, restForecast, restHp, restsBelow, strainPercent } from '@aincrad/game-engine/public';
import { recovery } from '../../lib/policy.ts';
import { StatusLine } from '../ui/StatusLine.tsx';
import { ChoiceRow, Now, Why } from './CombatDoctrine.tsx';
import { Threshold } from './HuntingSafetyPolicy.tsx';

/** Resting and camp breaks (A48): the settings, the state while it happens, and what it came to. */
const R = ko.hunting.rest, REST = BALANCE.hunting.rest, PSY = BALANCE.psyche;
type PartKey = 'hunting' | 'settling' | 'resting';

/** One whole in parts: a thin bar, and under it every part by name and number. Preparing is hatched: time that heals nothing. */
function Shares({ parts }: { parts: { k: PartKey; n: number; text: string }[] }) {
  return (
    <div className="shares">
      <div className="shares-bar" aria-hidden="true">{parts.map((p) => p.n > 0 && <span key={p.k} data-k={p.k} style={{ flexGrow: p.n }} />)}</div>
      <ul className="shares-key num">{parts.map((p) => <li key={p.k}><i data-k={p.k} aria-hidden="true" />{p.text}</li>)}</ul>
    </div>
  );
}

/** What the chosen line makes of a hunt, in a sentence. */
const band = (line: number) => (line <= 0 ? R.bandNone(BALANCE.hunting.field.forcedRest * 100)
  : R.band[line <= 45 ? 'low' : line <= 65 ? 'mid' : line <= 85 ? 'high' : 'top']);
const LINES: readonly (number | null)[] = PSY.camp.lines;

/**
 * When to rest, what one rest takes, where to recover from a wound, and the stress line for a camp break. The bar moves with
 * the slider: getting ready costs the same however little there is to heal, so a high line spends the hunt on it.
 */
export function RestPolicy({ c, policy, onChange, potions, disabled }: {
  c: CharacterView; policy: HuntingPolicy; onChange: (p: HuntingPolicy) => void; potions: number; disabled?: boolean;
}) {
  const own = restLine(policy), line = restsBelow(policy, potions), camp = breaksAt(policy);
  const cost = line > 0 ? restForecast(line, ...recovery(c)) : null;
  const all = cost ? cost.settling + cost.resting : 0;
  const where = policy.recoverIn ?? 'field';
  const camps = [...new Set([...LINES, camp, null])].map(String);
  return (
    <fieldset className="policy-fields" disabled={disabled}>
      <legend className="sr-only">{R.title}</legend>
      <div className="policy-row">
        <Threshold label={R.start} value={own} text={own > 0 ? R.at(own) : R.never} disabled={disabled}
          onChange={(restAt) => onChange({ ...policy, restAt, rest: undefined })} />
        {line > own && <StatusLine>{potions === 0 && line === policy.potionAt ? R.instead.potion(line) : R.instead.disengage(line)}</StatusLine>}
        {cost && <div className="rest-cost">
          <p className="hp-label"><span>{R.once(line, cost.to)}</span><strong className="num">{R.seconds(all)}</strong></p>
          <Shares parts={(['settling', 'resting'] as const).map((k) => ({ k, n: cost[k], text: `${R.parts[k]} ${R.seconds(cost[k])}` }))} />
          <p className="num">{R.price(Math.round(all / (cost.to - line) * 10))}</p>
        </div>}
        <Now>{band(line)}</Now>
      </div>
      <div className="policy-row">
        <ChoiceRow label={R.where} options={['field', 'town'] as const} labels={R.whereOpts} value={where} disabled={disabled}
          onChange={(recoverIn) => onChange({ ...policy, recoverIn })} />
        <Now>{R.whereHint[where]}</Now>
      </div>
      <div className="policy-row">
        <ChoiceRow label={R.camp} options={camps} labels={Object.fromEntries(camps.map((k) => [k, R.campAt(k === 'null' ? null : Number(k))]))}
          value={String(camp)} disabled={disabled} onChange={(k) => onChange({ ...policy, breakAt: k === 'null' ? null : Number(k) })} />
        <Now>{camp === null ? R.campNever(PSY.limit, PSY.npcRestAbove, strainPercent(PSY.limit)) : R.campHint(camp, calmLine(camp), strainPercent(camp))}</Now>
      </div>
      <Why label={R.whyLabel}>
        <ul className="tac-explain-list">
          {R.why(R.seconds(REST.setup * BALANCE.hunting.boutSeconds), String(REST.regenMult), REST.until, Math.round(PSY.camp.watch * 100),
            [...LINES.filter((s) => s !== null), PSY.limit].map((s) => R.weakerAt(s, strainPercent(s))).join(', ')).map((l) => <li key={l}>{l}</li>)}
        </ul>
      </Why>
    </fieldset>
  );
}

/** The rest that is going on: what for, since when, until when, and what is done meanwhile. Not to be mistaken for a fight. */
export function CampStatus({ camp, policy, hp, companions, glance }: { camp: CampView; policy: HuntingPolicy | null; hp: number; companions: ActivityView['companions']; /** under a title that names it already */ glance?: boolean }) {
  const Icon = camp.settling ? Hourglass : camp.reason === 'stress' ? Tent : BedSingle;
  // the average is worth a word where the rest waits for the others
  const party = Math.round(restHp(hp, companions.map((m) => m.hp / m.maxHp)));
  const doing: [LucideIcon, string][] = [
    ...(party < Math.round(hp * 100) ? [[Users, R.partyHp(party)] as [LucideIcon, string]] : []),
    ...(camp.cookingKo ? [[CookingPot, R.doing.cooking(camp.cookingKo)] as [LucideIcon, string]] : []),
    ...(camp.fishing ? [[Fish, R.doing.fishing] as [LucideIcon, string]] : []),
    ...(camp.fed ? [[Utensils, R.doing.fed] as [LucideIcon, string]] : []),
  ];
  return (
    <div className="camp" data-settling={camp.settling ? '' : undefined}>
      {!glance && (
        <p className="camp-head">
          <Icon aria-hidden="true" strokeWidth={1.75} />
          <strong>{R.heading[camp.settling ? 'settling' : camp.reason]}</strong>
          <span className="faint num">{R.since(camp.minutes)}</span>
        </p>
      )}
      <p>{camp.settling ? R.goal.settling
        : camp.reason === 'stress' ? R.goal.stress(calmLine((policy && breaksAt(policy)) ?? PSY.limit), REST.until) : R.goal.hp(REST.until, companions.length > 0)}</p>
      {doing.length > 0 && <ul className="camp-doing">{doing.map(([I, text]) => <li key={text}><I aria-hidden="true" strokeWidth={1.75} />{text}</li>)}</ul>}
    </div>
  );
}

const names = (xs: CountView[]) => xs.map((x) => `${x.nameKo} ${x.count}`).join(' · ');
/** a rest line worth lowering: at least this share of a hunt this long went into getting ready */
const DEAR = { minutes: 30, percent: 25, line: 80 };

/** How the time on the ground was spent, and what the rests came to. Says so when getting ready eats up the hunt. */
export function RestReport({ r, policy }: { r: CampReportView; policy: HuntingPolicy | null }) {
  const { minutes: m } = r, all = m.hunting + m.settling + m.resting, P = R.report;
  if (!all || !(r.rests + r.breaks)) return null;
  const pct = (k: PartKey) => Math.round(m[k] / all * 100);
  const dear = all >= DEAR.minutes && pct('settling') >= DEAR.percent && !!policy && restLine(policy) >= DEAR.line;
  return (
    <div className="rest-report">
      <p className="hp-label"><strong>{P.title}</strong><span className="num">{P.counts(r.rests, r.breaks, r.found)}</span></p>
      <Shares parts={(['hunting', 'settling', 'resting'] as const).map((k) => ({ k, n: m[k], text: P.part(P.parts[k], pct(k)) }))} />
      {dear && <StatusLine>{P.dear(pct('settling'))}</StatusLine>}
      {r.ringsSlipped > 0 && <p className="hreport-loot num">{P.rings(r.ringsSlipped)}</p>}
      {r.eaten.length > 0 && <p className="hreport-loot"><span className="faint">{P.ate}</span> {names(r.eaten)}</p>}
      {r.caught.length > 0 && <p className="hreport-loot"><span className="faint">{P.caught}</span> {names(r.caught)}</p>}
    </div>
  );
}
