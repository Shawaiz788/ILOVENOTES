import type { StrokePoint } from '../../data/models/types';
import {
  computeStrokeBBox,
  snapToStraightLine,
  type HoldSnapResult,
  type Point2D,
} from './smoothing';

export type LassoMode = 'freehand' | 'rectangle' | 'square';

export function boxLasso(start: Point2D, end: Point2D, square = false): Point2D[] {
  if (square) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const side = Math.min(Math.abs(dx), Math.abs(dy));
    end = { x: start.x + Math.sign(dx) * side, y: start.y + Math.sign(dy) * side };
  }
  return [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }, start];
}

export type HeldShape = HoldSnapResult & { pointer: Point2D };

export function resizeHeldShape(
  shape: HeldShape,
  pointer: Point2D,
  page: { width: number; height: number },
): StrokePoint[] {
  const { points } = shape;
  if (shape.kind === 'line') {
    return snapToStraightLine([points[0]!, { ...points[points.length - 1]!, ...pointer }]);
  }
  // Scale from the original snap, keeping the opposite edges stationary.
  const b = computeStrokeBBox(points);
  function axis(min: number, max: number, down: number, now: number, limit: number) {
    const fromMin = down < (min + max) / 2;
    const fixed = fromMin ? max : min;
    const span = max - min;
    if (span <= 0) return (v: number) => v;
    const next = Math.min(
      fromMin ? fixed : limit - fixed,
      Math.max(Math.min(2, span), span + (now - down) * (fromMin ? -1 : 1)),
    );
    return (v: number) => fixed + ((v - fixed) * next) / span;
  }
  const x = axis(b.minX, b.maxX, shape.pointer.x, pointer.x, page.width);
  const y = axis(b.minY, b.maxY, shape.pointer.y, pointer.y, page.height);
  return points.map((p) => ({ ...p, x: x(p.x), y: y(p.y) }));
}

export interface LaserTrail {
  id: string;
  color: string;
  width: number;
  fadeAfterLift: boolean;
  points: (Point2D & { t: number })[];
  liftedAt: number | null;
}

export function visibleLaserTrails(
  trails: LaserTrail[],
  now: number,
  duration: number,
): LaserTrail[] {
  const kept: LaserTrail[] = [];
  for (const trail of trails) {
    if (trail.liftedAt !== null) {
      if (now - trail.liftedAt < duration) kept.push(trail);
    } else if (trail.fadeAfterLift) {
      kept.push(trail);
    } else {
      // Keep the active tip when the pen pauses, so it can resume the same trail.
      const points = trail.points.filter(
        (p, i) => i === trail.points.length - 1 || now - p.t <= duration * 1.15,
      );
      kept.push({ ...trail, points });
    }
  }
  return kept;
}
