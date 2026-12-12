import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 'sm' | 'md';
  icon?: ReactNode;
  busy?: boolean;
  /** When set, the button is disabled and the reason is shown — never a silent disabled control. */
  disabledReason?: string | null;
}

export function Button({ kind = 'secondary', size = 'md', icon, busy, disabledReason, children, disabled, ...rest }: ButtonProps) {
  const isDisabled = Boolean(disabled || disabledReason || busy);
  const btn = (
    <button
      type="button"
      className="btn"
      data-kind={kind}
      data-size={size}
      data-busy={busy ? '' : undefined}
      disabled={isDisabled}
      aria-busy={busy || undefined}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
  if (!disabledReason) return btn;
  return (
    <span style={{ display: 'inline-grid', gap: 4 }}>
      {btn}
      <span className="btn-reason">{disabledReason}</span>
    </span>
  );
}
