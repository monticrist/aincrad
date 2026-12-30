/** Something known, and the floors it is known of: none where one has only heard of it. */
export interface OnFloors { floors: readonly number[] }

/** Of no floor one knows of: what a list by floors shows last, under a name of its own. */
export const NO_FLOOR = 0;

export const onFloor = (x: OnFloors, floor: number) => (floor === NO_FLOOR ? x.floors.length === 0 : x.floors.includes(floor));

/** The floors there is something to show of, lowest first. */
export const floorsOf = (xs: readonly OnFloors[]) =>
  [...new Set(xs.flatMap((x) => (x.floors.length ? x.floors : [NO_FLOOR])))].sort((a, b) => (a || Infinity) - (b || Infinity));

/**
 * Which floor a list shows: the chosen one, else where one stands, else the lowest there is. Whatever is open in the list is on
 * it (`open`), so a link to an entry finds it on any floor.
 */
export function floorShown(floors: readonly number[], chosen: number | undefined, here: number | undefined, open?: OnFloors): number {
  const fits = (f: number | undefined): f is number => f !== undefined && (open ? onFloor(open, f) : floors.includes(f));
  return [chosen, here, ...(open ? open.floors : floors)].find(fits) ?? NO_FLOOR;
}
