import { Shield, ShieldAlert, ShieldCheck, ShieldQuestion, Skull } from 'lucide-react';
import { ko, type RiskLevel } from '@aincrad/shared';

const ICONS = { safeZone: ShieldCheck, low: Shield, uncertain: ShieldQuestion, high: ShieldAlert, immediate: Skull } as const;

/** Five-level risk indicator. Always color + icon + text. Green appears only for a verified safe zone. */
export function RiskBadge({ level }: { level: RiskLevel }) {
  const Icon = ICONS[level];
  return (
    <span className="risk" data-level={level}>
      <Icon aria-hidden="true" strokeWidth={1.75} />
      {ko.risk[level]}
    </span>
  );
}
