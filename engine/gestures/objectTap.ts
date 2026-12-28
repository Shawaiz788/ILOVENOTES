import type { CanvasObject } from '../../data/models/types';

// The last painted object is the first one a tap should reach.
export function objectAtPoint(
  objs: readonly CanvasObject[],
  localX: number,
  localY: number,
): CanvasObject | null {
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i]!;
    if (
      o.type !== 'image' &&
      o.type !== 'table' &&
      o.type !== 'shape' &&
      o.type !== 'sticker'
    ) {
      continue;
    }
    const t = o.transform;
    if (
      localX >= t.x - 6 &&
      localX <= t.x + t.width + 6 &&
      localY >= t.y - 6 &&
      localY <= t.y + t.height + 6
    ) {
      return o;
    }
  }
  return null;
}
