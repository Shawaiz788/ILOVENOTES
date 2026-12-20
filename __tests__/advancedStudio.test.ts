import type { CanvasObject, PageMetadata, Stroke, StrokePoint } from '../data/models/types';
import { decidePointerAction } from '../engine/gestures/palmRejection';
import {
  hitTestRulerEdge,
  projectPointOntoRulerEdge,
  snapRulerAngle,
  type RulerState,
} from '../engine/gestures/rulerMath';
import { deserializePageContent, serializePageContent } from '../engine/ink/serializer';
import { buildShapeSvgPath, SHAPE_CATALOG } from '../engine/ink/shapes';
import {
  applyPostStrokeStabilization,
  computeStrokeBBox,
  smoothOrSnapHeldStroke,
  stabilizeLivePoint,
} from '../engine/ink/smoothing';
import { buildNotebookPdfBytes } from '../features/pdf/pdfExporter';

jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { cache: {}, document: {} },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

function polylineToStrokePoints(pts: { x: number; y: number }[]): StrokePoint[] {
  return pts.map((p, i) => ({ x: p.x, y: p.y, pressure: 0.55, tilt: 0, t: i * 14 }));
}

function samplePolygon(corners: { x: number; y: number }[], perEdge = 10): StrokePoint[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    for (let s = 0; s < perEdge; s++) {
      const f = s / perEdge;
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
  }
  out.push(corners[0]!);
  return polylineToStrokePoints(out);
}

describe('Hold-to-Draw-Shape Recognizer (Square, Rectangle, Triangle, Circle, Ellipse, Star, Heart)', () => {
  test('recognizes a hand-drawn square even when started mid-edge', () => {
    // Start in the middle of the top edge so naive 4-vertex RDP would see 5 vertices
    const sq = samplePolygon([
      { x: 150, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 200 },
      { x: 100, y: 200 },
      { x: 100, y: 100 },
    ]);
    const res = smoothOrSnapHeldStroke(sq);
    expect(res).not.toBeNull();
    expect(res!.kind).toBe('square');
  });

  test('recognizes a hand-drawn rectangle', () => {
    const rect = samplePolygon([
      { x: 80, y: 120 },
      { x: 280, y: 120 },
      { x: 280, y: 210 },
      { x: 80, y: 210 },
    ]);
    const res = smoothOrSnapHeldStroke(rect);
    expect(res).not.toBeNull();
    expect(res!.kind).toBe('rectangle');
  });

  test('recognizes a triangle', () => {
    const tri = samplePolygon([
      { x: 180, y: 80 },
      { x: 270, y: 220 },
      { x: 90, y: 220 },
    ]);
    const res = smoothOrSnapHeldStroke(tri);
    expect(res).not.toBeNull();
    expect(res!.kind).toBe('triangle');
  });

  test('recognizes a circle and an elongated ellipse', () => {
    const circlePts = polylineToStrokePoints(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 39) * Math.PI * 2;
        return { x: 200 + Math.cos(a) * 60, y: 200 + Math.sin(a) * 60 };
      }),
    );
    expect(smoothOrSnapHeldStroke(circlePts)?.kind).toBe('circle');

    const ellipsePts = polylineToStrokePoints(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 39) * Math.PI * 2;
        return { x: 200 + Math.cos(a) * 95, y: 200 + Math.sin(a) * 45 };
      }),
    );
    expect(smoothOrSnapHeldStroke(ellipsePts)?.kind).toBe('ellipse');
  });

  test('recognizes a 1-stroke crossing 5-point star (pentagram) AND a 10-vertex outline star', () => {
    // Classic 1-stroke crossing pentagram
    const starOrder = [0, 2, 4, 1, 3, 0];
    const verts = Array.from({ length: 5 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      return { x: 200 + Math.cos(a) * 75, y: 200 + Math.sin(a) * 75 };
    });
    const pentagramRaw: { x: number; y: number }[] = [];
    for (let s = 0; s < starOrder.length - 1; s++) {
      const a = verts[starOrder[s]!]!;
      const b = verts[starOrder[s + 1]!]!;
      for (let k = 0; k < 8; k++) {
        const f = k / 8;
        pentagramRaw.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
      }
    }
    pentagramRaw.push(verts[0]!);
    const pentagramRes = smoothOrSnapHeldStroke(polylineToStrokePoints(pentagramRaw));
    expect(pentagramRes).not.toBeNull();
    expect(pentagramRes!.kind).toBe('star');

    // 10-vertex outline star
    const outlineCorners = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 80 : 32;
      return { x: 200 + Math.cos(a) * r, y: 200 + Math.sin(a) * r };
    });
    const outlineRes = smoothOrSnapHeldStroke(samplePolygon(outlineCorners, 6));
    expect(outlineRes).not.toBeNull();
    expect(outlineRes!.kind).toBe('star');
  });

  test('recognizes a hand-drawn heart', () => {
    const heartPts = polylineToStrokePoints(
      Array.from({ length: 56 }, (_, i) => {
        const t = (i / 55) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        return { x: 220 + hx * 4.2, y: 220 + hy * 4.2 };
      }),
    );
    const res = smoothOrSnapHeldStroke(heartPts);
    expect(res).not.toBeNull();
    expect(res!.kind).toBe('heart');
  });
});

describe('Real-Time Pen Stabilizer Physics', () => {
  test('passes exact raw coordinates when stabilizer is Off (0) and damps jitter at Soft/Fluid', () => {
    const prev: StrokePoint = { x: 100, y: 100, pressure: 0.5, tilt: 0, t: 0 };
    const raw = { x: 120, y: 110 };

    const offPt = stabilizeLivePoint(prev, raw, 16, 0);
    expect(offPt).toEqual(raw);

    const softPt = stabilizeLivePoint(prev, raw, 16, 40);
    const fluidPt = stabilizeLivePoint(prev, raw, 16, 90);

    // Stronger stabilizer stays closer to prev (stronger smoothing / damping)
    expect(softPt.x).toBeGreaterThan(prev.x);
    expect(softPt.x).toBeLessThan(raw.x);
    expect(fluidPt.x).toBeGreaterThan(prev.x);
    expect(fluidPt.x).toBeLessThan(softPt.x);

    // Post-stroke StreamLine smoothing noticeably reduces zig-zag hand tremor from Off -> Soft -> Fluid
    const jittery: StrokePoint[] = Array.from({ length: 30 }, (_, i) => ({
      x: 20 + i * 8,
      y: 100 + (i % 2 === 0 ? 7 : -7),
      pressure: 0.5,
      tilt: 0,
      t: i * 16,
    }));
    const variance = (pts: StrokePoint[]) =>
      pts.reduce((acc, p) => acc + Math.abs(p.y - 100), 0) / pts.length;
    const rawVar = variance(applyPostStrokeStabilization(jittery, 0));
    const softVar = variance(applyPostStrokeStabilization(jittery, 40));
    const fluidVar = variance(applyPostStrokeStabilization(jittery, 90));
    expect(softVar).toBeLessThan(rawVar);
    expect(fluidVar).toBeLessThan(softVar * 0.45);
  });
});

describe('Fancy Ink Effects Serialization, PDF Export & Touch+Pen Override', () => {
  test('round-trips fancy inkEffect in .ilnp serializer and exports dotted/neon/outline to PDF', async () => {
    const pts: StrokePoint[] = [
      { x: 40, y: 80, pressure: 0.5, tilt: 0, t: 0 },
      { x: 180, y: 120, pressure: 0.6, tilt: 0, t: 40 },
    ];
    const strokes: Stroke[] = (['dotted', 'dashed', 'rainbow', 'neon', 'outline'] as const).map(
      (fx, idx) => ({
        id: `stk_${fx}_${idx}`,
        tool: 'fountain',
        color: '#E2556E',
        width: 3.2,
        opacity: 1,
        blendMode: 'srcOver',
        points: pts,
        bbox: computeStrokeBBox(pts, 4),
        createdAt: 1000 + idx,
        inkEffect: fx,
      }),
    );

    const raw = serializePageContent({
      version: 1,
      pageId: 'pg_fx',
      strokes,
      objects: [],
      updatedAt: 2000,
    });
    const decoded = deserializePageContent(raw, 'pg_fx');
    expect(decoded.strokes.map((s) => s.inkEffect)).toEqual([
      'dotted',
      'dashed',
      'rainbow',
      'neon',
      'outline',
    ]);

    const page: PageMetadata = {
      id: 'pg_fx',
      notebookId: 'nb_fx',
      pageIndex: 0,
      templateId: 'blank',
      paperSize: 'a4',
      width: 595,
      height: 842,
      background: 'white',
      rotation: 0,
      lineSpacing: 28,
      strokeCount: strokes.length,
      dataPath: 'pg_fx.ilnp',
      thumbnailPath: null,
      updatedAt: 2000,
    };
    const pdfBytes = await buildNotebookPdfBytes(
      { title: 'Fancy Pens PDF' },
      [page],
      { pg_fx: decoded },
    );
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
  });

  test('Touch + Pen override allows touch drawing even after stylus was previously detected', () => {
    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'fountain',
        stylusOnlyMode: false,
        autoDetectStylus: false,
        hasDetectedStylus: true,
      }),
    ).toBe('draw');
  });
});

describe('Predefined Shapes Catalog & Vector PDF Export', () => {
  test('builds valid SVG paths for all 10 shapes and exports cleanly to PDF bytes', async () => {
    for (const item of SHAPE_CATALOG) {
      const path = buildShapeSvgPath(item.id, 40, 60, item.defaultWidth, item.defaultHeight);
      expect(path.startsWith('M ')).toBe(true);
      expect(path.length).toBeGreaterThan(10);
    }

    const page: PageMetadata = {
      id: 'pg_shape',
      notebookId: 'nb_shape',
      pageIndex: 0,
      templateId: 'lined',
      paperSize: 'a4',
      width: 595,
      height: 842,
      background: 'white',
      rotation: 0,
      lineSpacing: 28,
      strokeCount: 0,
      dataPath: 'pg_shape.ilnp',
      thumbnailPath: null,
      updatedAt: Date.now(),
    };
    const shapeObj: CanvasObject = {
      id: 'obj_star',
      type: 'shape',
      transform: { x: 120, y: 140, width: 160, height: 160, rotation: 0 },
      payload: {
        kind: 'star',
        strokeColor: '#E2556E',
        strokeWidth: 3,
        strokeStyle: 'dashed',
        fillColor: '#FFE26A',
        fillOpacity: 0.35,
      },
    };
    const bytes = await buildNotebookPdfBytes(
      { title: 'Shapes Test' },
      [page],
      {
        pg_shape: {
          version: 1,
          pageId: 'pg_shape',
          strokes: [],
          objects: [shapeObj],
          updatedAt: Date.now(),
        },
      },
    );
    expect(bytes.byteLength).toBeGreaterThan(500);
  });
});

describe('Magnetic Ruler Geometry & Laser Pointer Routing', () => {
  test('snaps ruler angle near multiples of 15 degrees and projects points collinearly onto rotated edge', () => {
    expect(snapRulerAngle(44.2)).toBe(45);
    expect(snapRulerAngle(-1.8)).toBe(0);
    expect(snapRulerAngle(23)).toBe(23);

    const ruler: RulerState = {
      visible: true,
      cx: 200,
      cy: 300,
      angleDeg: 30,
      length: 600,
      thickness: 58,
    };
    // Point near top edge of 30° rotated ruler
    const rad = (30 * Math.PI) / 180;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    const nearTopX = ruler.cx - nx * 32;
    const nearTopY = ruler.cy - ny * 32;

    const hit = hitTestRulerEdge(nearTopX, nearTopY, ruler, 26);
    expect(hit).not.toBeNull();
    expect(hit!.edge).toBe(-1);

    const p1 = projectPointOntoRulerEdge(120, 220, ruler, hit!.edge);
    const p2 = projectPointOntoRulerEdge(280, 380, ruler, hit!.edge);
    // Vector from p1 to p2 must be parallel to 30° ruler axis
    const angle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
    expect(Math.abs(angle - 30)).toBeLessThan(0.05);
  });

  test('routes laser tool to laser action for stylus and touch (respecting stylus-only mode)', () => {
    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'laser',
        stylusOnlyMode: false,
        autoDetectStylus: true,
        hasDetectedStylus: false,
      }),
    ).toBe('laser');

    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'laser',
        stylusOnlyMode: true,
        autoDetectStylus: true,
        hasDetectedStylus: false,
      }),
    ).toBe('pan');

    expect(
      decidePointerAction({
        pointerKind: 'stylus',
        tool: 'laser',
        stylusOnlyMode: true,
        autoDetectStylus: true,
        hasDetectedStylus: true,
      }),
    ).toBe('laser');
  });
});
