import type { WeaponType } from '@aincrad/shared';

/** Authored weapon glyphs in a 40px engraved tile, stroke matched to Lucide (1.75). */
export const WEAPON_PATHS: Record<WeaponType, string> = {
  oneHandedSword: 'M27 6 L31 6 L31 10 L15 26 L11 22 Z M10 21 L19 30 M12 28 L8 32',
  rapier: 'M32 5 L33 6 L14 25 L13 24 Z M10 21 Q12 27 19 30 M12 27 L8 31',
  dagger: 'M25 10 L29 10 L29 14 L18 25 L14 21 Z M12 19 L20 27 M15 25 L11 29',
  mace: 'M26 7 a5 5 0 1 1 0.1 0 M23 15 L11 27 M9 25 L13 29 M30 10 L33 9 M27 5 L28 2 M31 15 L34 16',
  spear: 'M33 4 L30 12 L27 9 Z M28 11 L8 31',
  greatsword: 'M5 33L15 23 M8 17L21 30 M11 20L26 5L34 4L33 12L18 27Z',
  scythe: 'M8 34L23 5 M14 6Q32 6 33 29Q26 13 12 10Z',
  battleAxe: 'M6 33L27 5 M18 6L32 20Q26 26 18 24L21 18L14 11Z',
  curvedSword: 'M6 33L13 26Q27 24 33 4Q23 16 10 21L17 29',
  katana: 'M5 33L13 25Q28 14 32 4Q23 13 10 22L16 28',
};

export function WeaponGlyph({ weapon, size = 40 }: { weapon: WeaponType; size?: number }) {
  return (
    <span className="glyph-tile" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 38 38" width={size - 8} height={size - 8} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <path d={WEAPON_PATHS[weapon]} />
      </svg>
    </span>
  );
}
