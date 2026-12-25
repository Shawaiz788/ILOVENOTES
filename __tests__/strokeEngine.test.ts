import {
  stabilizeStroke,
  usesPenOutline,
  buildCenterlineSvgPath,
  buildRawCenterlineSvgPath,
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  computeStrokeBBox,
  interpolateCatmullRom,
  outlineToSvgPath,
  simplifyPoints,
  simulatePressureFromVelocity,
  smoothStrokePoints,
  snapToStraightLine,
} from '../engine/ink/smoothing';
import { applyPrecisionEraser, applyStrokeEraser } from '../engine/ink/eraser';
import { classifyPointerType, decidePointerAction } from '../engine/gestures/palmRejection';
import type { Stroke, StrokePoint } from '../data/models/types';

function makeHorizontalStroke(
  id: string,
  y: number,
  tool: Stroke['tool'] = 'fountain',
): Stroke {
  const points: StrokePoint[] = [
    { x: 10, y, pressure: 0.4, tilt: 0, t: 0 },
    { x: 50, y, pressure: 0.7, tilt: 0, t: 20 },
    { x: 100, y, pressure: 0.6, tilt: 0, t: 40 },
    { x: 150, y, pressure: 0.5, tilt: 0, t: 60 },
  ];
  return {
    id,
    tool,
    color: '#1A1B20',
    width: 4,
    opacity: tool === 'highlighter' ? 0.36 : 1,
    blendMode: tool === 'highlighter' ? 'multiply' : 'srcOver',
    points,
    bbox: computeStrokeBBox(points, 6),
    createdAt: 1000,
  };
}

describe('Stroke Smoothing, Ribbon Geometry, Eraser & Palm Rejection', () => {
  test('smoothing preserves endpoints and reduces jitter', () => {
    const noisy: StrokePoint[] = [
      { x: 0, y: 0, pressure: 0.5, tilt: 0, t: 0 },
      { x: 10, y: 8, pressure: 0.5, tilt: 0, t: 10 },
      { x: 20, y: 0, pressure: 0.5, tilt: 0, t: 20 },
      { x: 30, y: 8, pressure: 0.5, tilt: 0, t: 30 },
      { x: 40, y: 0, pressure: 0.5, tilt: 0, t: 40 },
    ];
    const smoothed = smoothStrokePoints(noisy, 0.7);
    expect(smoothed.length).toBe(noisy.length);
    expect(smoothed[0]).toEqual(noisy[0]);
    expect(smoothed[4]).toEqual(noisy[4]);
    expect(smoothed[1]!.y).toBeLessThan(8);
  });

  test('Catmull-Rom interpolation subdivides curved strokes cleanly', () => {
    const pts: StrokePoint[] = [
      { x: 0, y: 0, pressure: 0.3, tilt: 0, t: 0 },
      { x: 20, y: 25, pressure: 0.6, tilt: 0, t: 16 },
      { x: 50, y: 10, pressure: 0.8, tilt: 0, t: 32 },
      { x: 80, y: 40, pressure: 0.5, tilt: 0, t: 48 },
    ];
    const dense = interpolateCatmullRom(pts, 3);
    expect(dense.length).toBeGreaterThan(pts.length);
    expect(dense[0]!.x).toBe(0);
    expect(dense[dense.length - 1]!.x).toBe(80);
  });

  test('velocity-based pressure simulation thins fast flicks and thickens slow ink', () => {
    const origin: StrokePoint = { x: 0, y: 0, pressure: 0.55, tilt: 0, t: 0 };
    const slowP = simulatePressureFromVelocity(origin, { x: 2, y: 0, t: 50 }, 0.55);
    const fastP = simulatePressureFromVelocity(origin, { x: 60, y: 0, t: 16 }, 0.55);
    expect(slowP).toBeGreaterThan(fastP);
  });

  test('variable-width outline builds closed SVG path for fountain and brush pens', () => {
    const stroke = makeHorizontalStroke('s1', 40, 'fountain');
    const outline = buildVariableWidthOutline(stroke.points, stroke.width, 'fountain');
    expect(outline.length).toBeGreaterThan(8);
    const svg = outlineToSvgPath(outline);
    expect(svg.startsWith('M ')).toBe(true);
    expect(svg.endsWith(' Z')).toBe(true);

    const centerSvg = buildSmoothCenterlineSvgPath(stroke.points);
    expect(centerSvg).toContain('Q ');
  });

  test('0% stabilizer (raw mode) produces exact raw polylines & outlines with zero B-spline smoothing', () => {
    const sharpV: StrokePoint[] = [
      { x: 0, y: 0, pressure: 0.5, tilt: 0, t: 0 },
      { x: 10, y: 20, pressure: 0.5, tilt: 0, t: 16 },
      { x: 20, y: 0, pressure: 0.5, tilt: 0, t: 32 },
    ];

    expect(stabilizeStroke(sharpV, 0)).toEqual(sharpV);

    // Raw centerline uses straight L segments passing through every raw vertex (no Q rounding!)
    const rawCenter = buildRawCenterlineSvgPath(sharpV);
    expect(rawCenter).toBe('M 0.00 0.00 L 10.00 20.00 L 20.00 0.00');
    expect(rawCenter).not.toContain('Q ');
    expect(buildCenterlineSvgPath(sharpV, true)).toBe(rawCenter);
    expect(buildCenterlineSvgPath(sharpV, false)).toContain('Q ');

    // Single-point dot (e.g. dot on 'i' or period) renders cleanly in raw mode
    const dotSvg = buildRawCenterlineSvgPath([sharpV[0]!]);
    expect(dotSvg).toBe('M 0.00 0.00 L 0.05 0.05');

    // Raw variable-width outline uses straight L segments (no quadratic corner pull-in!)
    const rawOutline = buildVariableWidthOutline(sharpV, 4, 'fountain', true);
    const rawOutlineSvg = outlineToSvgPath(rawOutline, false);
    expect(rawOutlineSvg.startsWith('M ')).toBe(true);
    expect(rawOutlineSvg.endsWith(' Z')).toBe(true);
    expect(rawOutlineSvg).not.toContain('Q ');
    expect(rawOutlineSvg).toContain('L ');
  });

  test('straight-line snapping locks nearly-horizontal highlighters cleanly', () => {
    const pts: StrokePoint[] = [
      { x: 20, y: 100, pressure: 0.5, tilt: 0, t: 0 },
      { x: 100, y: 103, pressure: 0.5, tilt: 0, t: 30 },
      { x: 220, y: 104, pressure: 0.5, tilt: 0, t: 60 },
    ];
    const snapped = snapToStraightLine(pts);
    expect(snapped).toHaveLength(2);
    expect(snapped[0]!.y).toBe(100);
    expect(snapped[1]!.y).toBe(100);
  });

  test('RDP simplification compresses collinear points', () => {
    const collinear: StrokePoint[] = Array.from({ length: 20 }, (_, i) => ({
      x: i * 10,
      y: 50,
      pressure: 0.5,
      tilt: 0,
      t: i * 5,
    }));
    const simplified = simplifyPoints(collinear, 0.5);
    expect(simplified).toHaveLength(2);
  });

  test('stroke eraser removes hit stroke and respects highlighterOnly mode', () => {
    const pen = makeHorizontalStroke('pen1', 50, 'fountain');
    const hi = makeHorizontalStroke('hi1', 52, 'highlighter');

    const hiOnly = applyStrokeEraser([pen, hi], { x: 80, y: 40 }, { x: 80, y: 65 }, {
      radius: 10,
      highlighterOnly: true,
    });
    expect(hiOnly.changed).toBe(true);
    expect(hiOnly.removedIds).toEqual(['hi1']);
    expect(hiOnly.remaining.map((s) => s.id)).toEqual(['pen1']);

    const allErase = applyStrokeEraser([pen, hi], { x: 80, y: 40 }, { x: 80, y: 65 }, {
      radius: 10,
      highlighterOnly: false,
    });
    expect(allErase.removedIds).toEqual(['pen1', 'hi1']);
    expect(allErase.remaining).toHaveLength(0);
  });

  test('precision eraser splits a stroke cleanly into two vector sub-strokes', () => {
    const pen = makeHorizontalStroke('pen1', 50, 'ballpoint');
    let nextId = 0;
    const res = applyPrecisionEraser(
      [pen],
      { x: 80, y: 30 },
      { x: 80, y: 70 },
      { radius: 12, highlighterOnly: false },
      () => `frag_${++nextId}`,
    );

    expect(res.changed).toBe(true);
    expect(res.removedIds).toEqual(['pen1']);
    expect(res.nextStrokes.length).toBe(2);
    expect(res.nextStrokes[0]!.bbox.maxX).toBeLessThan(80);
    expect(res.nextStrokes[1]!.bbox.minX).toBeGreaterThan(80);
  });

  test('palm rejection routes finger touches to pan when stylus-only or stylus auto-detected', () => {
    expect(classifyPointerType(0)).toBe('touch');
    expect(classifyPointerType(1)).toBe('stylus');
    expect(classifyPointerType(2)).toBe('mouse');

    // Touch draws normally when stylus not detected & stylusOnlyMode off
    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'fountain',
        stylusOnlyMode: false,
        autoDetectStylus: true,
        hasDetectedStylus: false,
      }),
    ).toBe('draw');

    // Touch routes to pan when stylusOnlyMode is ON
    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'fountain',
        stylusOnlyMode: true,
        autoDetectStylus: true,
        hasDetectedStylus: false,
      }),
    ).toBe('pan');

    // Stylus still draws when stylusOnlyMode is ON
    expect(
      decidePointerAction({
        pointerKind: 'stylus',
        tool: 'fountain',
        stylusOnlyMode: true,
        autoDetectStylus: true,
        hasDetectedStylus: true,
      }),
    ).toBe('draw');

    // Auto-detected stylus rejects palm/finger touch into pan
    expect(
      decidePointerAction({
        pointerKind: 'touch',
        tool: 'highlighter',
        stylusOnlyMode: false,
        autoDetectStylus: true,
        hasDetectedStylus: true,
      }),
    ).toBe('pan');
  });
});

describe('Handwriting nibs', () => {
  const line = (pressure = 0.55): StrokePoint[] =>
    Array.from({ length: 21 }, (_, i) => ({ x: i * 3, y: 0, t: i * 8, pressure, tilt: 0 }));

  test('same width and input give four distinct marks', () => {
    const points = line();
    const nibs = ['ballpoint', 'fountain', 'brush', 'pencil'] as const;
    const paths = nibs.map(tool => outlineToSvgPath(buildVariableWidthOutline(points, 4, tool)));
    expect(new Set(paths).size).toBe(4);
    const vertical = points.map(p => ({ ...p, x: 0, y: p.x }));
    const width = (tool: Stroke['tool'], pts: StrokePoint[]) => {
      const edge = buildVariableWidthOutline(pts, 4, tool)[0]!;
      return Math.hypot(edge.x, edge.y) * 2;
    };
    expect(width('fountain', vertical)).toBeGreaterThan(width('fountain', points) * 1.4);
    expect(width('ballpoint', vertical)).toBeCloseTo(width('ballpoint', points));
    const brush = buildVariableWidthOutline(points, 4, 'brush');
    expect(brush[20]!.y).toBeLessThan(brush[10]!.y / 4);
    expect(brush[0]!.y).toBeLessThan(brush[10]!.y);
    const pencil = buildVariableWidthOutline(points, 4, 'pencil');
    expect(pencil).toEqual(buildVariableWidthOutline(points, 4, 'pencil'));
    expect(new Set(pencil.slice(0, 12).map(p => p.y)).size).toBeGreaterThan(4);
  });

  test('slower strokes gain weight, with more contrast on brush than ballpoint', () => {
    const response = (tool: Stroke['tool']) => {
      const radius = (p: number) => buildVariableWidthOutline(line(p), 4, tool)[10]!.y;
      return radius(0.86) / radius(0.19);
    };
    for (const tool of ['brush', 'fountain', 'ballpoint', 'pencil'] as const) {
      expect(response(tool)).toBeGreaterThan(1);
    }
    expect(response('ballpoint')).toBeLessThan(1.15);
    expect(response('brush')).toBeGreaterThan(1.8);
  });

  test('screen speed is consistent across zoom and pointer sampling rates', () => {
    const start = line()[0]!;
    const p = simulatePressureFromVelocity(start, { x: 16, y: 0, t: 16 });
    const half = simulatePressureFromVelocity(start, { x: 8, y: 0, t: 8 });
    expect(simulatePressureFromVelocity(start, { x: 8, y: 0, t: 8 }, half)).toBeCloseTo(p);
    expect(simulatePressureFromVelocity(start, { x: 8, y: 0, t: 16 }, 0.55, 2)).toBeCloseTo(p);
  });

  test('legacy ballpoint stays uniform and highlighter stays flat', () => {
    expect(usesPenOutline({ tool: 'ballpoint' })).toBe(false);
    expect(usesPenOutline({ tool: 'ballpoint', nibVersion: 2 })).toBe(true);
    expect(usesPenOutline({ tool: 'highlighter', nibVersion: 2 })).toBe(false);
  });
});
