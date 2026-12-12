import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, OctagonAlert } from 'lucide-react';

const ICONS = { info: Info, success: CircleCheck, caution: CircleAlert, danger: OctagonAlert } as const;

export function StatusLine({ tone = 'info', children, role }: { tone?: keyof typeof ICONS; children: ReactNode; role?: 'status' | 'alert' }) {
  const Icon = ICONS[tone];
  return (
    <div className="status-line" data-tone={tone} role={role}>
      <Icon aria-hidden="true" strokeWidth={1.75} />
      <div>{children}</div>
    </div>
  );
}
