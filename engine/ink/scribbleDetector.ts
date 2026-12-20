/**
 * Cursive-safe Scribble-to-Erase gesture detector for "I Love Notes".
 *
 * Key distinction between joined cursive handwriting and an intentional scratch-out:
 * - Cursive writing advances steadily along its writing axis (e.g. left-to-right),
 *   so forward progress vastly exceeds backward travel along the principal axis
 *   (bidirectional ratio ~0.05–0.28).
 * - An intentional scribble oscillates aggressively back-and-forth OVER THE SAME AREA:
 *   >= 4 sharp reversals (>= 122 degrees), high path density (>= 3.1x bbox span),
 *   strong bidirectional symmetry (>= 0.48 along the stroke's dominant axis), AND
 *   multiple crossings over existing ink strokes.
 */

import type { Stroke, StrokePoint } from '../../data/models/types';
import { doesEraserSegmentHitStroke } from './eraser';
import { computeStrokeBBox, distanceBetween, type Point2D } from './smoothing';

export interface ScribbleDetectionResult {
  isScribble: boolean;
  erasedStrokeIds: string[];
}

function resamplePoints(points: Point2D[], step: number): Point2D[] {
  if (points.length <= 1) return points.slice();
  const out: Point2D[] = [points[0]!];
  let acc = 0;
  let prev = points[0]!;

  for (let i = 1; i < points.length; i++) {
    const curr = points[i]!;
    let dist = distanceBetween(prev, curr);
    while (acc + dist >= step) {
      const ratio = (step - acc) / (dist || 1);
      const nextPt = {
        x: prev.x + (curr.x - prev.x) * ratio,
        y: prev.y + (curr.y - prev.y) * ratio,
      };
      out.push(nextPt);
      prev = nextPt;
      dist = distanceBetween(prev, curr);
      acc = 0;
    }
    acc += dist;
    prev = curr;
  }

  return out;
}

/**
 * Computes the principal axis (eigenvector of max variance) of a point cloud
 * so diagonal, horizontal, and vertical scribbles are all evaluated symmetrically.
 */
function principalAxis(points: Point2D[]): Point2D {
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= points.length;
  my /= points.length;

  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of points) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }

  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function detectScribbleToErase(
  candidatePoints: StrokePoint[],
  existingStrokes: Stroke[],
): ScribbleDetectionResult {
  if (candidatePoints.length < 12 || existingStrokes.length === 0) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  let totalLength = 0;
  for (let i = 1; i < candidatePoints.length; i++) {
    totalLength += distanceBetween(candidatePoints[i - 1]!, candidatePoints[i]!);
  }

  const bbox = computeStrokeBBox(candidatePoints, 0);
  const bw = Math.max(bbox.maxX - bbox.minX, 1);
  const bh = Math.max(bbox.maxY - bbox.minY, 1);
  const maxDim = Math.max(bw, bh);

  if (totalLength < 95 || maxDim < 18) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  const density = totalLength / maxDim;
  if (density < 3.1) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  const resampled = resamplePoints(candidatePoints, 8);
  if (resampled.length < 10) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  // 1. Check bidirectional symmetry along the dominant (principal) axis
  const axis = principalAxis(resampled);
  let posProj = 0;
  let negProj = 0;
  let axisFlips = 0;
  let lastSign = 0;
  let runDistance = 0;

  for (let i = 1; i < resampled.length; i++) {
    const dx = resampled[i]!.x - resampled[i - 1]!.x;
    const dy = resampled[i]!.y - resampled[i - 1]!.y;
    const proj = dx * axis.x + dy * axis.y;
    if (proj > 0) posProj += proj;
    else negProj += -proj;

    const sign = proj >= 0 ? 1 : -1;
    if (lastSign === 0) {
      lastSign = sign;
      runDistance = Math.abs(proj);
    } else if (sign === lastSign) {
      runDistance += Math.abs(proj);
    } else {
      if (runDistance >= 10) {
        axisFlips += 1;
        lastSign = sign;
        runDistance = Math.abs(proj);
      } else {
        runDistance += Math.abs(proj);
      }
    }
  }

  const maxSide = Math.max(posProj, negProj, 1);
  const minSide = Math.min(posProj, negProj);
  const symmetry = minSide / maxSide;

  if (symmetry < 0.48 || axisFlips < 4) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  // 2. Confirm >= 4 sharp angular reversals (>= 122 degrees)
  let sharpReversals = 0;
  let prevUx = 0;
  let prevUy = 0;
  let hasPrev = false;

  for (let i = 1; i < resampled.length; i++) {
    const dx = resampled[i]!.x - resampled[i - 1]!.x;
    const dy = resampled[i]!.y - resampled[i - 1]!.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) continue;
    const ux = dx / len;
    const uy = dy / len;

    if (hasPrev) {
      const dot = prevUx * ux + prevUy * uy;
      // cos(122°) ≈ -0.53
      if (dot <= -0.53) {
        sharpReversals += 1;
        prevUx = ux;
        prevUy = uy;
      } else if (dot > 0.72) {
        prevUx = ux;
        prevUy = uy;
      }
    } else {
      prevUx = ux;
      prevUy = uy;
      hasPrev = true;
    }
  }

  if (sharpReversals < 4) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  // 3. Collect existing strokes actually crossed at least twice by the scribble
  const hitIds = new Set<string>();
  const padRadius = 7;

  for (let s = 0; s < existingStrokes.length; s++) {
    const existing = existingStrokes[s]!;
    if (
      existing.bbox.maxX < bbox.minX - padRadius ||
      existing.bbox.minX > bbox.maxX + padRadius ||
      existing.bbox.maxY < bbox.minY - padRadius ||
      existing.bbox.minY > bbox.maxY + padRadius
    ) {
      continue;
    }

    let hitSegments = 0;
    for (let i = 1; i < resampled.length; i++) {
      if (doesEraserSegmentHitStroke(existing, resampled[i - 1]!, resampled[i]!, padRadius)) {
        hitSegments += 1;
        if (hitSegments >= 2) {
          hitIds.add(existing.id);
          break;
        }
      }
    }
  }

  if (hitIds.size === 0) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  return {
    isScribble: true,
    erasedStrokeIds: Array.from(hitIds),
  };
}
