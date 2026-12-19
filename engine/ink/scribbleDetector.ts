/**
 * Scribble-to-Erase gesture detector for "I Love Notes".
 *
 * Detects when a user rapidly scratches back-and-forth over existing ink to erase it:
 * 1. Resamples the candidate stroke at a steady spatial step so speed jitter doesn't cause false reversals.
 * 2. Counts sharp direction reversals (>= 110 degrees).
 * 3. Requires high spatial density (pathLength / maxDimension >= 2.2) so normal cursive writing
 *    (like "mmm" or "www") progressing across the page is NEVER falsely erased!
 * 4. Requires overlapping at least one existing stroke — scratching on blank paper stays ink.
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
      const nx = prev.x + (curr.x - prev.x) * ratio;
      const ny = prev.y + (curr.y - prev.y) * ratio;
      const nextPt = { x: nx, y: ny };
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

export function detectScribbleToErase(
  candidatePoints: StrokePoint[],
  existingStrokes: Stroke[],
): ScribbleDetectionResult {
  if (candidatePoints.length < 8 || existingStrokes.length === 0) {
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

  // Must travel enough distance and be densely scribbled back-and-forth over a bounded area
  if (totalLength < 60 || maxDim < 14) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  const density = totalLength / maxDim;
  if (density < 2.2) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  // Resample to 7pt steps so micro-jitter never registers as a reversal
  const resampled = resamplePoints(candidatePoints, 7);
  if (resampled.length < 6) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  let reversals = 0;
  let prevDirX = 0;
  let prevDirY = 0;
  let hasPrevDir = false;

  for (let i = 1; i < resampled.length; i++) {
    const a = resampled[i - 1]!;
    const b = resampled[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 3) continue;
    const ux = dx / len;
    const uy = dy / len;

    if (hasPrevDir) {
      const dot = prevDirX * ux + prevDirY * uy;
      // cos(110°) ≈ -0.342 — sharp back-and-forth reversal
      if (dot <= -0.34) {
        reversals += 1;
        prevDirX = ux;
        prevDirY = uy;
      } else if (dot > 0.7) {
        // Keep tracking dominant sweep direction smoothly
        prevDirX = ux;
        prevDirY = uy;
      }
    } else {
      prevDirX = ux;
      prevDirY = uy;
      hasPrevDir = true;
    }
  }

  if (reversals < 3) {
    return { isScribble: false, erasedStrokeIds: [] };
  }

  // Collect all existing strokes overlapped by the scribble path
  const hitIds = new Set<string>();
  const padRadius = 8;

  for (let s = 0; s < existingStrokes.length; s++) {
    const existing = existingStrokes[s]!;
    // Fast bbox pre-check
    if (
      existing.bbox.maxX < bbox.minX - padRadius ||
      existing.bbox.minX > bbox.maxX + padRadius ||
      existing.bbox.maxY < bbox.minY - padRadius ||
      existing.bbox.minY > bbox.maxY + padRadius
    ) {
      continue;
    }

    for (let i = 1; i < resampled.length; i++) {
      if (doesEraserSegmentHitStroke(existing, resampled[i - 1]!, resampled[i]!, padRadius)) {
        hitIds.add(existing.id);
        break;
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
