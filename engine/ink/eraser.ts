/**
 * Eraser algorithms for "I Love Notes":
 * 1. Stroke Eraser: fast O(1) bbox rejection + exact segment hit-testing to remove
 *    intersected strokes, with optional "highlighterOnly" filter.
 * 2. Precision (Pixel-style) Eraser: splits strokes cleanly at erased segments so
 *    partial erasures stay 100% crisp vector ink (ideal for infinite zoom & vector PDF export).
 */

import type { Stroke, StrokePoint } from '../../data/models/types';
import {
  computeStrokeBBox,
  distanceBetween,
  perpendicularDistance,
  type Point2D,
} from './smoothing';

export interface EraserOptions {
  radius: number;
  highlighterOnly: boolean;
}

export interface StrokeEraseResult {
  remaining: Stroke[];
  removedIds: string[];
  changed: boolean;
}

export interface PrecisionEraseResult {
  nextStrokes: Stroke[];
  removedIds: string[];
  addedStrokes: Stroke[];
  changed: boolean;
}

function bboxIntersectsSegment(stroke: Stroke, a: Point2D, b: Point2D, radius: number): boolean {
  const segMinX = Math.min(a.x, b.x) - radius;
  const segMaxX = Math.max(a.x, b.x) + radius;
  const segMinY = Math.min(a.y, b.y) - radius;
  const segMaxY = Math.max(a.y, b.y) + radius;

  return !(
    stroke.bbox.maxX < segMinX ||
    stroke.bbox.minX > segMaxX ||
    stroke.bbox.maxY < segMinY ||
    stroke.bbox.minY > segMaxY
  );
}

/** Minimum distance between two line segments AB and CD */
function segmentToSegmentDistance(a: Point2D, b: Point2D, c: Point2D, d: Point2D): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    perpendicularDistance(a, c, d),
    perpendicularDistance(b, c, d),
    perpendicularDistance(c, a, b),
    perpendicularDistance(d, a, b),
  );
}

function ccw(a: Point2D, b: Point2D, c: Point2D): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

export function doesEraserSegmentHitStroke(
  stroke: Stroke,
  a: Point2D,
  b: Point2D,
  radius: number,
): boolean {
  const hitThreshold = radius + stroke.width * 0.5;
  if (!bboxIntersectsSegment(stroke, a, b, hitThreshold)) {
    return false;
  }

  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return perpendicularDistance(pts[0]!, a, b) <= hitThreshold;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const c = pts[i]!;
    const d = pts[i + 1]!;
    if (
      Math.max(c.x, d.x) < Math.min(a.x, b.x) - hitThreshold ||
      Math.min(c.x, d.x) > Math.max(a.x, b.x) + hitThreshold ||
      Math.max(c.y, d.y) < Math.min(a.y, b.y) - hitThreshold ||
      Math.min(c.y, d.y) > Math.max(a.y, b.y) + hitThreshold
    )
      continue;
    const dist = segmentToSegmentDistance(a, b, c, d);
    if (dist <= hitThreshold) {
      return true;
    }
  }

  return false;
}

/**
 * Stroke Eraser: removes entire strokes touched by the eraser sweep [a -> b].
 */
export function applyStrokeEraser(
  strokes: Stroke[],
  a: Point2D,
  b: Point2D,
  options: EraserOptions,
): StrokeEraseResult {
  let remaining: Stroke[] | undefined;
  const removedIds: string[] = [];

  for (let i = 0; i < strokes.length; i++) {
    const stroke = strokes[i]!;
    const eligible = !options.highlighterOnly || stroke.tool === 'highlighter';

    if (eligible && doesEraserSegmentHitStroke(stroke, a, b, options.radius)) {
      remaining ??= strokes.slice(0, i);
      removedIds.push(stroke.id);
    } else {
      remaining?.push(stroke);
    }
  }

  return {
    remaining: remaining ?? strokes,
    removedIds,
    changed: removedIds.length > 0,
  };
}

/**
 * Precision (Pixel-style) Eraser: splits any hit stroke into clean vector sub-strokes
 * by removing points inside the eraser sweep radius.
 */
export function applyPrecisionEraser(
  strokes: Stroke[],
  a: Point2D,
  b: Point2D,
  options: EraserOptions,
  idGenerator: () => string,
): PrecisionEraseResult {
  let nextStrokes: Stroke[] | undefined;
  const removedIds: string[] = [];
  const addedStrokes: Stroke[] = [];

  for (let i = 0; i < strokes.length; i++) {
    const stroke = strokes[i]!;
    const eligible = !options.highlighterOnly || stroke.tool === 'highlighter';

    if (!eligible || !doesEraserSegmentHitStroke(stroke, a, b, options.radius)) {
      nextStrokes?.push(stroke);
      continue;
    }

    // Subdivide long segments slightly so precision erasing works cleanly even on straight/simplified strokes
    const densified = densifyStrokePoints(stroke.points, Math.max(options.radius * 0.6, 0.75));
    const eraseThreshold = options.radius + stroke.width * 0.35;

    let removedPoint = false;
    const fragments: StrokePoint[][] = [];
    let currentFragment: StrokePoint[] = [];

    for (let j = 0; j < densified.length; j++) {
      const pt = densified[j]!;
      const hit = perpendicularDistance(pt, a, b) <= eraseThreshold;
      if (hit) {
        removedPoint = true;
        if (currentFragment.length >= 2) {
          fragments.push(currentFragment);
        }
        currentFragment = [];
      } else {
        currentFragment.push(pt);
      }
    }
    if (currentFragment.length >= 2) {
      fragments.push(currentFragment);
    }

    if (!removedPoint) {
      nextStrokes?.push(stroke);
      continue;
    }
    nextStrokes ??= strokes.slice(0, i);
    removedIds.push(stroke.id);
    for (const fragment of fragments) {
      const subStroke: Stroke = {
        ...stroke,
        id: idGenerator(),
        points: fragment,
        bbox: computeStrokeBBox(fragment, stroke.width),
        isStraight: false,
      };
      nextStrokes.push(subStroke);
      addedStrokes.push(subStroke);
    }
  }

  return {
    nextStrokes: nextStrokes ?? strokes,
    removedIds,
    addedStrokes,
    changed: removedIds.length > 0,
  };
}

function densifyStrokePoints(points: StrokePoint[], maxSegmentLength: number): StrokePoint[] {
  if (points.length <= 1) return points.slice();
  const out: StrokePoint[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const dist = distanceBetween(prev, curr);
    if (dist > maxSegmentLength) {
      const steps = Math.ceil(dist / maxSegmentLength);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push({
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
          pressure: prev.pressure + (curr.pressure - prev.pressure) * t,
          tilt: prev.tilt + (curr.tilt - prev.tilt) * t,
          t: Math.round(prev.t + (curr.t - prev.t) * t),
        });
      }
    }
    out.push(curr);
  }
  return out;
}
