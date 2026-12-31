import { Link } from 'react-router';
import { ko, type CharacterView, type HuntingAreaView, type HuntingPolicy, type RiskLevel } from '@aincrad/shared';
import { breaksAt, repairLine, restsBelow } from '@aincrad/game-engine/public';
import { useGame } from '../../api/GameContext.tsx';
import { fmt, walkMinutes } from '../../lib/format.ts';
import { hpMarks, sparesOf } from '../../lib/policy.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Plate } from '../ui/Plate.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { attitudeName } from './Attitude.tsx';
import { HealthBar } from './HealthBar.tsx';
import { settingId } from './HuntSettings.tsx';
import { struckBy } from './Rock.tsx';
import { StressMeter } from './StressMeter.tsx';

const H = ko.hunting, R = H.rest;

/** The ground one is about to set out for, right above the button that does it. */
export function Target({ area, risk }: { area: HuntingAreaView; /** as one goes there */ risk: RiskLevel }) {
  return (
    <div className="hunt-goal">
      <p className="hunt-target"><span>{area.nameKo}</span><RiskBadge level={risk} /></p>
      <p className="muted num">{area.approachBouts ? H.walk.far(walkMinutes(area.approachBouts)) : H.walk.atOnce}</p>
    </div>
  );
}

/** The lines the hunter will act on, as short as they can be said. */
const limits = (p: HuntingPolicy, potions: number) => {
  const rest = restsBelow(p, potions), home = p.recoverIn ?? 'field';
  return [
    [H.potionAt, R.at(p.potionAt)],
    [R.start, rest > 0 ? R.at(rest) : R.never],
    [H.disengageAt[home], R.at(p.disengageAt)],
    [H.retreatAt, R.at(p.retreatAt)],
    [H.crystalAt, p.crystalAt === null ? H.crystalOff : R.at(p.crystalAt)],
    [H.repair.at, H.repair.line(repairLine(p))],
  ] as const;
};

/**
 * What a departure hangs on: who goes, how whole one is, when one drinks, rests, breaks off and flees, what there is to do it
 * with, and what is known to wait there. Death is for good, so nothing on this card folds away.
 */
export function Departure({ c, area, policy, potions, crystals, mates, forecast, unslotted }: {
  c: CharacterView; area: HuntingAreaView | null; policy: HuntingPolicy; potions: number; crystals: number;
  mates: { id: string; name: string; kind: string; share: number | null }[]; forecast: string | null; unslotted: boolean;
}) {
  const weapon = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const spares = policy.spareWeapons === false ? 0 : sparesOf(c);
  const hired = mates.filter((m) => m.kind === 'npc');
  const { data, now } = useGame(), struck = c.activity?.strike ? struckBy(c.activity.strike, c.activity.checkpointAt, now) : 0;
  return (
    <Plate title={H.prepare} id="departure" className="departure" meta={<Link to={`/hunting#${settingId('safety')}`}>{H.change}</Link>}>
      <StatusLine tone="caution">{H.policyNote} {H.death}</StatusLine>
      <div className="vitals">
        <HealthBar hp={c.hp} maxHp={c.maxHp} thresholds={hpMarks(policy, potions)} />
        {c.stress !== undefined && <StressMeter value={c.stress} breakAt={breaksAt(policy)} />}
      </div>
      <dl className="facts num">
        {limits(policy, potions).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        <div><dt>{H.supplies}</dt><dd><Link to="/inventory#shop">{H.potions(potions)} · {H.crystals(crystals)}</Link></dd></div>
        <div><dt>{H.weapon}</dt><dd>{weapon ? <>{weapon.nameKo}{weapon.weapon && <> · <Link to="/equipment">{ko.equipment.durability} {weapon.weapon.durability}/100</Link></>}{spares > 0 && <> · {H.repair.spares(spares)}</>}</> : ko.equipment.none}</dd></div>
        {area && <div><dt>{H.knownMonsters}</dt><dd>{area.knownMonsters.length ? area.knownMonsters.map((m) => m.nameKo).join(', ') : H.noneKnown}</dd></div>}
      </dl>
      {c.activity?.strike && struck > 0 && <StatusLine tone="caution">{ko.rock.hunting(fmt(struck))}</StatusLine>}
      {weapon && unslotted && <StatusLine tone="caution">{H.weaponUnslotted} <Link to="/skills">{ko.nav.skills}</Link></StatusLine>}
      {potions === 0 && <StatusLine tone="caution">{H.noPotions(policy.potionAt)} <Link to="/inventory#shop">{ko.inventory.shop(c.town.nameKo)}</Link></StatusLine>}
      <div className="departure-party">
        <p><strong>{[c.name, ...mates.map((m) => m.name)].join(' · ')}</strong> <Link to="/party">{mates.length ? ko.nav.party : H.soloFind}</Link></p>
        {forecast && <p className="num">{forecast}</p>}
        {hired.length > 0 && <p className="num">{data?.opening?.phase === 'together' ? H.sharesNone : H.shares(hired.length, hired.reduce((sum, m) => sum + (m.share ?? 0), 0))}</p>}
        <p className="muted">{hired.length ? H.groupWarning : H.soloWarning}</p>
        {!mates.length && <p>{H.soloHint}</p>}
      </div>
    </Plate>
  );
}

/** Said once more before a ground that is not known to be safe, where the whole card is not on the page. */
export function ConfirmHunt({ open, areaKo, risk, policy, potions, busy, onCancel, onConfirm }: {
  open: boolean; areaKo: string; risk: RiskLevel; policy: HuntingPolicy; potions: number; busy: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <ConfirmDialog open={open} title={H.confirmTitle} confirmLabel={H.confirmGo} cancelLabel={H.cancel} busy={busy} onCancel={onCancel} onConfirm={onConfirm}>
      <p className="confirm-target"><strong>{areaKo}</strong> <RiskBadge level={risk} /></p>
      <p>{H.confirmBody}</p>
      <ul className="confirm-list">
        <li>{H.attitude.title}: {attitudeName(policy)}</li>
        {limits(policy, potions).map(([name, value]) => <li key={name}>{name}: {value}</li>)}
        <li>{H.supplies}: {H.potions(potions)}</li>
      </ul>
      <p className="confirm-note">{H.policyNote}</p>
    </ConfirmDialog>
  );
}

/** The same limits in one line, for where the card itself is a scroll away. */
export const LimitsLine = ({ policy, potions }: { policy: HuntingPolicy; potions: number }) => (
  <p className="hunt-limits faint num">{ko.doctrine.summary.safetyLine(policy.potionAt, policy.recoverIn === 'town' ? policy.disengageAt : null, policy.retreatAt, policy.crystalAt, repairLine(policy))} · {H.potions(potions)}</p>
);
