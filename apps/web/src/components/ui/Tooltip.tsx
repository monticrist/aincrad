import { useId, type ReactNode } from 'react';

/** Hover + focus tooltip. Never the only place essential information lives (touch has no hover). */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <span className="tip" aria-describedby={id} tabIndex={0}>
      {children}
      <span role="tooltip" id={id} className="tip-bubble">{content}</span>
    </span>
  );
}
