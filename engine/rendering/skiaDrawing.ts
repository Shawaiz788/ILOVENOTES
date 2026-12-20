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
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  type SkCanvas,
  type SkPicture,
} from '@shopify/react-native-skia';
import type {
  CanvasObject,
  PageMetadata,
  ShapeObjectPayload,
  Stroke,
  TableObjectPayload,
} from '../../data/models/types';
import { buildShapeSvgPath } from '../ink/shapes';
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from './smartDarkMode';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  outlineToSvgPath,
  TOOL_DEFAULTS,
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

function drawCommittedStroke(
  canvas: SkCanvas,
  stroke: Stroke,
  page: PageMetadata,
  smartDarkActive: boolean,
): void {
  if (stroke.points.length === 0) return;

  const profile = TOOL_DEFAULTS[stroke.tool];
  const isSmartDarkInverted = smartDarkActive && page.background !== 'dark';
  const effectiveColor = adaptStrokeColorForSmartDark(
    stroke.color,
    page.background,
    smartDarkActive,
  );
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(effectiveColor));

  if (stroke.tool === 'highlighter' && isSmartDarkInverted) {
    // Multiply hides light highlighters on dark paper -> use translucent SrcOver
    paint.setAlphaf(0.36);
    paint.setBlendMode(BlendMode.SrcOver);
  } else {
    paint.setAlphaf(stroke.opacity);
    paint.setBlendMode(stroke.blendMode === 'multiply' ? BlendMode.Multiply : BlendMode.SrcOver);
  }

  if (profile.usesVariableWidth) {
    const outline = buildVariableWidthOutline(stroke.points, stroke.width, stroke.tool);
    const svg = outlineToSvgPath(outline);
    if (!svg) return;
    const skPath = Skia.Path.MakeFromSVGString(svg);
    if (!skPath) return;

    paint.setStyle(PaintStyle.Fill);
    canvas.drawPath(skPath, paint);
    return;
  }

  const svg = buildSmoothCenterlineSvgPath(stroke.points);
  if (!svg) return;
  const skPath = Skia.Path.MakeFromSVGString(svg);
  if (!skPath) return;

  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(stroke.width);
  paint.setStrokeCap(stroke.tool === 'highlighter' ? StrokeCap.Square : StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  canvas.drawPath(skPath, paint);
}
