import { useEffect, useRef, type ReactNode } from 'react';
import { OctagonAlert } from 'lucide-react';
import { Button } from './Button.tsx';

/**
 * Modal confirmation for irreversible or lethal actions only. Native <dialog>: focus trap, Esc to cancel.
 * The safe choice (cancel) receives initial focus.
 */
export function ConfirmDialog({
  open, title, children, confirmLabel, cancelLabel, onConfirm, onCancel, busy,
}: {
  open: boolean; title: string; children: ReactNode; confirmLabel: string; cancelLabel: string;
  onConfirm: () => void; onCancel: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="confirm" aria-labelledby="confirm-title" onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <div className="confirm-head">
        <OctagonAlert aria-hidden="true" strokeWidth={1.75} />
        <h2 id="confirm-title">{title}</h2>
      </div>
      <div className="confirm-body">{children}</div>
      <div className="confirm-actions">
        <Button onClick={onCancel} autoFocus>{cancelLabel}</Button>
        <Button kind="danger" onClick={onConfirm} busy={busy}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}
