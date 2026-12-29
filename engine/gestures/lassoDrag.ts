import type { BoundingBox } from '../../data/models/types';
import type { Point2D } from '../ink/smoothing';

export interface LassoDrag {
  mode: 'move' | 'resize';
  start: Point2D;
  screenScale: number;
  box: BoundingBox;
  page: { width: number; height: number };
}

/** Use the original screen position for every sample, including pointer-up. */
export function lassoTransform(drag: LassoDrag, point: Point2D) {
  const { start, screenScale, box, page } = drag;
  const dx = (point.x - start.x) / screenScale;
  const dy = (point.y - start.y) / screenScale;
  if (Math.hypot(dx, dy) * screenScale < 2) return null;

  if (drag.mode === 'move') {
    // A padded box may already cross a page edge. Never jump on the other axis.
    const x = Math.max(Math.min(0, -box.minX), Math.min(Math.max(0, page.width - box.maxX), dx));
    const y = Math.max(Math.min(0, -box.minY), Math.min(Math.max(0, page.height - box.maxY), dy));
    return x || y ? { dx: x, dy: y, scale: 1 } : null;
  }

  // Project the handle's displacement onto the diagonal, preserving the grab offset.
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const limit = Math.max(1, Math.min(4, (page.width - box.minX) / w, (page.height - box.minY) / h));
  const scale = Math.max(0.25, Math.min(limit, 1 + (dx * w + dy * h) / (w * w + h * h)));
  if (Math.abs(scale - 1) < 0.001) return null;
  return { dx: box.minX * (1 - scale), dy: box.minY * (1 - scale), scale };
}
