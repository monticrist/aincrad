/** Display band for an attribute value (0 weak … 4 exceptional). */
export function attributeBand(value: number): 0 | 1 | 2 | 3 | 4 {
  if (value < 8) return 0;
  if (value < 12) return 1;
  if (value < 18) return 2;
  if (value < 26) return 3;
  return 4;
}
