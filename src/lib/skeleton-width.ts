/**
 * A width between `min` and `max` for the placeholder line at `index`. It looks
 * irregular but is the same on every render, so loading skeletons do not jump.
 */
export function skeletonWidth(index: number, min: number, max: number): number {
  return min + ((index * 37) % 100) * ((max - min) / 100);
}
