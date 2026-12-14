/** Compact, original tiered citadel mark for the entry window. */
export function CastleTiers() {
  return (
    <svg className="castle" viewBox="0 0 80 72" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="40" cy="35" r="29" strokeDasharray="70 21.106" strokeDashoffset="35" />
        <path d="M3 38h12m50 0h12M40 0v13M24 22v12m32-12v12M32 17v11m16-11v11" />
      </g>
      <path fill="currentColor" d="M40 8l5 19H35zM31 29h18l5 6H26zM23 37h34l6 7H17zM16 46h48l4 4H12zM20 52h40L40 66z" />
      <path fill="var(--sun)" d="M40 31l4 9-4 13-4-13zM37 67l3-3 3 3-3 4z" />
    </svg>
  );
}
