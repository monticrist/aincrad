import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

/** The one that is open: two explanations at once would cover each other. */
let shut: (() => void) | null = null;
const GAP = 6;
const EDGE = 8;

/**
 * An explanation that opens on hover, on keyboard focus and on a tap. Escape, a tap elsewhere or leaving it closes it; the
 * pointer may move onto it. It stays inside the window, above the trigger or, without room, below it. Still never the only
 * place something essential is said. Text only: nothing in it can be pressed.
 */
export function Tooltip({ content, children, className, label }: {
  content: ReactNode; children: ReactNode; className?: string;
  /** what the trigger is called when its text alone does not say it */
  label?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  /** opened by a press: leaving with the pointer does not close it */
  const pinned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const close = useCallback(() => { clearTimeout(timer.current); pinned.current = false; setOpen(false); }, []);
  const show = useCallback(() => {
    clearTimeout(timer.current);
    if (shut !== close) shut?.();
    shut = close;
    setOpen(true);
  }, [close]);
  useEffect(() => () => { clearTimeout(timer.current); if (shut === close) shut = null; }, [close]);

  const enter = (e: PointerEvent) => { if (e.pointerType !== 'touch') show(); };
  const leave = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || pinned.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(close, 120);
  };

  useLayoutEffect(() => {
    const t = trigger.current, b = bubble.current;
    if (!open || !t || !b) return;
    b.showPopover?.(); // the top layer: no panel cuts it off
    const place = () => {
      const at = t.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
      const view = document.documentElement.clientWidth;
      const above = at.top - GAP - h;
      b.style.left = `${Math.max(EDGE, Math.min(at.left, view - EDGE - w))}px`;
      b.style.top = `${above >= EDGE ? above : Math.max(EDGE, Math.min(at.bottom + GAP, window.innerHeight - EDGE - h))}px`;
    };
    place();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const press = (e: Event) => { if (!t.contains(e.target as Node) && !b.contains(e.target as Node)) close(); };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press);
    };
  }, [open, content, close]);

  return (
    <>
      <button
        ref={trigger} type="button" className={`tip ${className ?? ''}`} aria-label={label} aria-describedby={open ? id : undefined}
        onPointerEnter={enter} onPointerLeave={leave}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) show(); }} onBlur={close}
        onClick={() => { if (pinned.current) close(); else { show(); pinned.current = true; } }}
      >
        {children}
      </button>
      {open && (
        <span ref={bubble} role="tooltip" id={id} className="tip-bubble" popover="manual" onPointerEnter={enter} onPointerLeave={leave}>
          {content}
        </span>
      )}
    </>
  );
}
