/**
 * Skia Picture builders for "I Love Notes".
 *
 * Splits each page into two GPU-cached Pictures so images layer naturally
 * UNDER ink strokes while tables & committed strokes stay crisp at 450% zoom:
 * 1. `buildPaperPicture`: refined stationery paper background, subtle border,
 *    header rule, and vector template rulings + Table objects.
 * 2. `buildStrokesPicture`: all committed vector strokes on the page.
 */

import {
  BlendMode,
  BlurStyle,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkPicture,
} from '@shopify/react-native-skia';
import type {
  CanvasObject,
  InkEffectId,
  PageMetadata,
  ShapeObjectPayload,
  Stroke,
  TableObjectPayload,
} from '../../data/models/types';
import { hexToHsv, hsvToHex } from '../../ui/theme/colorMath';
import { buildShapeSvgPath } from '../ink/shapes';
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from './smartDarkMode';
import {
  buildCenterlineSvgPath,
  buildVariableWidthOutline,
  outlineToSvgPath,
  usesPenOutline,
} from '../ink/smoothing';

export function buildPaperPicture(
  page: PageMetadata,
  objects: CanvasObject[],
  smartDarkActive = false,
): SkPicture {
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, page.width, page.height);
  const canvas = recorder.beginRecording(bounds);

  drawPaperBackground(canvas, page, smartDarkActive);
  drawPaperTemplate(canvas, page, smartDarkActive);

  // Draw vector tables & customizable shapes cleanly onto the paper layer (underneath ink!)
  for (const obj of objects) {
    if (obj.type === 'table') {
      drawTableObject(canvas, obj, page, smartDarkActive);
    } else if (obj.type === 'shape') {
      drawShapeObject(canvas, obj, page, smartDarkActive);
    }
  }

  return recorder.finishRecordingAsPicture();
}

export function buildStrokesPicture(
  page: PageMetadata,
  strokes: Stroke[],
  smartDarkActive = false,
): SkPicture {
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, page.width, page.height);
  const canvas = recorder.beginRecording(bounds);

  for (let i = 0; i < strokes.length; i++) {
    drawCommittedStroke(canvas, strokes[i]!, page, smartDarkActive);
  }

  return recorder.finishRecordingAsPicture();
}

/** Backwards-compatible single-picture helper */
export function buildPagePicture(
  page: PageMetadata,
  strokes: Stroke[],
  objects: CanvasObject[] = [],
  smartDarkActive = false,
): SkPicture {
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, page.width, page.height);
  const canvas = recorder.beginRecording(bounds);

  drawPaperBackground(canvas, page, smartDarkActive);
  drawPaperTemplate(canvas, page, smartDarkActive);
  for (const obj of objects) {
    if (obj.type === 'table') {
      drawTableObject(canvas, obj, page, smartDarkActive);
    } else if (obj.type === 'shape') {
      drawShapeObject(canvas, obj, page, smartDarkActive);
    }
  }
  for (let i = 0; i < strokes.length; i++) {
    drawCommittedStroke(canvas, strokes[i]!, page, smartDarkActive);
  }

  return recorder.finishRecordingAsPicture();
}

function drawPaperBackground(
  canvas: SkCanvas,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  const paper = getEffectivePaperPalette(page.background, smartDarkActive);
  const bgPaint = Skia.Paint();
  bgPaint.setColor(Skia.Color(paper.fill));
  bgPaint.setStyle(PaintStyle.Fill);
  canvas.drawRect(Skia.XYWHRect(0, 0, page.width, page.height), bgPaint);

  // Crisp subtle stationery sheet edge hairline
  const borderPaint = Skia.Paint();
  borderPaint.setColor(Skia.Color(paper.borderColor));
  borderPaint.setStyle(PaintStyle.Stroke);
  borderPaint.setStrokeWidth(0.9);
  borderPaint.setAntiAlias(true);
  canvas.drawRect(Skia.XYWHRect(0.45, 0.45, page.width - 0.9, page.height - 0.9), borderPaint);
}

function drawPaperTemplate(
  canvas: SkCanvas,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  if (page.templateId === 'blank') return;

  const paper = getEffectivePaperPalette(page.background, smartDarkActive);
  const { width, height, lineSpacing } = page;
  const step = Math.max(lineSpacing || 28, 12);

  const linePaint = Skia.Paint();
  linePaint.setColor(Skia.Color(paper.lineColor));
  linePaint.setStyle(PaintStyle.Stroke);
  linePaint.setStrokeWidth(0.75);
  linePaint.setAntiAlias(true);

  const marginPaint = Skia.Paint();
  marginPaint.setColor(Skia.Color(paper.marginColor));
  marginPaint.setStyle(PaintStyle.Stroke);
  marginPaint.setStrokeWidth(0.95);
  marginPaint.setAntiAlias(true);

  const dotPaint = Skia.Paint();
  dotPaint.setColor(Skia.Color(paper.dotColor));
  dotPaint.setStyle(PaintStyle.Fill);
  dotPaint.setAntiAlias(true);

  const topHeader = 72;
  const sideMargin = 36;

  if (page.templateId === 'lined') {
    // Classic refined double header rule
    canvas.drawLine(sideMargin, topHeader - 4, width - sideMargin, topHeader - 4, marginPaint);
    canvas.drawLine(sideMargin, topHeader, width - sideMargin, topHeader, linePaint);

    for (let y = topHeader + step; y < height - 32; y += step) {
      canvas.drawLine(sideMargin, y, width - sideMargin, y, linePaint);
    }
    canvas.drawLine(sideMargin + 38, 0, sideMargin + 38, height, marginPaint);
  } else if (page.templateId === 'grid') {
    const pad = step;
    for (let x = pad; x <= width - pad; x += step) {
      canvas.drawLine(x, pad, x, height - pad, linePaint);
    }
    for (let y = pad; y <= height - pad; y += step) {
      canvas.drawLine(pad, y, width - pad, y, linePaint);
    }
  } else if (page.templateId === 'dotted') {
    const pad = step;
    for (let x = pad; x <= width - pad; x += step) {
      for (let y = pad; y <= height - pad; y += step) {
        canvas.drawCircle(x, y, 1.15, dotPaint);
      }
    }
  } else if (page.templateId === 'cornell') {
    const cueX = width * 0.28;
    const summaryTop = height - 120;

    for (let y = topHeader + step; y < summaryTop; y += step) {
      canvas.drawLine(cueX + 8, y, width - 28, y, linePaint);
    }
    canvas.drawLine(28, topHeader, width - 28, topHeader, marginPaint);
    canvas.drawLine(cueX, topHeader, cueX, summaryTop, marginPaint);
    canvas.drawLine(28, summaryTop, width - 28, summaryTop, marginPaint);
  } else if (page.templateId === 'todo') {
    const checkX = sideMargin + 8;
    const boxSize = 13;
    for (let y = topHeader; y < height - 36; y += step * 1.25) {
      canvas.drawRRect(
        Skia.RRectXY(Skia.XYWHRect(checkX, y - boxSize - 1, boxSize, boxSize), 3, 3),
        marginPaint,
      );
      canvas.drawLine(checkX + boxSize + 12, y, width - sideMargin, y, linePaint);
    }
  }
}

function drawTableObject(
  canvas: SkCanvas,
  obj: CanvasObject,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  const payload = obj.payload as unknown as TableObjectPayload;
  if (!payload || !payload.rows || !payload.cols) return;

  const { x, y, width, height } = obj.transform;
  const rows = Math.max(1, payload.rows);
  const cols = Math.max(1, payload.cols);
  const cellW = width / cols;
  const cellH = height / rows;
  const paper = getEffectivePaperPalette(page.background, smartDarkActive);
  const isDarkSurface = page.background === 'dark' || smartDarkActive;

  // Soft base fill so table stands out cleanly over lined/grid paper
  const fillPaint = Skia.Paint();
  fillPaint.setStyle(PaintStyle.Fill);
  fillPaint.setColor(Skia.Color(paper.fill));
  fillPaint.setAlphaf(0.92);
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, width, height), 6, 6), fillPaint);

  // Header row tint
  if (payload.headerRow) {
    const headerPaint = Skia.Paint();
    headerPaint.setStyle(PaintStyle.Fill);
    headerPaint.setColor(Skia.Color(payload.headerFill || '#FCE8EC'));
    headerPaint.setAlphaf(isDarkSurface ? 0.25 : 0.72);
    canvas.drawRect(Skia.XYWHRect(x, y, width, cellH), headerPaint);
  }

  // Outer border + inner grid lines
  const gridPaint = Skia.Paint();
  gridPaint.setStyle(PaintStyle.Stroke);
  gridPaint.setColor(Skia.Color(payload.borderColor || '#8A94A6'));
  gridPaint.setStrokeWidth(1.1);
  gridPaint.setAntiAlias(true);

  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, width, height), 6, 6), gridPaint);

  for (let r = 1; r < rows; r++) {
    const ly = y + r * cellH;
    canvas.drawLine(x, ly, x + width, ly, gridPaint);
  }
  for (let c = 1; c < cols; c++) {
    const lx = x + c * cellW;
    canvas.drawLine(lx, y, lx, y + height, gridPaint);
  }
}

function drawShapeObject(
  canvas: SkCanvas,
  obj: CanvasObject,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  const payload = obj.payload as unknown as ShapeObjectPayload;
  if (!payload?.kind) return;

  const { x, y, width, height, rotation } = obj.transform;
  const svg = buildShapeSvgPath(payload.kind, x, y, width, height, payload.cornerRadius);
  if (!svg) return;
  const skPath = Skia.Path.MakeFromSVGString(svg);
  if (!skPath) return;

  const cx = x + width * 0.5;
  const cy = y + height * 0.5;
  const isOpen = payload.kind === 'line' || payload.kind === 'arrow';

  canvas.save();
  if (rotation && rotation !== 0) {
    canvas.translate(cx, cy);
    canvas.rotate(rotation, 0, 0);
    canvas.translate(-cx, -cy);
  }

  // Optional Fill pass
  if (!isOpen && payload.fillColor) {
    const fillPaint = Skia.Paint();
    fillPaint.setAntiAlias(true);
    fillPaint.setStyle(PaintStyle.Fill);
    fillPaint.setColor(Skia.Color(payload.fillColor));
    fillPaint.setAlphaf(Math.max(0.05, Math.min(1, payload.fillOpacity ?? 0.25)));
    canvas.drawPath(skPath, fillPaint);
  }

  // Stroke pass
  const sw = Math.max(payload.strokeWidth || 2, 0.5);
  const strokeColor = adaptStrokeColorForSmartDark(
    payload.strokeColor || '#1A1B20',
    page.background,
    smartDarkActive,
  );
  const strokePaint = Skia.Paint();
  strokePaint.setAntiAlias(true);
  strokePaint.setStyle(PaintStyle.Stroke);
  strokePaint.setColor(Skia.Color(strokeColor));
  strokePaint.setStrokeWidth(sw);
  strokePaint.setStrokeCap(StrokeCap.Round);
  strokePaint.setStrokeJoin(StrokeJoin.Round);

  if (payload.strokeStyle === 'dashed') {
    strokePaint.setPathEffect(Skia.PathEffect.MakeDash([sw * 3.5, sw * 2.2], 0));
  } else if (payload.strokeStyle === 'dotted') {
    strokePaint.setPathEffect(Skia.PathEffect.MakeDash([0.5, sw * 2.4], 0));
  }

  canvas.drawPath(skPath, strokePaint);
  canvas.restore();
}

const RAINBOW_SPECTRUM_HEX = [
  '#FF3B5C',
  '#FF8A2B',
  '#FFD426',
  '#2AD17E',
  '#2E90FF',
  '#8B5CF6',
  '#FF4D9D',
];

function buildGradientTriad(baseHex: string): string[] {
  const { h, s, v } = hexToHsv(baseHex);
  const sat = Math.max(s, 0.55);
  const val = Math.max(v, 0.65);
  const mid = hsvToHex((h + 42) % 360, Math.min(1, sat * 0.95), Math.min(1, val * 1.05));
  const end = hsvToHex((h + 95) % 360, Math.min(1, sat * 0.88), Math.min(1, val * 1.1));
  return [baseHex, mid, end];
}

function deterministicHash(seed: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

// Erasing replaces only the affected strokes. Reuse geometry for unchanged
// immutable strokes without retaining pages after their contents are evicted.
type CachedPath = ReturnType<typeof Skia.Path.MakeFromSVGString>;
const strokePaths = new WeakMap<Stroke, { center?: CachedPath; outline?: CachedPath }>();

function drawCommittedStroke(
  canvas: SkCanvas,
  stroke: Stroke,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  if (stroke.points.length === 0) return;

  const effect: InkEffectId = stroke.inkEffect ?? 'solid';
  const isSmartDarkInverted = smartDarkActive && page.background !== 'dark';
  const effectiveColor = adaptStrokeColorForSmartDark(
    stroke.color,
    page.background,
    smartDarkActive,
  );
  const paper = getEffectivePaperPalette(page.background, smartDarkActive);

  const isRawStroke = stroke.raw === true;
  let paths = strokePaths.get(stroke);
  if (!paths) {
    paths = {};
    strokePaths.set(stroke, paths);
  }
  const outlined = usesPenOutline(stroke);
  if (paths.center === undefined && (!outlined || ['dotted','dashed','neon','outline','shadow'].includes(effect))) {
    const svg = buildCenterlineSvgPath(stroke.points, isRawStroke);
    paths.center = svg ? Skia.Path.MakeFromSVGString(svg) : null;
  }
  const centerPath = paths.center;

  const b = stroke.bbox;
  const spanW = Math.max(b.maxX - b.minX, 36);
  const spanH = Math.max(b.maxY - b.minY, 36);
  const gradStart = { x: b.minX, y: b.minY };
  const gradEnd = { x: b.minX + spanW, y: b.minY + spanH * 0.65 };

  const makeRainbowShader = () =>
    Skia.Shader.MakeLinearGradient(
      gradStart,
      gradEnd,
      RAINBOW_SPECTRUM_HEX.map((c) => Skia.Color(c)),
      null,
      TileMode.Mirror,
    );

  const makeDualGradientShader = () =>
    Skia.Shader.MakeLinearGradient(
      gradStart,
      gradEnd,
      buildGradientTriad(effectiveColor).map((c) => Skia.Color(c)),
      null,
      TileMode.Mirror,
    );

  // 1. DOTTED & DASHED (Goodnotes 6 / CollaNote pattern pens)
  if ((effect === 'dotted' || effect === 'dashed') && centerPath) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setStyle(PaintStyle.Stroke);
    paint.setColor(Skia.Color(effectiveColor));
    paint.setAlphaf(stroke.opacity);
    paint.setStrokeWidth(stroke.width);
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
    paint.setPathEffect(
      effect === 'dotted'
        ? Skia.PathEffect.MakeDash([0.4, Math.max(stroke.width * 2.25, 4)], 0)
        : Skia.PathEffect.MakeDash(
            [Math.max(stroke.width * 3.2, 7), Math.max(stroke.width * 2.0, 5)],
            0,
          ),
    );
    canvas.drawPath(centerPath, paint);
    return;
  }

  // 2. NEON GLOW (CollaNote fluorescent glow pen)
  if (effect === 'neon' && centerPath) {
    const glowPaint = Skia.Paint();
    glowPaint.setAntiAlias(true);
    glowPaint.setStyle(PaintStyle.Stroke);
    glowPaint.setColor(Skia.Color(effectiveColor));
    glowPaint.setAlphaf(0.58);
    glowPaint.setStrokeWidth(stroke.width * 2.7);
    glowPaint.setStrokeCap(StrokeCap.Round);
    glowPaint.setStrokeJoin(StrokeJoin.Round);
    glowPaint.setMaskFilter(
      Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(3, stroke.width * 1.15), true),
    );
    canvas.drawPath(centerPath, glowPaint);

    const midPaint = Skia.Paint();
    midPaint.setAntiAlias(true);
    midPaint.setStyle(PaintStyle.Stroke);
    midPaint.setColor(Skia.Color(effectiveColor));
    midPaint.setAlphaf(0.95);
    midPaint.setStrokeWidth(stroke.width * 1.35);
    midPaint.setStrokeCap(StrokeCap.Round);
    midPaint.setStrokeJoin(StrokeJoin.Round);
    canvas.drawPath(centerPath, midPaint);

    const corePaint = Skia.Paint();
    corePaint.setAntiAlias(true);
    corePaint.setStyle(PaintStyle.Stroke);
    corePaint.setColor(Skia.Color('#FFFFFF'));
    corePaint.setAlphaf(0.92);
    corePaint.setStrokeWidth(Math.max(1.1, stroke.width * 0.48));
    corePaint.setStrokeCap(StrokeCap.Round);
    corePaint.setStrokeJoin(StrokeJoin.Round);
    canvas.drawPath(centerPath, corePaint);
    return;
  }

  // 3. OUTLINE / HOLLOW BUBBLE PEN (CollaNote header lettering pen)
  if (effect === 'outline' && centerPath) {
    const outerPaint = Skia.Paint();
    outerPaint.setAntiAlias(true);
    outerPaint.setStyle(PaintStyle.Stroke);
    outerPaint.setColor(Skia.Color(effectiveColor));
    outerPaint.setStrokeWidth(Math.max(stroke.width * 1.9, stroke.width + 3.2));
    outerPaint.setStrokeCap(StrokeCap.Round);
    outerPaint.setStrokeJoin(StrokeJoin.Round);
    canvas.drawPath(centerPath, outerPaint);

    const innerPaint = Skia.Paint();
    innerPaint.setAntiAlias(true);
    innerPaint.setStyle(PaintStyle.Stroke);
    innerPaint.setColor(Skia.Color(paper.fill));
    innerPaint.setStrokeWidth(Math.max(1.2, stroke.width * 1.05));
    innerPaint.setStrokeCap(StrokeCap.Round);
    innerPaint.setStrokeJoin(StrokeJoin.Round);
    canvas.drawPath(centerPath, innerPaint);
    return;
  }

  // 4. 3D SHADOW PEN (CollaNote drop-shadow lettering pen)
  if (effect === 'shadow' && centerPath) {
    const offset = Math.max(2.2, stroke.width * 0.65);
    canvas.save();
    canvas.translate(offset, offset * 1.15);
    const shadowPaint = Skia.Paint();
    shadowPaint.setAntiAlias(true);
    shadowPaint.setStyle(PaintStyle.Stroke);
    shadowPaint.setColor(Skia.Color('#1A1B20'));
    shadowPaint.setAlphaf(0.28);
    shadowPaint.setStrokeWidth(stroke.width * 1.12);
    shadowPaint.setStrokeCap(StrokeCap.Round);
    shadowPaint.setStrokeJoin(StrokeJoin.Round);
    shadowPaint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 1.8, true));
    canvas.drawPath(centerPath, shadowPaint);
    canvas.restore();
  }

  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(effectiveColor));

  if (effect === 'rainbow') {
    paint.setShader(makeRainbowShader());
  } else if (effect === 'gradient') {
    paint.setShader(makeDualGradientShader());
  }

  if (stroke.tool === 'highlighter' && isSmartDarkInverted) {
    paint.setAlphaf(0.36);
    paint.setBlendMode(BlendMode.SrcOver);
  } else {
    paint.setAlphaf(stroke.opacity);
    paint.setBlendMode(stroke.blendMode === 'multiply' ? BlendMode.Multiply : BlendMode.SrcOver);
  }

  if (outlined) {
    if (paths.outline === undefined) {
      const outline = buildVariableWidthOutline(
        stroke.points, stroke.width, stroke.tool, isRawStroke, stroke.nibVersion === 2,
      );
      const svg = outlineToSvgPath(outline, !isRawStroke);
      paths.outline = svg ? Skia.Path.MakeFromSVGString(svg) : null;
    }
    const skPath = paths.outline;
    if (!skPath) return;

    paint.setStyle(PaintStyle.Fill);
    canvas.drawPath(skPath, paint);
  } else {
    if (!centerPath) return;
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(stroke.width);
    paint.setStrokeCap(stroke.tool === 'highlighter' ? StrokeCap.Square : StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
    canvas.drawPath(centerPath, paint);
  }

  // 5. GLITTER SPARKLE OVERLAY (deterministic seeded micro-sparkles)
  if (effect === 'glitter') {
    const sparkleWhite = Skia.Paint();
    sparkleWhite.setAntiAlias(true);
    sparkleWhite.setStyle(PaintStyle.Fill);
    sparkleWhite.setColor(Skia.Color('#FFFFFF'));

    const sparkleGold = Skia.Paint();
    sparkleGold.setAntiAlias(true);
    sparkleGold.setStyle(PaintStyle.Fill);
    sparkleGold.setColor(Skia.Color('#FFF1A8'));

    const spread = Math.max(1.5, stroke.width * 0.42);
    const stride = Math.max(1, Math.floor(stroke.points.length / 45));
    for (let i = 0; i < stroke.points.length; i += stride) {
      const pt = stroke.points[i]!;
      const h1 = deterministicHash(stroke.id, i * 3);
      const h2 = deterministicHash(stroke.id, i * 3 + 1);
      const h3 = deterministicHash(stroke.id, i * 3 + 2);
      const ox = (h1 - 0.5) * 2 * spread;
      const oy = (h2 - 0.5) * 2 * spread;
      const r = Math.max(0.55, Math.min(1.8, stroke.width * (0.14 + h3 * 0.16)));
      const p = h3 > 0.42 ? sparkleWhite : sparkleGold;
      p.setAlphaf(0.65 + h3 * 0.35);
      canvas.drawCircle(pt.x + ox, pt.y + oy, r, p);
    }
  }
}
