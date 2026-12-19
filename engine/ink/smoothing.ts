/**
 * Stroke geometry, Catmull-Rom / quadratic Bezier smoothing, pressure/velocity
 * modulation, variable-width outline ribbon generation, and Ramer-Douglas-Peucker
 * simplification for "I Love Notes".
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
    smoothingStrength: number;
  }
> = {
  fountain: {
    minWidthFactor: 0.45,
    maxWidthFactor: 1.35,
    opacity: 1,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.65,
  },
  ballpoint: {
    minWidthFactor: 0.9,
    maxWidthFactor: 1.05,
    opacity: 1,
    blendMode: 'srcOver',
    usesVariableWidth: false,
    smoothingStrength: 0.5,
  },
  brush: {
    minWidthFactor: 0.25,
    maxWidthFactor: 1.75,
    opacity: 0.96,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.72,
  },
  pencil: {
    minWidthFactor: 0.65,
    maxWidthFactor: 1.15,
    opacity: 0.72,
    blendMode: 'srcOver',
    usesVariableWidth: true,
    smoothingStrength: 0.35,
  },
  highlighter: {
    minWidthFactor: 1,
    maxWidthFactor: 1,
    opacity: 0.36,
    blendMode: 'multiply',
    usesVariableWidth: false,
    smoothingStrength: 0.6,
  },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function distanceBetween(a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

/**
 * Computes the page-space bounding box of a set of stroke points,
 * padded by half the maximum stroke width for accurate culling & hit testing.
 */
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

/**
 * Simulates natural pen pressure on touchscreens (when native stylus pressure is
 * unavailable or constant 0/0.5). Slower deliberate strokes produce slightly thicker
 * ink; faster flicks taper naturally.
 */
export function simulatePressureFromVelocity(
  prev: StrokePoint | null,
  curr: { x: number; y: number; t: number },
  lastPressure = 0.55,
): number {
  if (!prev) return 0.55;
  const dt = Math.max(curr.t - prev.t, 1);
  const dist = distanceBetween(prev, curr);
  const velocity = dist / dt; // page pts per ms
  // Typical writing velocity is ~0.05 to ~1.5 pt/ms
  const target = clamp(0.85 - velocity * 0.38, 0.22, 0.92);
  // Exponential moving average prevents jittery width spikes
  return lastPressure * 0.72 + target * 0.28;
}

/**
 * Applies gentle moving-average smoothing to raw touch/stylus samples while
 * preserving endpoints and interpolating pressure/tilt.
 */
export function smoothStrokePoints(
  points: StrokePoint[],
  strength = 0.55,
): StrokePoint[] {
  if (points.length <= 2 || strength <= 0) {
    return points.slice();
  }

  const alpha = clamp(strength, 0, 0.85);
  const result: StrokePoint[] = [points[0]!];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const avgX = (prev.x + curr.x * 2 + next.x) * 0.25;
    const avgY = (prev.y + curr.y * 2 + next.y) * 0.25;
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

/**
 * Evaluates a Catmull-Rom spline segment between p1 and p2 using control neighbors
 * p0 and p3, returning smooth interpolated samples.
 */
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
    // Avoid over-subdividing micro movements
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

/**
 * Builds a smooth quadratic Bezier midpoint SVG path string for uniform-width tools
 * (ballpoint, highlighter, fast preview layer).
 */
export function buildSmoothCenterlineSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) {
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(first.x + 0.05)} ${fmt(first.y + 0.05)}`;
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

/**
 * Computes a closed variable-width ribbon polygon (left edge forward, rounded end cap,
 * right edge backward, rounded start cap) for expressive Fountain / Brush / Pencil ink.
 */
export function buildVariableWidthOutline(
  rawPoints: StrokePoint[],
  baseWidth: number,
  tool: PenToolType,
): Point2D[] {
  if (rawPoints.length === 0) return [];

  const profile = TOOL_DEFAULTS[tool];
  const radiusFor = (p: StrokePoint, index: number, total: number): number => {
    const pressure = clamp(p.pressure, 0.05, 1);
    const tiltFactor = 1 + Math.min(Math.abs(p.tilt), 1.0) * 0.25;
    // Gentle natural taper at start/end for fountain & brush strokes
    let taper = 1;
    if (total >= 4 && (tool === 'fountain' || tool === 'brush')) {
      if (index === 0) taper = 0.65;
      else if (index === total - 1) taper = 0.55;
      else if (index === total - 2) taper = 0.8;
    }
    const factor =
      profile.minWidthFactor + (profile.maxWidthFactor - profile.minWidthFactor) * pressure;
    return Math.max(0.35, baseWidth * factor * tiltFactor * taper * 0.5);
  };

  if (rawPoints.length === 1) {
    const p = rawPoints[0]!;
    const r = radiusFor(p, 0, 1);
    return buildCirclePolygon(p, r, 10);
  }

  // Deduplicate overlapping consecutive samples to keep normals finite
  const pts: StrokePoint[] = [rawPoints[0]!];
  for (let i = 1; i < rawPoints.length; i++) {
    if (distanceBetween(pts[pts.length - 1]!, rawPoints[i]!) >= 0.35) {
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
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // Perpendicular normal
    const nx = -dy;
    const ny = dx;
    const r = radiusFor(curr, i, pts.length);

    leftEdge.push({ x: curr.x + nx * r, y: curr.y + ny * r });
    rightEdge.push({ x: curr.x - nx * r, y: curr.y - ny * r });
  }

  // Build rounded end cap at stroke end
  const lastPt = pts[pts.length - 1]!;
  const prevLast = pts[pts.length - 2]!;
  const endAngle = Math.atan2(lastPt.y - prevLast.y, lastPt.x - prevLast.x);
  const endRadius = radiusFor(lastPt, pts.length - 1, pts.length);
  const endCap = buildArcPoints(lastPt, endRadius, endAngle + Math.PI / 2, endAngle - Math.PI / 2, 4);

  // Build rounded start cap at stroke start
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

/**
 * Converts a closed variable-width outline polygon into a smooth SVG path string
 * usable by both Skia (`Skia.Path.MakeFromSVGString`) and `pdf-lib` (`drawSvgPath`).
 */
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

/**
 * Snaps a stroke into a crisp straight line from start to end (with optional
 * horizontal/vertical 5-degree magnetic lock) — great for Highlighter straight assist.
 */
export function snapToStraightLine(points: StrokePoint[]): StrokePoint[] {
  if (points.length < 2) return points.slice();
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);

  let snappedEndX = end.x;
  let snappedEndY = end.y;
  if (angleDeg < 5 || angleDeg > 175) {
    snappedEndY = start.y;
  } else if (Math.abs(angleDeg - 90) < 5) {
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

/**
 * Ramer-Douglas-Peucker simplification to trim redundant collinear points on commit
 * while preserving curve fidelity (critical for 10k+ stroke notebooks).
 */
export function simplifyPoints(points: StrokePoint[], epsilon = 0.45): StrokePoint[] {
  if (points.length <= 2) return points.slice();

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
