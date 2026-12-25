/**
 * Compact, versioned page serializer for "I Love Notes" (.ilnp page format).
 *
 * Uses integer quantization (0.1pt spatial precision, 0.01 pressure precision)
 * and delta encoding per stroke so 10,000+ stroke pages stay small on disk and
 * deserialize rapidly without native binary dependencies.
 */

import type {
  BlendModeType,
  CanvasObject,
  InkEffectId,
  PageContent,
  PenToolType,
  Stroke,
  StrokePoint,
} from '../../data/models/types';
import { computeStrokeBBox } from './smoothing';

const POS_SCALE = 10; // 0.1pt precision
const PRESSURE_SCALE = 100; // 0.01 precision
const TILT_SCALE = 100;

interface CompactStrokeV1 {
  id: string;
  tl: PenToolType;
  c: string;
  w: number;
  o: number;
  bm: BlendModeType;
  ts: number;
  st?: 1;
  raw?: 1;
  nib?: 2;
  fx?: InkEffectId;
  /**
   * Flat delta-encoded array: [x0, y0, p0, tilt0, t0, dx1, dy1, dp1, dtilt1, dt1, ...]
   */
  p: number[];
}

interface CompactPageFileV1 {
  v: 1;
  pid: string;
  u: number;
  s: CompactStrokeV1[];
  o: CanvasObject[];
}

export function encodePoints(points: StrokePoint[]): number[] {
  const out = new Array<number>(points.length * 5);
  let prevX = 0;
  let prevY = 0;
  let prevP = 0;
  let prevTilt = 0;
  let prevT = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i]!;
    const qx = Math.round(pt.x * POS_SCALE);
    const qy = Math.round(pt.y * POS_SCALE);
    const qp = Math.round(pt.pressure * PRESSURE_SCALE);
    const qtilt = Math.round(pt.tilt * TILT_SCALE);
    const qt = Math.round(pt.t);

    const offset = i * 5;
    out[offset] = i === 0 ? qx : qx - prevX;
    out[offset + 1] = i === 0 ? qy : qy - prevY;
    out[offset + 2] = i === 0 ? qp : qp - prevP;
    out[offset + 3] = i === 0 ? qtilt : qtilt - prevTilt;
    out[offset + 4] = i === 0 ? qt : qt - prevT;

    prevX = qx;
    prevY = qy;
    prevP = qp;
    prevTilt = qtilt;
    prevT = qt;
  }
  return out;
}

export function decodePoints(encoded: number[]): StrokePoint[] {
  const count = Math.floor(encoded.length / 5);
  const points = new Array<StrokePoint>(count);
  let x = 0;
  let y = 0;
  let p = 0;
  let tilt = 0;
  let t = 0;

  for (let i = 0; i < count; i++) {
    const offset = i * 5;
    x = i === 0 ? encoded[offset]! : x + encoded[offset]!;
    y = i === 0 ? encoded[offset + 1]! : y + encoded[offset + 1]!;
    p = i === 0 ? encoded[offset + 2]! : p + encoded[offset + 2]!;
    tilt = i === 0 ? encoded[offset + 3]! : tilt + encoded[offset + 3]!;
    t = i === 0 ? encoded[offset + 4]! : t + encoded[offset + 4]!;

    points[i] = {
      x: x / POS_SCALE,
      y: y / POS_SCALE,
      pressure: p / PRESSURE_SCALE,
      tilt: tilt / TILT_SCALE,
      t,
    };
  }
  return points;
}

export function serializePageContent(content: PageContent): string {
  const compact: CompactPageFileV1 = {
    v: 1,
    pid: content.pageId,
    u: content.updatedAt,
    s: content.strokes.map((stroke) => {
      const encoded: CompactStrokeV1 = {
        id: stroke.id,
        tl: stroke.tool,
        c: stroke.color,
        w: Number(stroke.width.toFixed(2)),
        o: Number(stroke.opacity.toFixed(2)),
        bm: stroke.blendMode,
        ts: stroke.createdAt,
        p: encodePoints(stroke.points),
      };
      if (stroke.isStraight) {
        encoded.st = 1;
      }
      if (stroke.nibVersion === 2) encoded.nib = 2;
      if (stroke.raw) {
        encoded.raw = 1;
      }
      if (stroke.inkEffect && stroke.inkEffect !== 'solid') {
        encoded.fx = stroke.inkEffect;
      }
      return encoded;
    }),
    o: content.objects,
  };

  return JSON.stringify(compact);
}

export function deserializePageContent(raw: string, fallbackPageId: string): PageContent {
  const parsed = JSON.parse(raw) as Partial<CompactPageFileV1> | Partial<PageContent>;

  // Compact format v1
  if ('v' in parsed && parsed.v === 1 && Array.isArray(parsed.s)) {
    const strokes: Stroke[] = parsed.s.map((cs) => {
      const points = decodePoints(cs.p ?? []);
      return {
        id: cs.id,
        tool: cs.tl,
        color: cs.c,
        width: cs.w,
        opacity: cs.o,
        blendMode: cs.bm,
        createdAt: cs.ts,
        isStraight: cs.st === 1 ? true : undefined,
        nibVersion: cs.nib,
        raw: cs.raw === 1 ? true : undefined,
        inkEffect: cs.fx,
        points,
        bbox: computeStrokeBBox(points, cs.w),
      };
    });

    return {
      version: 1,
      pageId: parsed.pid ?? fallbackPageId,
      strokes,
      objects: Array.isArray(parsed.o) ? parsed.o : [],
      updatedAt: typeof parsed.u === 'number' ? parsed.u : Date.now(),
    };
  }

  // Fallback for verbose JSON if ever loaded
  if ('strokes' in parsed && Array.isArray(parsed.strokes)) {
    return {
      version: 1,
      pageId: parsed.pageId ?? fallbackPageId,
      strokes: parsed.strokes.map((st) => ({
        ...st,
        bbox: st.bbox ?? computeStrokeBBox(st.points, st.width),
      })),
      objects: Array.isArray(parsed.objects) ? parsed.objects : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  }

  return {
    version: 1,
    pageId: fallbackPageId,
    strokes: [],
    objects: [],
    updatedAt: Date.now(),
  };
}
