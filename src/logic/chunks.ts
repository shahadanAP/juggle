// Splitting work into blocks for the full scheduler: 30 to 120 minutes each, on a 30-minute grid.
export const GRID_MIN = 30;
const EPS = 1e-6;

/** Hours rounded up to the next half hour, as minutes. */
export function gridMinutes(hours: number): number {
  return Math.max(0, Math.ceil(hours * (60 / GRID_MIN) - EPS)) * GRID_MIN;
}

/** Full blocks of `chunkMin` minutes, then one shorter block for what is left. */
export function chunkSizes(totalMin: number, chunkMin: number): number[] {
  const sizes = Array.from({ length: Math.floor(totalMin / chunkMin) }, () => chunkMin);
  const rest = totalMin - sizes.length * chunkMin;
  return rest > 0 ? [...sizes, rest] : sizes;
}
