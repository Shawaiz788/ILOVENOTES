/**
 * Stroke geometry, corner-preserving smoothing, Hold-to-Smooth / Shape Snapping,
 * pressure/velocity modulation, variable-width outline ribbon generation, and
 * Ramer-Douglas-Peucker simplification for "I Love Notes".
 *
 * Pure TypeScript (no native runtime dependencies) so it can be used identically
 * by the Skia renderer, the vector PDF exporter, and Jest unit tests.
 */

import type { BoundingBox, PenToolType, StrokePoint } from '../../data/models/types';

export interface Point2D {
  x: number;
  y: number;
}

export const TOOL_DEFAULTS: Record<
  PenToolType,
  {
    minWidthFactor: number;
    maxWidthFactor: number;
    opacity: number;
    blendMode: 'srcOver' | 'multiply';
    usesVariableWidth: boolean;
    /** Gentle smoothing factor (keeps tight handwriting loops & cusps sharp!) */
    smoothingStrength: number;
  }
> = {
  fountain: {
    minWidthFactor: 0.55,
    maxWidthFactor: 1.28,
    opacity: 1,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.22,
  },
  ballpoint: {
    minWidthFactor: 0.92,
    maxWidthFactor: 1.04,
    opacity: 1,
    blendMode: 'srcOver',
    usesVariableWidth: false,
    smoothingStrength: 0.18,
  },
  brush: {
    minWidthFactor: 0.35,
    maxWidthFactor: 1.65,
    opacity: 0.96,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.28,
  },
  pencil: {
    minWidthFactor: 0.72,
    maxWidthFactor: 1.12,
    opacity: 0.76,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.14,
  },
  highlighter: {
    minWidthFactor: 1,
    maxWidthFactor: 1,
    opacity: 0.34,
    blendMode: 'multiply',
    usesVariableWidth: false,
    smoothingStrength: 0.25,
  },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function distanceBetween(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function computeStrokeBBox(points: StrokePoint[], padding = 0): BoundingBox {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
  };
}

export function simulatePressureFromVelocity(
  prev: StrokePoint | null,
  curr: { x: number; y: number; t: number },
  lastPressure = 0.55,
): number {
  if (!prev) return 0.55;
  const dt = Math.max(curr.t - prev.t, 1);
  const dist = distanceBetween(prev, curr);
  const velocity = dist / dt;
  const target = clamp(0.84 - velocity * 0.34, 0.28, 0.92);
  return lastPressure * 0.72 + target * 0.28;
}

/**
 * Corner-preserving anti-jitter smoothing.
 * Unlike naive moving averages that shrink loops and trim sharp cusps (e, a, m, n, k),
 * this attenuates smoothing wherever the turn angle is sharp so small handwriting
 * keeps its exact size and crispness!
 */
export function smoothStrokePoints(
  points: StrokePoint[],
  strength = 0.22,
): StrokePoint[] {
  if (points.length <= 2 || strength <= 0) {
    return points.slice();
  }

  const baseAlpha = clamp(strength, 0, 0.65);
  const result: StrokePoint[] = [points[0]!];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;

    // Measure local turn sharpness using normalized dot product
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    let cornerPreserve = 1;
    if (len1 > 0.01 && len2 > 0.01) {
      const dot = clamp((v1x * v2x + v1y * v2y) / (len1 * len2), -1, 1);
      // dot = 1 (straight) -> full gentle smoothing; dot <= 0.35 (sharp corner/loop) -> near-zero shrink!
      cornerPreserve = clamp((dot - 0.15) / 0.85, 0.08, 1);
    }

    const alpha = baseAlpha * cornerPreserve;
    // Heavy center weight (4x) prevents loop shrinkage
    const avgX = (prev.x + curr.x * 4 + next.x) / 6;
    const avgY = (prev.y + curr.y * 4 + next.y) / 6;
    const avgP = (prev.pressure + curr.pressure * 2 + next.pressure) * 0.25;

    result.push({
      x: curr.x * (1 - alpha) + avgX * alpha,
      y: curr.y * (1 - alpha) + avgY * alpha,
      pressure: curr.pressure * (1 - alpha) + avgP * alpha,
      tilt: curr.tilt,
      t: curr.t,
    });
  }

  result.push(points[points.length - 1]!);
  return result;
}

export function interpolateCatmullRom(
  points: StrokePoint[],
  subdivisionsPerSegment = 3,
): StrokePoint[] {
  if (points.length <= 2) {
    return points.slice();
  }

  const out: StrokePoint[] = [];
  const n = points.length;

  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(n - 1, i + 2)]!;

    out.push(p1);

    const segDist = distanceBetween(p1, p2);
    const steps = segDist < 1.5 ? 1 : subdivisionsPerSegment;

    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const pressure = clamp(p1.pressure + (p2.pressure - p1.pressure) * t, 0.05, 1);
      const tilt = p1.tilt + (p2.tilt - p1.tilt) * t;
      const time = Math.round(p1.t + (p2.t - p1.t) * t);

      out.push({ x, y, pressure, tilt, t: time });
    }
  }

  out.push(points[n - 1]!);
  return out;
}

export function buildSmoothCenterlineSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) {
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(first.x + 0.05)} ${fmt(first.y + 0.05)}`;
  }
  if (points.length === 2) {
    const second = points[1]!;
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(second.x)} ${fmt(second.y)}`;
  }

  let d = `M ${fmt(first.x)} ${fmt(first.y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    d += ` Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(midX)} ${fmt(midY)}`;
  }

  const last = points[points.length - 1]!;
  d += ` L ${fmt(last.x)} ${fmt(last.y)}`;
  return d;
}

export function buildVariableWidthOutline(
  rawPoints: StrokePoint[],
  baseWidth: number,
  tool: PenToolType,
): Point2D[] {
  if (rawPoints.length === 0) return [];

  const profile = TOOL_DEFAULTS[tool];
  const radiusFor = (p: StrokePoint, index: number, total: number): number => {
    const pressure = clamp(p.pressure, 0.08, 1);
    const tiltFactor = 1 + Math.min(Math.abs(p.tilt), 1.0) * 0.22;
    let taper = 1;
    if (total >= 5 && (tool === 'fountain' || tool === 'brush')) {
      if (index === 0) taper = 0.82;
      else if (index === total - 1) taper = 0.78;
    }
    const factor =
      profile.minWidthFactor + (profile.maxWidthFactor - profile.minWidthFactor) * pressure;
    return Math.max(0.4, baseWidth * factor * tiltFactor * taper * 0.5);
  };

  if (rawPoints.length === 1) {
    const p = rawPoints[0]!;
    return buildCirclePolygon(p, radiusFor(p, 0, 1), 10);
  }

  const pts: StrokePoint[] = [rawPoints[0]!];
  for (let i = 1; i < rawPoints.length; i++) {
    if (distanceBetween(pts[pts.length - 1]!, rawPoints[i]!) >= 0.25) {
      pts.push(rawPoints[i]!);
    }
  }
  if (pts.length === 1) {
    const p = pts[0]!;
    return buildCirclePolygon(p, radiusFor(p, 0, 1), 10);
  }

  const leftEdge: Point2D[] = [];
  const rightEdge: Point2D[] = [];

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;

    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) {
      // Hairpin turn fallback: use incoming segment vector
      dx = curr.x - prev.x;
      dy = curr.y - prev.y;
      const inLen = Math.hypot(dx, dy) || 1;
      dx /= inLen;
      dy /= inLen;
    } else {
      dx /= len;
      dy /= len;
    }

    const nx = -dy;
    const ny = dx;
    const r = radiusFor(curr, i, pts.length);

    leftEdge.push({ x: curr.x + nx * r, y: curr.y + ny * r });
    rightEdge.push({ x: curr.x - nx * r, y: curr.y - ny * r });
  }

  const lastPt = pts[pts.length - 1]!;
  const prevLast = pts[pts.length - 2]!;
  const endAngle = Math.atan2(lastPt.y - prevLast.y, lastPt.x - prevLast.x);
  const endRadius = radiusFor(lastPt, pts.length - 1, pts.length);
  const endCap = buildArcPoints(lastPt, endRadius, endAngle + Math.PI / 2, endAngle - Math.PI / 2, 4);

  const firstPt = pts[0]!;
  const nextFirst = pts[1]!;
  const startAngle = Math.atan2(nextFirst.y - firstPt.y, nextFirst.x - firstPt.x);
  const startRadius = radiusFor(firstPt, 0, pts.length);
  const startCap = buildArcPoints(
    firstPt,
    startRadius,
    startAngle - Math.PI / 2,
    startAngle + Math.PI / 2,
    4,
  );

  return [...leftEdge, ...endCap, ...rightEdge.reverse(), ...startCap];
}

export function outlineToSvgPath(outline: Point2D[]): string {
  if (outline.length < 3) return '';
  const first = outline[0]!;
  let d = `M ${fmt(first.x)} ${fmt(first.y)}`;

  for (let i = 1; i < outline.length; i++) {
    const curr = outline[i]!;
    const next = outline[(i + 1) % outline.length]!;
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    d += ` Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(midX)} ${fmt(midY)}`;
  }

  d += ' Z';
  return d;
}

export function snapToStraightLine(points: StrokePoint[]): StrokePoint[] {
  if (points.length < 2) return points.slice();
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);

  let snappedEndX = end.x;
  let snappedEndY = end.y;
  if (angleDeg < 6 || angleDeg > 174) {
    snappedEndY = start.y;
  } else if (Math.abs(angleDeg - 90) < 6) {
    snappedEndX = start.x;
  }

  return [
    { ...start },
    {
      ...end,
      x: snappedEndX,
      y: snappedEndY,
    },
  ];
}

export type HoldSnapKind = 'line' | 'ellipse' | 'rectangle' | 'triangle' | 'smoothed_curve';

export interface HoldSnapResult {
  kind: HoldSnapKind;
  points: StrokePoint[];
}

/**
 * Hold-to-Smooth & Shape Snapper:
 * Triggered when the user holds the pen still at the end of a stroke (~450ms).
 * Detects straight lines, circles/ellipses, triangles, and rectangles — otherwise
 * cleanly smooths open arcs!
 */
export function smoothOrSnapHeldStroke(points: StrokePoint[]): HoldSnapResult {
  if (points.length < 3) {
    return { kind: 'line', points: snapToStraightLine(points) };
  }

  const start = points[0]!;
  const end = points[points.length - 1]!;
  let pathLength = 0;
  for (let i = 1; i < points.length; i++) {
    pathLength += distanceBetween(points[i - 1]!, points[i]!);
  }
  const directDist = distanceBetween(start, end);
  const avgPressure =
    points.reduce((acc, p) => acc + p.pressure, 0) / Math.max(points.length, 1);

  // 1. Check for Straight Line
  if (directDist > 16) {
    let maxDev = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = perpendicularDistance(points[i]!, start, end);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev <= Math.max(8, directDist * 0.08) && pathLength <= directDist * 1.18) {
      const snapped = snapToStraightLine(points);
      // Sample intermediate points so variable-width pens render evenly along the snapped line
      const a = snapped[0]!;
      const b = snapped[1]!;
      const linePts: StrokePoint[] = [];
      const segs = 12;
      for (let s = 0; s <= segs; s++) {
        const f = s / segs;
        linePts.push({
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          pressure: avgPressure,
          tilt: 0,
          t: Math.round(a.t + (b.t - a.t) * f),
        });
      }
      return { kind: 'line', points: linePts };
    }
  }

  // 2. Check for Closed Shape (Ellipse/Circle, Triangle, Rectangle)
  const bbox = computeStrokeBBox(points, 0);
  const bw = bbox.maxX - bbox.minX;
  const bh = bbox.maxY - bbox.minY;
  const diag = Math.hypot(bw, bh);
  const isClosed = diag > 24 && directDist <= Math.max(26, diag * 0.28);

  if (isClosed && bw > 12 && bh > 12) {
    const cx = (bbox.minX + bbox.maxX) * 0.5;
    const cy = (bbox.minY + bbox.maxY) * 0.5;
    const rx = bw * 0.5;
    const ry = bh * 0.5;

    // Measure fit error against an ellipse of (cx, cy, rx, ry)
    let ellipseErrSum = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const nx = (p.x - cx) / rx;
      const ny = (p.y - cy) / ry;
      const rNorm = Math.hypot(nx, ny);
      ellipseErrSum += Math.abs(rNorm - 1);
    }
    const meanEllipseErr = ellipseErrSum / points.length;

    // Check simplified polygon corners for Triangle / Rectangle
    const closedCopy = [...points, { ...start }];
    const simplified = simplifyPoints(closedCopy, Math.max(diag * 0.065, 8));
    // Strip duplicate closing vertex for vertex count
    const vertices =
      simplified.length > 2 &&
      distanceBetween(simplified[0]!, simplified[simplified.length - 1]!) < 20
        ? simplified.slice(0, -1)
        : simplified;

    if (vertices.length === 3 && meanEllipseErr > 0.12) {
      return {
        kind: 'triangle',
        points: buildClosedPolygonStroke(vertices, avgPressure),
      };
    }

    if (vertices.length === 4 && meanEllipseErr > 0.14) {
      // Snap to clean axis-aligned rectangle if close to upright, else keep quad
      const rectCorners: Point2D[] = [
        { x: bbox.minX, y: bbox.minY },
        { x: bbox.maxX, y: bbox.minY },
        { x: bbox.maxX, y: bbox.maxY },
        { x: bbox.minX, y: bbox.maxY },
      ];
      return {
        kind: 'rectangle',
        points: buildClosedPolygonStroke(rectCorners, avgPressure),
      };
    }

    if (meanEllipseErr < 0.24) {
      // Snap near-circles into perfect circles
      const aspect = rx / ry;
      const finalRx = aspect > 0.85 && aspect < 1.18 ? (rx + ry) * 0.5 : rx;
      const finalRy = aspect > 0.85 && aspect < 1.18 ? finalRx : ry;
      const steps = 48;
      const ellipsePts: StrokePoint[] = [];
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        ellipsePts.push({
          x: cx + Math.cos(theta) * finalRx,
          y: cy + Math.sin(theta) * finalRy,
          pressure: avgPressure,
          tilt: 0,
          t: i * 8,
        });
      }
      return { kind: 'ellipse', points: ellipsePts };
    }
  }

  // 3. Fallback: gentle multi-pass curve smoothing (for open arcs & deliberate smoothing)
  let smoothed = smoothStrokePoints(points, 0.5);
  smoothed = smoothStrokePoints(smoothed, 0.45);
  smoothed = interpolateCatmullRom(simplifyPoints(smoothed, 1.2), 3);
  return { kind: 'smoothed_curve', points: smoothed };
}

function buildClosedPolygonStroke(corners: Point2D[], pressure: number): StrokePoint[] {
  const out: StrokePoint[] = [];
  const subs = 6;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    for (let s = 0; s < subs; s++) {
      const f = s / subs;
      out.push({
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        pressure,
        tilt: 0,
        t: (i * subs + s) * 10,
      });
    }
  }
  const first = corners[0]!;
  out.push({ x: first.x, y: first.y, pressure, tilt: 0, t: corners.length * subs * 10 });
  return out;
}

export function simplifyPoints(points: StrokePoint[], epsilon = 0.14): StrokePoint[] {
  if (points.length <= 2 || epsilon <= 0) return points.slice();

  let maxDist = 0;
  let maxIndex = 0;
  const start = points[0]!;
  const end = points[points.length - 1]!;

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDistance(points[i]!, start, end);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPoints(points.slice(0, maxIndex + 1), epsilon);
    const right = simplifyPoints(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [start, end];
}

export function perpendicularDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return distanceBetween(p, a);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function buildCirclePolygon(center: Point2D, radius: number, segments: number): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push({
      x: center.x + Math.cos(theta) * radius,
      y: center.y + Math.sin(theta) * radius,
    });
  }
  return pts;
}

function buildArcPoints(
  center: Point2D,
  radius: number,
  startAngle: number,
  endAngle: number,
  steps: number,
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const angle = startAngle + (endAngle - startAngle) * t;
    pts.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    });
  }
  return pts;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0';
}
