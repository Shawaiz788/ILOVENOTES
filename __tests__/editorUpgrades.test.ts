import {
  computeMultiPageLayout,
  computePinchCameraUpdate,
  findPageAtWorldPoint,
  PAGE_GAP,
} from '../engine/gestures/cameraMath';
import {
  cloneSelectionWithOffset,
  findLassoSelection,
  recolorSelectedStrokes,
  scaleSelection,
  translateSelection,
} from '../engine/ink/lasso';
import { detectScribbleToErase } from '../engine/ink/scribbleDetector';
import {
  computeStrokeBBox,
  smoothOrSnapHeldStroke,
} from '../engine/ink/smoothing';
import { hexToHsv, hsvToHex } from '../ui/theme/colorMath';
import type { CanvasObject, PageMetadata, Stroke, StrokePoint } from '../data/models/types';

function makePage(id: string, index: number): PageMetadata {
  return {
    id,
    notebookId: 'nb1',
    pageIndex: index,
    templateId: 'lined',
    paperSize: 'a4',
    width: 595,
    height: 842,
    background: 'cream',
    rotation: 0,
    lineSpacing: 28,
    strokeCount: 0,
    dataPath: `${id}.ilnp`,
    thumbnailPath: null,
    updatedAt: 1000,
  };
}

function makeStroke(id: string, pts: StrokePoint[], color = '#1A1B20'): Stroke {
  return {
    id,
    tool: 'fountain',
    color,
    width: 3,
    opacity: 1,
    blendMode: 'srcOver',
    points: pts,
    bbox: computeStrokeBBox(pts, 4),
    createdAt: 1000,
  };
}

describe('Focal-Point Pinch Zoom & Multi-Page Layout', () => {
  test('pinch-to-zoom keeps exact world coordinate pinned under fingers (no top-left drift)', () => {
    const fitScale = 0.65;
    const startZoom = 1.0;
    const startPanX = 24;
    const startPanY = 40;
    const focalX = 310;
    const focalY = 520;

    // World coordinate under the pinch fingers BEFORE zoom
    const worldBeforeX = (focalX - startPanX) / (fitScale * startZoom);
    const worldBeforeY = (focalY - startPanY) / (fitScale * startZoom);

    const updated = computePinchCameraUpdate({
      startZoom,
      startPanX,
      startPanY,
      startFocalX: focalX,
      startFocalY: focalY,
      currFocalX: focalX,
      currFocalY: focalY,
      pinchScale: 2.4,
      fitScale,
    });

    // Screen position of that exact world point AFTER zoom must equal focalX, focalY!
    const screenAfterX = updated.panX + worldBeforeX * (fitScale * updated.zoom);
    const screenAfterY = updated.panY + worldBeforeY * (fitScale * updated.zoom);

    expect(updated.zoom).toBeCloseTo(2.4, 3);
    expect(screenAfterX).toBeCloseTo(focalX, 2);
    expect(screenAfterY).toBeCloseTo(focalY, 2);
  });

  test('multi-page vertical and horizontal layouts place pages cleanly and hit-test accurately', () => {
    const pages = [makePage('p1', 0), makePage('p2', 1), makePage('p3', 2)];

    const vert = computeMultiPageLayout(pages, 'vertical', 0);
    expect(vert.rects).toHaveLength(3);
    expect(vert.rects[1]!.y).toBe(842 + PAGE_GAP);
    const hitV = findPageAtWorldPoint(200, 842 + PAGE_GAP + 100, vert.rects);
    expect(hitV?.rect.pageId).toBe('p2');
    expect(hitV?.localY).toBe(100);

    const horiz = computeMultiPageLayout(pages, 'horizontal', 0);
    expect(horiz.rects[2]!.x).toBe(2 * (595 + PAGE_GAP));
    const hitH = findPageAtWorldPoint(2 * (595 + PAGE_GAP) + 50, 120, horiz.rects);
    expect(hitH?.rect.pageId).toBe('p3');
    expect(hitH?.localX).toBe(50);
  });
});

describe('Hold-to-Smooth / Shape Snapping', () => {
  test('snaps nearly straight held stroke into a crisp line', () => {
    const wobblyLine: StrokePoint[] = Array.from({ length: 12 }, (_, i) => ({
      x: 40 + i * 20,
      y: 100 + (i % 2 === 0 ? 1.5 : -1.5),
      pressure: 0.6,
      tilt: 0,
      t: i * 16,
    }));
    const res = smoothOrSnapHeldStroke(wobblyLine);
    expect(res.kind).toBe('line');
    expect(res.points[0]!.y).toBeCloseTo(res.points[res.points.length - 1]!.y, 1);
  });

  test('snaps hand-drawn closed circle into a smooth ellipse', () => {
    const roughCircle: StrokePoint[] = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 35) * Math.PI * 2;
      const jitter = (i % 3 - 1) * 2.5;
      return {
        x: 200 + Math.cos(a) * (60 + jitter),
        y: 200 + Math.sin(a) * (60 - jitter),
        pressure: 0.55,
        tilt: 0,
        t: i * 15,
      };
    });
    const res = smoothOrSnapHeldStroke(roughCircle);
    expect(res.kind).toBe('ellipse');
    expect(res.points.length).toBeGreaterThan(30);
  });
});

describe('Scribble-to-Erase Gesture Detector', () => {
  test('detects dense back-and-forth scratch over ink and erases only hit strokes', () => {
    const targetStroke = makeStroke('target', [
      { x: 100, y: 120, pressure: 0.5, tilt: 0, t: 0 },
      { x: 160, y: 120, pressure: 0.5, tilt: 0, t: 30 },
    ]);
    const untouchedStroke = makeStroke('safe', [
      { x: 100, y: 350, pressure: 0.5, tilt: 0, t: 0 },
      { x: 160, y: 350, pressure: 0.5, tilt: 0, t: 30 },
    ]);

    // Rapid 5-pass zig-zag directly across (100..160, 110..135)
    const scribblePts: StrokePoint[] = [];
    for (let pass = 0; pass < 5; pass++) {
      const xStart = pass % 2 === 0 ? 95 : 165;
      const xEnd = pass % 2 === 0 ? 165 : 95;
      const y = 112 + pass * 5;
      for (let s = 0; s <= 6; s++) {
        scribblePts.push({
          x: xStart + ((xEnd - xStart) * s) / 6,
          y: y + (s % 2),
          pressure: 0.5,
          tilt: 0,
          t: (pass * 7 + s) * 10,
        });
      }
    }

    const res = detectScribbleToErase(scribblePts, [targetStroke, untouchedStroke]);
    expect(res.isScribble).toBe(true);
    expect(res.erasedStrokeIds).toEqual(['target']);
  });

  test('does NOT falsely erase normal left-to-right cursive writing', () => {
    const existing = makeStroke('line1', [
      { x: 50, y: 120, pressure: 0.5, tilt: 0, t: 0 },
      { x: 300, y: 120, pressure: 0.5, tilt: 0, t: 50 },
    ]);

    const cursiveWave: StrokePoint[] = Array.from({ length: 40 }, (_, i) => ({
      x: 50 + i * 6,
      y: 120 + Math.sin(i * 0.9) * 10,
      pressure: 0.5,
      tilt: 0,
      t: i * 12,
    }));

    const res = detectScribbleToErase(cursiveWave, [existing]);
    expect(res.isScribble).toBe(false);
  });
});

describe('Lasso Selection, Move, Scale, Recolor & Duplicate', () => {
  test('selects strokes and objects inside polygon and supports move, scale, recolor, and clone', () => {
    const sInside = makeStroke('s_in', [
      { x: 120, y: 120, pressure: 0.5, tilt: 0, t: 0 },
      { x: 140, y: 130, pressure: 0.5, tilt: 0, t: 10 },
    ]);
    const sOutside = makeStroke('s_out', [
      { x: 400, y: 400, pressure: 0.5, tilt: 0, t: 0 },
      { x: 430, y: 420, pressure: 0.5, tilt: 0, t: 10 },
    ]);
    const objInside: CanvasObject = {
      id: 'tbl_1',
      type: 'table',
      transform: { x: 110, y: 110, width: 60, height: 40, rotation: 0 },
      payload: { rows: 2, cols: 2, headerRow: true, borderColor: '#888', headerFill: '#eee', cells: [['', ''], ['', '']] },
    };

    const polygon = [
      { x: 90, y: 90 },
      { x: 200, y: 90 },
      { x: 200, y: 180 },
      { x: 90, y: 180 },
    ];

    const sel = findLassoSelection(polygon, [sInside, sOutside], [objInside]);
    expect(sel.strokeIds).toEqual(['s_in']);
    expect(sel.objectIds).toEqual(['tbl_1']);
    expect(sel.bbox).not.toBeNull();

    const moved = translateSelection([sInside, sOutside], [objInside], sel.strokeIds, sel.objectIds, 30, 20);
    expect(moved.strokes[0]!.points[0]!.x).toBe(150);
    expect(moved.strokes[1]!.points[0]!.x).toBe(400);
    expect(moved.objects[0]!.transform.x).toBe(140);

    const scaled = scaleSelection(moved.strokes, moved.objects, sel.strokeIds, sel.objectIds, 140, 130, 1.5);
    expect(scaled.objects[0]!.transform.width).toBeCloseTo(90, 1);

    const recolored = recolorSelectedStrokes(scaled.strokes, sel.strokeIds, '#E2556E');
    expect(recolored[0]!.color).toBe('#E2556E');
    expect(recolored[1]!.color).toBe('#1A1B20');

    let seq = 0;
    const cloned = cloneSelectionWithOffset(
      recolored,
      scaled.objects,
      sel.strokeIds,
      sel.objectIds,
      20,
      20,
      (p) => `${p}_${++seq}`,
    );
    expect(cloned.clonedStrokes).toHaveLength(1);
    expect(cloned.clonedObjects).toHaveLength(1);
    expect(cloned.clonedStrokes[0]!.id).not.toBe('s_in');
  });
});

describe('HSV <-> Hex Color Picker Conversion', () => {
  test('round-trips brand rose and primary colors cleanly', () => {
    const hsv = hexToHsv('#E2556E');
    const back = hsvToHex(hsv.h, hsv.s, hsv.v);
    expect(back).toBe('#E2556E');
    expect(hsvToHex(0, 1, 1)).toBe('#FF0000');
    expect(hsvToHex(120, 1, 1)).toBe('#00FF00');
  });
});
