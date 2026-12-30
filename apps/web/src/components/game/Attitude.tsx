import { ko, type HuntingPolicy } from '@aincrad/shared';
import { ATTITUDES, attitudeOf, seeksDeath, withAttitude } from '@aincrad/game-engine/public';
import { StatusLine } from '../ui/StatusLine.tsx';
import { ChoiceRow } from './CombatDoctrine.tsx';

const T = ko.hunting.attitude;

/** The word for how somebody goes out, or that it is their own. */
export const attitudeName = (p: HuntingPolicy) => T.names[attitudeOf(p) ?? 'own'];

/** Said wherever settings can be left that nobody came through alone. */
export const AloneAgainstGroups = ({ policy, hunters }: { policy: HuntingPolicy; hunters: number }) =>
  (seeksDeath(policy, hunters) ? <StatusLine tone="danger" role="alert">{T.alone}</StatusLine> : null);

/**
 * The one choice a hunt begins with (A63): how much to risk, and for what. It sets the lines the card lists and nothing else;
 * whoever has set those by hand has none of the three, and is told what choosing one would do.
 */
export function AttitudeChoice({ policy, onChange, hunters, potions, disabled }: {
  policy: HuntingPolicy; onChange: (p: HuntingPolicy) => void; hunters: number; potions: number; disabled?: boolean;
}) {
  const now = attitudeOf(policy);
  return (
    <div className="attitude tac">
      <ChoiceRow label={T.title} sub={now ? undefined : T.names.own} options={ATTITUDES} labels={T.names} value={(now ?? '') as (typeof ATTITUDES)[number]}
        onChange={(id) => onChange(withAttitude(policy, id))} disabled={disabled} />
      <p className="tac-now">{now ? T.does[now] : T.does.own}{now && now !== 'normal' && <> <strong>{T.pays[now][hunters > 1 ? 'party' : 'alone']}</strong></>}</p>
      {policy.chiefs && potions === 0 && policy.potionAt > 0 && <StatusLine tone="caution">{T.noPotions}</StatusLine>}
      <AloneAgainstGroups policy={policy} hunters={hunters} />
    </div>
  );
}
