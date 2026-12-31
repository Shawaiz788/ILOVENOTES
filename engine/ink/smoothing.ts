/**
 * Stroke geometry, corner-preserving smoothing, Hold-to-Smooth / Shape Snapping,
 * pressure/velocity modulation, variable-width outline ribbon generation, and
 * Ramer-Douglas-Peucker simplification for "I Love Notes".
 *
 * Pure TypeScript (no native runtime dependencies) so it can be used identically
 * by the Skia renderer, the vector PDF exporter, and Jest unit tests.
 */

import type { BoundingBox, PenToolType, Stroke, StrokePoint } from '../../data/models/types';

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
    usesVariableWidth: true,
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
  screenScale = 1,
): number {
  if (!prev) return 0.55;
  // Measure screen travel so zooming doesn't turn fast writing into heavy ink.
  // Smooth width over time, independently of the coordinates and input rate.
  const dt = Math.max(curr.t - prev.t, 1);
  const speed = (distanceBetween(prev, curr) * screenScale) / dt;
  const target = 0.18 + 0.72 / (1 + (speed / 0.48) ** 2);
  const gain = 1 - Math.exp(-Math.min(dt, 40) / 24);
  return lastPressure + (target - lastPressure) * gain;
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

/**
 * Exact raw polyline SVG path (zero B-spline corner rounding or loop shrinking).
 * Used when stabilizer is Off (0%) so every raw pointer point is rendered 1:1.
 */
export function buildRawCenterlineSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) {
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(first.x + 0.05)} ${fmt(first.y + 0.05)}`;
  }

  let d = `M ${fmt(first.x)} ${fmt(first.y)}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    d += ` L ${fmt(p.x)} ${fmt(p.y)}`;
  }
  return d;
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

export function buildCenterlineSvgPath(points: StrokePoint[], raw = false): string {
  return raw ? buildRawCenterlineSvgPath(points) : buildSmoothCenterlineSvgPath(points);
}

export function usesPenOutline(stroke: Pick<Stroke, 'tool' | 'nibVersion'>): boolean {
  return TOOL_DEFAULTS[stroke.tool].usesVariableWidth &&
    (stroke.tool !== 'ballpoint' || stroke.nibVersion === 2);
}

// A fixed oblique nib, a steel ball, a flexible tip and dry graphite respond
// differently even at the same nominal width and writing speed.
function nibFactor(tool: PenToolType, pressure: number, dx: number, dy: number): number {
  const load = pressure - 0.55;
  switch (tool) {
    case 'fountain': {
      // Project an elliptical nib onto the stroke normal. Reversing the
      // direction of travel across the same line preserves the nib angle.
      const across = 0.5 * dx + 0.8660254 * dy;
      return Math.sqrt(0.46 ** 2 + 1.6 * across ** 2) * (1 + 0.32 * load);
    }
    case 'ballpoint':
      return 1 + 0.16 * load;
    case 'brush':
      return (1.04 + 1.1 * load) * (1 + 0.38 * dy);
    case 'pencil':
      return 0.94 + 0.38 * load;
    case 'highlighter':
      return 1;
  }
}

// Break up the two graphite edges independently. A repeatable pattern along
// the stroke keeps the texture steady during a pan, redraw or PDF export.
function graphiteEdge(edge: Point2D[], seed: number, width: number): Point2D[] {
  const result = [edge[0]!];
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1]!;
    const b = edge[i]!;
    const len = distanceBetween(a, b);
    const steps = Math.min(24, Math.max(2, Math.ceil(len / 1.1)));
    if (len < 0.01) continue;
    for (let j = 1; j < steps; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const offset = (seed / 4294967296 - 0.5) * Math.min(1.1, width * 0.42);
      result.push({
        x: a.x + (b.x - a.x) * (j / steps) - (b.y - a.y) * offset / len,
        y: a.y + (b.y - a.y) * (j / steps) + (b.x - a.x) * offset / len,
      });
    }
    result.push(b);
  }
  return result;
}

export function buildVariableWidthOutline(
  rawPoints: StrokePoint[],
  baseWidth: number,
  tool: PenToolType,
  raw = false,
  dynamicNib = true,
): Point2D[] {
  if (rawPoints.length === 0) return [];

  const profile = TOOL_DEFAULTS[tool];
  const travel: number[] = [0];
  const radiusFor = (p: StrokePoint, index: number, total: number, dx = 1, dy = 0): number => {
    const pressure = clamp(p.pressure, 0.08, 1);
    const tiltFactor = 1 + Math.min(Math.abs(p.tilt), 1.0) * 0.22;
    if (dynamicNib) {
      if (total === 1) return Math.max(0.25, baseWidth * 0.5);
      let factor = nibFactor(tool, pressure, dx, dy);
      if (tool === 'brush' && total > 2) {
        const length = travel[total - 1]!;
        const at = travel[index]!;
        const ramp = Math.max(0.001, Math.min(length * 0.42, baseWidth * 3.2));
        const entry = clamp(at / (ramp * 0.65), 0, 1);
        const exit = clamp((length - at) / ramp, 0, 1);
        const strength = clamp(length / (baseWidth * 2), 0, 1);
        factor *= 1 - strength * (0.5 * (1 - entry) ** 2 + 0.88 * (1 - exit) ** 2);
      }
      return Math.max(0.13, baseWidth * factor * tiltFactor * 0.5);
    }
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

  const minSegDist = raw ? Number.EPSILON : 0.25;
  const pts: StrokePoint[] = [rawPoints[0]!];
  for (let i = 1; i < rawPoints.length; i++) {
    const a = pts[pts.length - 1]!;
    const b = rawPoints[i]!;
    const distance = distanceBetween(a, b);
    if (distance < minSegDist) continue;
    // Even fast two-sample flicks need enough cross sections for a brush tip.
    if (dynamicNib && tool === 'brush') {
      const steps = Math.min(12, Math.ceil(distance / Math.max(baseWidth, 1)));
      for (let j = 1; j < steps; j++) {
        const f = j / steps;
        pts.push({
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
          pressure: a.pressure + (b.pressure - a.pressure) * f,
          tilt: a.tilt + (b.tilt - a.tilt) * f,
          t: a.t + (b.t - a.t) * f,
        });
      }
    }
    pts.push(b);
  }
  if (pts.length === 1) {
    const p = pts[0]!;
    return buildCirclePolygon(p, radiusFor(p, 0, 1), 10);
  }

  if (dynamicNib && tool === 'brush') {
    for (let i = 1; i < pts.length; i++) {
      travel.push(travel[i - 1]! + distanceBetween(pts[i - 1]!, pts[i]!));
    }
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
    const r = radiusFor(curr, i, pts.length, dx, dy);

    leftEdge.push({ x: curr.x + nx * r, y: curr.y + ny * r });
    rightEdge.push({ x: curr.x - nx * r, y: curr.y - ny * r });
  }

  const lastPt = pts[pts.length - 1]!;
  const prevLast = pts[pts.length - 2]!;
  const endAngle = Math.atan2(lastPt.y - prevLast.y, lastPt.x - prevLast.x);
  const endRadius = radiusFor(lastPt, pts.length - 1, pts.length, Math.cos(endAngle), Math.sin(endAngle));
  const endCap = buildArcPoints(lastPt, endRadius, endAngle + Math.PI / 2, endAngle - Math.PI / 2, 4);

  const firstPt = pts[0]!;
  const nextFirst = pts[1]!;
  const startAngle = Math.atan2(nextFirst.y - firstPt.y, nextFirst.x - firstPt.x);
  const startRadius = radiusFor(firstPt, 0, pts.length, Math.cos(startAngle), Math.sin(startAngle));
  const startCap = buildArcPoints(
    firstPt,
    startRadius,
    startAngle - Math.PI / 2,
    startAngle + Math.PI / 2 - (dynamicNib ? 2 * Math.PI : 0),
    4,
  );

  if (dynamicNib && tool === 'pencil') {
    return [...graphiteEdge(leftEdge, 17, baseWidth), ...endCap,
      ...graphiteEdge(rightEdge, 71, baseWidth).reverse(), ...startCap];
  }
  return [...leftEdge, ...endCap, ...rightEdge.reverse(), ...startCap];
}

export function outlineToSvgPath(outline: Point2D[], smooth = true): string {
  if (outline.length < 3) return '';
  const first = outline[0]!;
  let d = `M ${fmt(first.x)} ${fmt(first.y)}`;

  if (!smooth) {
    for (let i = 1; i < outline.length; i++) {
      const curr = outline[i]!;
      d += ` L ${fmt(curr.x)} ${fmt(curr.y)}`;
    }
    d += ' Z';
    return d;
  }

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

export type StabilizerPresetId = 'off' | 'basic' | 'soft' | 'silky' | 'fluid';

export const STABILIZER_PRESETS: { id: StabilizerPresetId; label: string; value: number }[] = [
  { id: 'off', label: 'Off', value: 0 },
  { id: 'basic', label: 'Basic', value: 20 },
  { id: 'soft', label: 'Soft', value: 40 },
  { id: 'silky', label: 'Silky', value: 68 },
  { id: 'fluid', label: 'Fluid', value: 90 },
];

export const HOLD_SNAP_PRESETS: { id: string; label: string; delayMs: number }[] = [
  { id: 'off', label: 'Off', delayMs: 0 },
  { id: 'short', label: 'Short', delayMs: 260 },
  { id: 'default', label: 'Default', delayMs: 460 },
  { id: 'long', label: 'Long', delayMs: 760 },
];

/**
 * Settle just the previous sample, leaving the current tip on the pointer.
 * First attenuate alternating noise, then progressively damp slower wobble
 * using the already settled point. Limit drag on widely spaced samples.
 */
export function stabilizeInteriorPoint(
  before: Point2D,
  point: StrokePoint,
  after: Point2D,
  level: number,
  settledBefore: Point2D = before,
): StrokePoint {
  if (level <= 0) return point;
  const strength = clamp(level / 100, 0, 1);
  const weight = 0.25 * strength;
  const x = point.x + (before.x + after.x - 2 * point.x) * weight;
  const y = point.y + (before.y + after.y - 2 * point.y) * weight;
  const dx = settledBefore.x - x;
  const dy = settledBefore.y - y;
  const memory = 0.8 * strength ** 1.25 * Math.min(1, 10 / Math.max(1, Math.hypot(dx, dy)));
  const offsetX = x + dx * memory - point.x;
  const offsetY = y + dy * memory - point.y;
  const limit = Math.min(1, (12 * strength) / Math.max(0.001, Math.hypot(offsetX, offsetY)));
  return { ...point, x: point.x + offsetX * limit, y: point.y + offsetY * limit };
}

// The incoming sample and the preceding raw neighbor are never mutated.
// Only the buffer owned by this stroke is updated. Pen-up needs no final pass.
export function appendInkPoint(
  points: StrokePoint[],
  sample: StrokePoint,
  before: Point2D | null,
  level: number,
) {
  const i = points.length - 1;
  const tip = points[i];
  if (level > 0 && before && tip && i > 0) {
    points[i] = stabilizeInteriorPoint(before, tip, sample, level, points[i - 1]!);
  }
  points.push(sample);
  return tip ?? null;
}

export function stabilizeStroke(points: StrokePoint[], level: number): StrokePoint[] {
  if (level <= 0 || points.length < 3) return points;
  const result: StrokePoint[] = [];
  for (let i = 0; i < points.length; i++)
    appendInkPoint(result, points[i]!, points[i - 2] ?? null, level);
  return result;
}

export type HoldSnapKind =
  | 'line'
  | 'circle'
  | 'ellipse'
  | 'square'
  | 'rectangle'
  | 'triangle'
  | 'star'
  | 'heart';

export interface HoldSnapResult {
  kind: HoldSnapKind;
  points: StrokePoint[];
}

/**
 * Hold-to-Snap Shape Recognizer:
 * Triggered when the user holds the pen still at the end of a stroke.
 * Reliably recognizes straight lines, circles, ellipses, squares, rectangles,
 * triangles, 5-pointed stars (both 1-stroke crossing pentagrams & outline stars),
 * and hearts — while returning `null` for handwriting/text so pausing mid-word
 * never distorts letters!
 */
export function smoothOrSnapHeldStroke(points: StrokePoint[]): HoldSnapResult | null {
  if (points.length < 4) return null;

  const start = points[0]!;
  const end = points[points.length - 1]!;
  let pathLength = 0;
  for (let i = 1; i < points.length; i++) {
    pathLength += distanceBetween(points[i - 1]!, points[i]!);
  }
  if (pathLength < 28) return null;

  const directDist = distanceBetween(start, end);
  const avgPressure =
    points.reduce((acc, p) => acc + p.pressure, 0) / Math.max(points.length, 1);

  // 1. Straight Line
  if (directDist > 26) {
    let maxDev = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = perpendicularDistance(points[i]!, start, end);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev <= Math.max(8, directDist * 0.07) && pathLength <= directDist * 1.14) {
      const snapped = snapToStraightLine(points);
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

  const bbox = computeStrokeBBox(points, 0);
  const bw = bbox.maxX - bbox.minX;
  const bh = bbox.maxY - bbox.minY;
  const diag = Math.hypot(bw, bh);
  if (diag < 38 || bw < 20 || bh < 20) return null;

  const cx = (bbox.minX + bbox.maxX) * 0.5;
  const cy = (bbox.minY + bbox.maxY) * 0.5;
  const rx = bw * 0.5;
  const ry = bh * 0.5;

  // 2. Classic 1-Stroke Crossing 5-Point Star (pentagram)
  // A 5-point pentagram has pathLength/diag ~ 3.8..5.0 and sharp acute tip reversals (dot < -0.35, turn > 110°)
  if (pathLength / diag >= 3.4 && pathLength / diag <= 5.6 && directDist <= Math.max(46, diag * 0.45)) {
    const simpStar = simplifyPoints(points, Math.max(diag * 0.08, 10));
    const sharpCorners: Point2D[] = [];
    for (let i = 1; i < simpStar.length - 1; i++) {
      const p0 = simpStar[i - 1]!;
      const p1 = simpStar[i]!;
      const p2 = simpStar[i + 1]!;
      const v1x = p1.x - p0.x;
      const v1y = p1.y - p0.y;
      const v2x = p2.x - p1.x;
      const v2y = p2.y - p1.y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 > diag * 0.25 && l2 > diag * 0.25) {
        const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
        // Acute star tip reversal: dot < -0.35 (turn angle > 110° — never matches 90° square corners!)
        if (dot < -0.35) {
          sharpCorners.push(p1);
        }
      }
    }
    if (sharpCorners.length >= 4 && sharpCorners.length <= 6 && bw / bh > 0.55 && bw / bh < 1.8) {
      return {
        kind: 'star',
        points: buildStarStroke(cx, cy, Math.max(rx, ry), avgPressure),
      };
    }
  }

  // 3. Closed Geometric Shapes (Star outline, Heart, Square, Rectangle, Triangle, Circle, Ellipse)
  const isClosed = directDist <= Math.max(36, diag * 0.38);
  if (!isClosed) return null;

  // Guard against dense multi-loop cursive scribbles
  if (pathLength > diag * 3.9) return null;

  const resampled = resamplePolylineUniform([...points, { ...start }], 64);

  // 3a. 10-vertex Outline Star (5 radial peaks + 5 radial valleys around centroid)
  if (detectOutlineStar(resampled, cx, cy, rx, ry)) {
    return {
      kind: 'star',
      points: buildStarStroke(cx, cy, (rx + ry) * 0.5, avgPressure),
    };
  }

  // 3b. Heart detector (symmetric Chamfer fit + top-center cleft & bottom point cues)
  if (detectHeartShape(resampled, bbox, diag)) {
    return {
      kind: 'heart',
      points: buildHeartStroke(bbox.minX, bbox.minY, bw, bh, avgPressure),
    };
  }

  // 3c. Competition between Square/Rectangle, Triangle, and Circle/Ellipse
  let rectErrSum = 0;
  let ellipseErrSum = 0;
  for (let i = 0; i < resampled.length; i++) {
    const p = resampled[i]!;
    const dLeft = Math.abs(p.x - bbox.minX);
    const dRight = Math.abs(bbox.maxX - p.x);
    const dTop = Math.abs(p.y - bbox.minY);
    const dBottom = Math.abs(bbox.maxY - p.y);
    rectErrSum += Math.min(dLeft, dRight, dTop, dBottom) / diag;

    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    ellipseErrSum += Math.abs(Math.hypot(nx, ny) - 1) * 0.36;
  }
  const rectErr = rectErrSum / resampled.length;
  const ellipseErr = ellipseErrSum / resampled.length;

  // Count how many of the 4 bbox corners the stroke actually visits
  const bboxCorners: Point2D[] = [
    { x: bbox.minX, y: bbox.minY },
    { x: bbox.maxX, y: bbox.minY },
    { x: bbox.maxX, y: bbox.maxY },
    { x: bbox.minX, y: bbox.maxY },
  ];
  let cornersVisited = 0;
  let maxCornerDist = 0;
  for (const c of bboxCorners) {
    let minD = Infinity;
    for (let i = 0; i < resampled.length; i++) {
      const d = distanceBetween(resampled[i]!, c);
      if (d < minD) minD = d;
    }
    // A circle is ~0.146*diag away from bbox corners; true rectangles/squares pass within <=0.105*diag
    if (minD <= diag * 0.105) cornersVisited++;
    if (minD > maxCornerDist) maxCornerDist = minD;
  }

  // Best 3-vertex Triangle fit (works regardless of where user started drawing!)
  const triVerts = findBestTriangleVertices(resampled);
  const triErr = computePolygonFitError(resampled, triVerts, diag);

  // Reject shapes that fit none of the geometric primitives (e.g. handwriting/letters)
  if (Math.min(rectErr, ellipseErr, triErr) > 0.088) {
    return null;
  }

  // Triangle wins when it fits noticeably tighter than both rectangle and ellipse
  if (triErr <= 0.068 && triErr < rectErr * 0.86 && triErr < ellipseErr * 0.88 && cornersVisited <= 2) {
    return {
      kind: 'triangle',
      points: buildClosedPolygonStroke(triVerts, avgPressure),
    };
  }

  // Square / Rectangle wins when stroke hugs the 4 edges & visits at least 3 corners
  if (
    rectErr <= 0.065 &&
    cornersVisited >= 3 &&
    (rectErr < ellipseErr * 0.96 || maxCornerDist <= diag * 0.095)
  ) {
    const aspect = Math.min(bw, bh) / Math.max(bw, bh);
    if (aspect >= 0.84) {
      const halfSide = (bw + bh) * 0.25;
      const sqCorners: Point2D[] = [
        { x: cx - halfSide, y: cy - halfSide },
        { x: cx + halfSide, y: cy - halfSide },
        { x: cx + halfSide, y: cy + halfSide },
        { x: cx - halfSide, y: cy + halfSide },
      ];
      return {
        kind: 'square',
        points: buildClosedPolygonStroke(sqCorners, avgPressure),
      };
    }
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

  // Circle / Ellipse
  if (ellipseErr <= 0.085) {
    const aspect = Math.min(rx, ry) / Math.max(rx, ry);
    const isCircle = aspect >= 0.86;
    const finalRx = isCircle ? (rx + ry) * 0.5 : rx;
    const finalRy = isCircle ? finalRx : ry;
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
    return { kind: isCircle ? 'circle' : 'ellipse', points: ellipsePts };
  }

  return null;
}

function resamplePolylineUniform(points: Point2D[], count: number): Point2D[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: count }, () => ({ ...points[0]! }));

  const cumDist: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumDist.push(cumDist[i - 1]! + distanceBetween(points[i - 1]!, points[i]!));
  }
  const totalLen = cumDist[cumDist.length - 1]!;
  if (totalLen <= 0.001) return Array.from({ length: count }, () => ({ ...points[0]! }));

  const out: Point2D[] = [];
  let segIdx = 0;
  for (let i = 0; i < count; i++) {
    const target = (i / count) * totalLen;
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1]! < target) {
      segIdx++;
    }
    const segStart = cumDist[segIdx]!;
    const segEnd = cumDist[segIdx + 1]!;
    const frac = segEnd > segStart ? (target - segStart) / (segEnd - segStart) : 0;
    const a = points[segIdx]!;
    const b = points[segIdx + 1]!;
    out.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }
  return out;
}

function detectOutlineStar(
  pts: Point2D[],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): boolean {
  const n = pts.length;
  if (n < 32) return false;
  const radii: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    radii.push(Math.hypot((p.x - cx) / rx, (p.y - cy) / ry));
  }
  // Circularly smooth radial profile
  const smoothR: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = radii[(i - 1 + n) % n]!;
    const curr = radii[i]!;
    const next = radii[(i + 1) % n]!;
    smoothR.push((prev + curr * 2 + next) * 0.25);
  }
  const peaks: number[] = [];
  const valleys: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = smoothR[(i - 1 + n) % n]!;
    const curr = smoothR[i]!;
    const next = smoothR[(i + 1) % n]!;
    if (curr > prev && curr >= next && curr > 0.72) {
      peaks.push(curr);
    } else if (curr < prev && curr <= next && curr < 0.72) {
      valleys.push(curr);
    }
  }
  if (peaks.length !== 5 || valleys.length !== 5) return false;
  const avgPeak = peaks.reduce((a, b) => a + b, 0) / peaks.length;
  const avgValley = valleys.reduce((a, b) => a + b, 0) / valleys.length;
  return avgValley > 0.1 && avgPeak / avgValley >= 1.28;
}

function buildCanonicalHeartPoints(
  minX: number,
  minY: number,
  w: number,
  h: number,
  steps = 64,
): Point2D[] {
  const raw: Point2D[] = [];
  let rMinX = Infinity;
  let rMaxX = -Infinity;
  let rMinY = Infinity;
  let rMaxY = -Infinity;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    if (hx < rMinX) rMinX = hx;
    if (hx > rMaxX) rMaxX = hx;
    if (hy < rMinY) rMinY = hy;
    if (hy > rMaxY) rMaxY = hy;
    raw.push({ x: hx, y: hy });
  }
  const rw = Math.max(rMaxX - rMinX, 1);
  const rh = Math.max(rMaxY - rMinY, 1);
  return raw.map((p) => ({
    x: minX + ((p.x - rMinX) / rw) * w,
    y: minY + ((p.y - rMinY) / rh) * h,
  }));
}

function detectHeartShape(pts: Point2D[], bbox: BoundingBox, diag: number): boolean {
  const bw = bbox.maxX - bbox.minX;
  const bh = bbox.maxY - bbox.minY;
  const aspect = bw / bh;
  if (aspect < 0.62 || aspect > 1.65) return false;

  const cx = (bbox.minX + bbox.maxX) * 0.5;
  const midY = (bbox.minY + bbox.maxY) * 0.5;

  // Verify upper-center cleft: point closest to x = cx in upper half dips below left & right lobes
  let topCenterY = Infinity;
  let bestCenterDx = Infinity;
  let leftUpperMinY = Infinity;
  let rightUpperMinY = Infinity;
  for (const p of pts) {
    if (p.y < midY + bh * 0.08) {
      const dxC = Math.abs(p.x - cx);
      if (dxC < bestCenterDx) {
        bestCenterDx = dxC;
        topCenterY = p.y;
      }
      if (p.x < cx - bw * 0.14 && p.y < leftUpperMinY) {
        leftUpperMinY = p.y;
      }
      if (p.x > cx + bw * 0.14 && p.y < rightUpperMinY) {
        rightUpperMinY = p.y;
      }
    }
  }
  if (!Number.isFinite(topCenterY) || !Number.isFinite(leftUpperMinY) || !Number.isFinite(rightUpperMinY)) {
    return false;
  }
  const cleftDrop = topCenterY - Math.max(leftUpperMinY, rightUpperMinY);
  if (cleftDrop < bh * 0.06) return false;

  // Bidirectional Chamfer distance against canonical parametric heart
  const template = buildCanonicalHeartPoints(bbox.minX, bbox.minY, bw, bh, 64);
  let sumA = 0;
  for (const p of pts) {
    let minD = Infinity;
    for (const q of template) {
      const d = distanceBetween(p, q);
      if (d < minD) minD = d;
    }
    sumA += minD;
  }
  let sumB = 0;
  for (const q of template) {
    let minD = Infinity;
    for (const p of pts) {
      const d = distanceBetween(p, q);
      if (d < minD) minD = d;
    }
    sumB += minD;
  }
  const chamfer = (sumA / pts.length + sumB / template.length) * 0.5 / diag;
  return chamfer <= 0.078;
}

function buildStarStroke(cx: number, cy: number, radius: number, pressure: number): StrokePoint[] {
  const innerR = radius * 0.4;
  const corners: Point2D[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? radius : innerR;
    corners.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return buildClosedPolygonStroke(corners, pressure);
}

function buildHeartStroke(
  minX: number,
  minY: number,
  w: number,
  h: number,
  pressure: number,
): StrokePoint[] {
  const pts = buildCanonicalHeartPoints(minX, minY, w, h, 64);
  const out: StrokePoint[] = pts.map((p, idx) => ({
    x: p.x,
    y: p.y,
    pressure,
    tilt: 0,
    t: idx * 8,
  }));
  if (out.length > 0) {
    out.push({ ...out[0]!, t: out.length * 8 });
  }
  return out;
}

function findBestTriangleVertices(pts: Point2D[]): Point2D[] {
  if (pts.length < 3) return pts;
  // Find furthest pair (a, b), then point c maximizing triangle area
  let bestA = pts[0]!;
  let bestB = pts[Math.floor(pts.length / 3)]!;
  let maxDist = -1;
  for (let i = 0; i < pts.length; i += 2) {
    for (let j = i + 2; j < pts.length; j += 2) {
      const d = distanceBetween(pts[i]!, pts[j]!);
      if (d > maxDist) {
        maxDist = d;
        bestA = pts[i]!;
        bestB = pts[j]!;
      }
    }
  }
  let bestC = pts[Math.floor((pts.length * 2) / 3)]!;
  let maxArea = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const area = Math.abs(
      (bestB.x - bestA.x) * (p.y - bestA.y) - (bestB.y - bestA.y) * (p.x - bestA.x),
    );
    if (area > maxArea) {
      maxArea = area;
      bestC = p;
    }
  }
  // Refine vertex A maximizing area with (bestB, bestC)
  let refinedA = bestA;
  maxArea = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const area = Math.abs(
      (bestC.x - bestB.x) * (p.y - bestB.y) - (bestC.y - bestB.y) * (p.x - bestB.x),
    );
    if (area > maxArea) {
      maxArea = area;
      refinedA = p;
    }
  }
  return [refinedA, bestB, bestC];
}

function computePolygonFitError(pts: Point2D[], verts: Point2D[], diag: number): number {
  if (verts.length < 3 || pts.length === 0) return Infinity;
  let errSum = 0;
  for (const p of pts) {
    let minD = Infinity;
    for (let i = 0; i < verts.length; i++) {
      const d = perpendicularDistance(p, verts[i]!, verts[(i + 1) % verts.length]!);
      if (d < minD) minD = d;
    }
    errSum += minD / diag;
  }
  return errSum / pts.length;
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
