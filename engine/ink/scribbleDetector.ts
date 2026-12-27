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
 *   contact with existing ink, subject to the selected coverage rule.
 */

import type { Stroke, StrokePoint } from '../../data/models/types';
import { doesEraserSegmentHitStroke } from './eraser';
import {
  computeStrokeBBox,
  distanceBetween,
  perpendicularDistance,
  type Point2D,
} from './smoothing';

export type ScribbleMode = 'majority' | 'touch' | 'radius';

interface ScribbleOptions {
  mode?: ScribbleMode;
  scale?: number;
  width?: number;
  radius?: number;
}

// Weight coverage by actual ink length, independent of the input sample rate.
// Use the original polyline for hit testing so resampling cannot cut corners.
function mostlyCovered(stroke: Stroke, scratch: StrokePoint[], tolerance: number): boolean {
  const near = (pt: Point2D) => {
    for (let i = 1; i < scratch.length; i++) {
      if (perpendicularDistance(pt, scratch[i - 1]!, scratch[i]!) <= tolerance) return true;
    }
    return false;
  };
  let total = 0;
  let covered = 0;
  for (let i = 1; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1]!;
    const b = stroke.points[i]!;
    const length = distanceBetween(a, b);
    total += length;
    const steps = Math.max(1, Math.ceil(length / Math.max(tolerance * 0.6, 0.5)));
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps;
      if (near({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })) {
        covered += length / steps;
      }
    }
  }
  return total === 0 ? near(stroke.points[0]!) : covered >= total * 0.6;
}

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
  { mode = 'majority', scale = 1, width = 2, radius = 5 }: ScribbleOptions = {},
): ScribbleDetectionResult {
  if (candidatePoints.length < 6 || existingStrokes.length === 0) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  let totalLength = 0;
  for (let i = 1; i < candidatePoints.length; i++) {
    totalLength += distanceBetween(candidatePoints[i - 1]!, candidatePoints[i]!);
  }

  // Recognize the same physical gesture even on a magnified page.
  const unit = 1 / Math.max(1, scale);
  const bbox = computeStrokeBBox(candidatePoints, 0);
  const bw = Math.max(bbox.maxX - bbox.minX, 1);
  const bh = Math.max(bbox.maxY - bbox.minY, 1);
  const maxDim = Math.max(bw, bh);

  if (totalLength < 95 * unit || maxDim < 18 * unit) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  const density = totalLength / maxDim;
  if (density < 3.1) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  const resampled = resamplePoints(candidatePoints, 4 * unit);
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
      if (runDistance >= 8 * unit) {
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
    if (len < 2 * unit) continue;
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

  const hitIds = new Set<string>();
  const reach = width / 2 + (mode === 'radius' ? radius / Math.max(scale, 0.01) : 0);
  for (const stroke of existingStrokes) {
    const pad = reach + stroke.width / 2;
    if (
      stroke.bbox.maxX < bbox.minX - pad ||
      stroke.bbox.minX > bbox.maxX + pad ||
      stroke.bbox.maxY < bbox.minY - pad ||
      stroke.bbox.minY > bbox.maxY + pad
    )
      continue;
    for (let i = 1; i < candidatePoints.length; i++) {
      if (!doesEraserSegmentHitStroke(stroke, candidatePoints[i - 1]!, candidatePoints[i]!, reach))
        continue;
      // Require contact first, then allow a small gap between neighboring passes.
      if (mode !== 'majority' || mostlyCovered(stroke, candidatePoints, pad + 1.5 * unit)) {
        hitIds.add(stroke.id);
      }
      break;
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
