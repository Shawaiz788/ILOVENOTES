import {
  computeCameraBounds,
  constrainPageX,
  computeMultiPageLayout,
  pageFitScale,
  computePinchCameraUpdate,
  findPageAtWorldPoint,
  PAGE_GAP,
  shouldTriggerPullAddPage,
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
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from '../engine/rendering/smartDarkMode';
import { formatPageIndices, parsePageRange } from '../features/pdf/pageRange';
import { hexToHsv, hsvToHex } from '../ui/theme/colorMath';
import { ACCENT_PRESETS, buildThemePalette, PAPER_PALETTES } from '../ui/theme/tokens';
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

  test('pull uses the notebook edge across zoom changes, independent of selection', () => {
    const pull = {
      viewMode: 'vertical' as const, pageCount: 3, wasPinch: false,
      dragDeltaX: 0, dragDeltaY: -140,
      viewport: { width: 390, height: 844 },
      layout: { totalWidth: 595, totalHeight: 2580 },
      panX: 0, panY: -1950, scale: 1,
    };
    for (const zoom of [0.45, 1, 2]) {
      const scale = 0.6 * zoom;
      const panY = 844 - 160 - 2580 * scale;
      expect(shouldTriggerPullAddPage({ ...pull, panY, scale })).toBe(true);
      expect(shouldTriggerPullAddPage({ ...pull, panY: panY + 170, scale })).toBe(false);
    }
    expect(shouldTriggerPullAddPage({ ...pull, wasPinch: true })).toBe(false);
    expect(shouldTriggerPullAddPage({ ...pull, panY: 0 })).toBe(false);
    expect(shouldTriggerPullAddPage({ ...pull, dragDeltaY: -15 })).toBe(false);
    expect(shouldTriggerPullAddPage({ ...pull, dragDeltaX: 200 })).toBe(false);
    expect(shouldTriggerPullAddPage({ ...pull, viewMode: 'single' })).toBe(false);
    expect(shouldTriggerPullAddPage({
      ...pull, viewMode: 'horizontal', dragDeltaX: -110, dragDeltaY: 0, panX: -350,
    })).toBe(true);

    const bounds = computeCameraBounds({
      totalWidth: 595,
      totalHeight: 2580,
      viewportWidth: 390,
      viewportHeight: 844,
      fitScale: 0.6,
      zoom: 1,
      viewMode: 'vertical',
    });
    expect(bounds.minPanX).toBeLessThanOrEqual(bounds.maxPanX);
    expect(bounds.minPanY).toBeLessThanOrEqual(bounds.maxPanY);
  });
});

describe('Hold-to-Snap Shape Recognizer', () => {
  test('snaps nearly straight held stroke into a crisp line', () => {
    const wobblyLine: StrokePoint[] = Array.from({ length: 12 }, (_, i) => ({
      x: 40 + i * 20,
      y: 100 + (i % 2 === 0 ? 1.5 : -1.5),
      pressure: 0.6,
      tilt: 0,
      t: i * 16,
    }));
    const res = smoothOrSnapHeldStroke(wobblyLine);
    expect(res).not.toBeNull();
    expect(res!.kind).toBe('line');
    expect(res!.points[0]!.y).toBeCloseTo(res!.points[res!.points.length - 1]!.y, 1);
  });

  test('snaps hand-drawn closed circle into a smooth ellipse', () => {
    const roughCircle: StrokePoint[] = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 35) * Math.PI * 2;
      const jitter = ((i % 3) - 1) * 2.5;
      return {
        x: 200 + Math.cos(a) * (60 + jitter),
        y: 200 + Math.sin(a) * (60 - jitter),
        pressure: 0.55,
        tilt: 0,
        t: i * 15,
      };
    });
    const res = smoothOrSnapHeldStroke(roughCircle);
    expect(res).not.toBeNull();
    expect(['circle', 'ellipse']).toContain(res!.kind);
    expect(res!.points.length).toBeGreaterThan(30);
  });

  test('leaves handwritten text and small letter loops untouched (returns null)', () => {
    // Small lowercase 'o' loop (14pt wide)
    const smallO: StrokePoint[] = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 15) * Math.PI * 2;
      return {
        x: 100 + Math.cos(a) * 7,
        y: 100 + Math.sin(a) * 7,
        pressure: 0.5,
        tilt: 0,
        t: i * 12,
      };
    });
    expect(smoothOrSnapHeldStroke(smallO)).toBeNull();

    // Cursive word "hello"
    const cursiveWord: StrokePoint[] = Array.from({ length: 40 }, (_, i) => ({
      x: 40 + i * 4.5 + Math.cos(i * 0.8) * 4,
      y: 120 + Math.sin(i * 0.8) * 14,
      pressure: 0.5,
      tilt: 0,
      t: i * 12,
    }));
    expect(smoothOrSnapHeldStroke(cursiveWord)).toBeNull();
  });
});

describe('Cursive-Safe Scribble-to-Erase Gesture Detector', () => {
  test('detects dense back-and-forth scratch over ink and erases only hit strokes', () => {
    const targetStroke = makeStroke('target', [
      { x: 100, y: 120, pressure: 0.5, tilt: 0, t: 0 },
      { x: 160, y: 120, pressure: 0.5, tilt: 0, t: 30 },
    ]);
    const untouchedStroke = makeStroke('safe', [
      { x: 100, y: 350, pressure: 0.5, tilt: 0, t: 0 },
      { x: 160, y: 350, pressure: 0.5, tilt: 0, t: 30 },
    ]);

    // Rapid 6-pass horizontal zig-zag directly across (95..165, 112..132)
    const scribblePts: StrokePoint[] = [];
    for (let pass = 0; pass < 6; pass++) {
      const xStart = pass % 2 === 0 ? 95 : 165;
      const xEnd = pass % 2 === 0 ? 165 : 95;
      const y = 112 + pass * 3.5;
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

  test('does NOT falsely erase joined cursive writing with loops over an existing line', () => {
    const existingUnderline = makeStroke('line1', [
      { x: 40, y: 124, pressure: 0.5, tilt: 0, t: 0 },
      { x: 260, y: 124, pressure: 0.5, tilt: 0, t: 50 },
    ]);

    // Joined cursive "minimum" with tight up-down loops progressing left-to-right
    const cursiveLoops: StrokePoint[] = Array.from({ length: 65 }, (_, i) => ({
      x: 45 + i * 3.2 - Math.sin(i * 1.1) * 3.5,
      y: 120 + Math.sin(i * 1.1) * 14,
      pressure: 0.5,
      tilt: 0,
      t: i * 10,
    }));

    const res = detectScribbleToErase(cursiveLoops, [existingUnderline]);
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

describe('PDF Custom Page Range Parser & Formatter', () => {
  test('parses single pages, ranges, descending ranges, and deduplicates cleanly', () => {
    expect(parsePageRange('1-3, 5, 2, 7-6', 8)).toEqual({
      indices: [0, 1, 2, 4, 5, 6],
      error: null,
    });
    expect(formatPageIndices([0, 1, 2, 4, 5, 6])).toBe('1-3, 5-7');
  });

  test('reports clear validation errors for out-of-bounds or malformed input', () => {
    expect(parsePageRange('', 5).error).not.toBeNull();
    expect(parsePageRange('0-2', 5).error).not.toBeNull();
    expect(parsePageRange('1-9', 5).error).not.toBeNull();
    expect(parsePageRange('1-2-3', 5).error).not.toBeNull();
  });
});

describe('Smart Dark Mode Color & Paper Adaptation', () => {
  test('maps light paper to dark paper and lifts dark ink while preserving bright colors', () => {
    expect(getEffectivePaperPalette('cream', true).fill).toBe(PAPER_PALETTES.dark.fill);
    expect(getEffectivePaperPalette('white', false).fill).toBe(PAPER_PALETTES.white.fill);

    // Black ink lifts to crisp warm chalk on light paper under Smart Dark Mode
    expect(adaptStrokeColorForSmartDark('#1A1B20', 'white', true)).toBe('#F3F1EC');
    // Bright rose stays unchanged
    expect(adaptStrokeColorForSmartDark('#E2556E', 'white', true)).toBe('#E2556E');
    // Already-dark paper leaves ink untouched
    expect(adaptStrokeColorForSmartDark('#1A1B20', 'dark', true)).toBe('#1A1B20');
  });
});

describe('Horizontal page lock', () => {
  test.each(['vertical', 'single'] as const)('centers a fitting page in %s mode during drag and decay', mode => {
    for (const zoom of [0.5, 1, 1.4]) {
      const scale = 0.8 * zoom;
      const center = (820 - 595 * scale) / 2;
      for (const x of [-500, 0, 1000]) {
        expect(constrainPageX(x, 820, 595, 595, scale, mode)).toBeCloseTo(center);
      }
      const bounds = computeCameraBounds({
        totalWidth: 595, totalHeight: 842, viewportWidth: 820, viewportHeight: 1100,
        fitScale: 0.8, zoom, viewMode: mode,
      });
      expect(bounds.minPanX).toBeCloseTo(center);
      expect(bounds.maxPanX).toBeCloseTo(center);
    }
  });

  test('mixed PDF sizes center the active sheet, and magnification exposes both edges', () => {
    expect(constrainPageX(90, 800, 1000, 600, 1, 'vertical')).toBe(-100);
    expect(constrainPageX(90, 800, 1000, 600, 2, 'vertical')).toBe(-400);
    expect(constrainPageX(-950, 800, 1000, 600, 2, 'vertical')).toBe(-800);
    expect(constrainPageX(-560, 800, 1000, 600, 2, 'vertical')).toBe(-560);
    expect(constrainPageX(-560, 800, 1000, 600, 1, 'horizontal')).toBe(-560);
  });
});

describe('Zoomed-In Corner Centering Bounds & Theme Accent Builder', () => {
  test('allows centering top-left and bottom-right page corners when zoomed in to 3x', () => {
    const viewportW = 390;
    const viewportH = 844;
    const fitScale = 0.6;
    const zoom = 3.0;
    const totalW = 595;
    const totalH = 842;

    const bounds = computeCameraBounds({
      totalWidth: totalW,
      totalHeight: totalH,
      viewportWidth: viewportW,
      viewportHeight: viewportH,
      fitScale,
      zoom,
      viewMode: 'single',
    });

    // Top-left corner (0,0) centered on screen requires panX = viewportW/2, panY = viewportH/2
    expect(bounds.maxPanX).toBeGreaterThanOrEqual(viewportW * 0.5);
    expect(bounds.maxPanY).toBeGreaterThanOrEqual(viewportH * 0.45);

    // Bottom-right corner centered on screen requires panX = viewportW/2 - contentW
    const contentW = totalW * fitScale * zoom;
    const contentH = totalH * fitScale * zoom;
    expect(bounds.minPanX).toBeLessThanOrEqual(viewportW * 0.5 - contentW);
    expect(bounds.minPanY).toBeLessThanOrEqual(viewportH * 0.52 - contentH);
  });

  test('buildThemePalette applies curated accent presets safely in light and dark modes', () => {
    const lightSage = buildThemePalette('light', 'sage');
    const darkCobalt = buildThemePalette('dark', 'cobalt');
    expect(lightSage.accent).toBe(ACCENT_PRESETS.sage.light.accent);
    expect(darkCobalt.accent).toBe(ACCENT_PRESETS.cobalt.dark.accent);
    expect(lightSage.mode).toBe('light');
    expect(darkCobalt.mode).toBe('dark');
  });
});

test('inserting in a long mixed-size horizontal PDF keeps the camera on the new page', () => {
  const pages = Array.from({length: 50}, (_, i) => makePage(String(i), i));
  const viewport = {width: 1024, height: 768};
  const scale = pageFitScale(pages, 36, 'horizontal', viewport);
  const blank = {...makePage('blank', 37), width: 1200, height: 1600};
  pages.splice(37, 0, blank);
  const {rects} = computeMultiPageLayout(pages, 'horizontal', 37);
  const target = rects[37]!;
  const panX = viewport.width / 2 - (target.x + target.width / 2) * scale;
  for (const index of [36, 37, 38]) {
    const fit = pageFitScale(pages, index, 'horizontal', viewport);
    const x = (viewport.width / 2 - panX) / fit;
    expect(findPageAtWorldPoint(x, target.y + 100, rects)?.rect.pageId).toBe('blank');
  }
});
