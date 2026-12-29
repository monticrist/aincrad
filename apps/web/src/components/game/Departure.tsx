import { Link } from 'react-router';
import { ko, type CharacterView, type HuntingAreaView, type HuntingPolicy } from '@aincrad/shared';
import { breaksAt, repairLine, restsBelow } from '@aincrad/game-engine/public';
import { walkMinutes } from '../../lib/format.ts';
import { hpMarks, sparesOf } from '../../lib/policy.ts';
import { Plate } from '../ui/Plate.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { HealthBar } from './HealthBar.tsx';
import { settingId } from './HuntSettings.tsx';
import { StressMeter } from './StressMeter.tsx';

const H = ko.hunting, R = H.rest;

/** The ground one is about to set out for, right above the button that does it. */
export function Target({ area }: { area: HuntingAreaView }) {
  return (
    <div className="hunt-goal">
      <p className="hunt-target"><span>{area.nameKo}</span><RiskBadge level={area.risk} /></p>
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
  mates: { id: string; name: string; kind: string }[]; forecast: string | null; unslotted: boolean;
}) {
  const weapon = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const spares = policy.spareWeapons === false ? 0 : sparesOf(c);
  const hired = mates.some((m) => m.kind === 'npc');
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
      {weapon && unslotted && <StatusLine tone="caution">{H.weaponUnslotted} <Link to="/skills">{ko.nav.skills}</Link></StatusLine>}
      {potions === 0 && <StatusLine tone="caution">{H.noPotions(policy.potionAt)} <Link to="/inventory#shop">{ko.inventory.shop(c.town.nameKo)}</Link></StatusLine>}
      <div className="departure-party">
        <p><strong>{[c.name, ...mates.map((m) => m.name)].join(' · ')}</strong> <Link to="/party">{ko.nav.party}</Link></p>
        {forecast && <p className="num">{forecast}</p>}
        <p className="muted">{hired ? H.groupWarning : H.soloWarning}</p>
      </div>
    </Plate>
  );
}

/** The same limits in one line, for where the card itself is a scroll away. */
export const LimitsLine = ({ policy, potions }: { policy: HuntingPolicy; potions: number }) => (
  <p className="hunt-limits faint num">{ko.doctrine.summary.safetyLine(policy.potionAt, policy.recoverIn === 'town' ? policy.disengageAt : null, policy.retreatAt, policy.crystalAt, repairLine(policy))} · {H.potions(potions)}</p>
);
