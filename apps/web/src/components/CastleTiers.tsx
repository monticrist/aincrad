const windows = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Engraved line drawing of Aincrad's stacked tiers. Decorative; original artwork. */
export function CastleTiers() {
  const tiers = Array.from({ length: 11 }, (_, i) => i);
  return (
    <svg className="castle" viewBox="0 0 400 420" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1">
        {tiers.map((i) => {
          const y = 40 + i * 32;
          const half = 40 + i * 14;
          const inset = 6 + i * 0.6;
          return (
            <g key={i} opacity={0.35 + i * 0.05}>
              <path d={`M${200 - half} ${y + 22} L${200 - half + inset} ${y} L${200 + half - inset} ${y} L${200 + half} ${y + 22} Z`} />
              {windows(Math.max(2, Math.floor(half / 18))).map((k, _i, arr) => {
                const x = 200 - half + inset + ((2 * half - 2 * inset) / (arr.length + 1)) * (k + 1);
                return <path key={k} d={`M${x} ${y + 6} v10`} />;
              })}
            </g>
          );
        })}
        <path d="M200 8 V40" />
        <path d="M60 404 C140 396, 260 396, 340 404" strokeDasharray="2 6" />
      </g>
    </svg>
  );
}
