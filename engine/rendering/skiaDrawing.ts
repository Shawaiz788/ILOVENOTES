/**
 * Skia Picture builder for "I Love Notes".
 *
 * Records a page's paper background, vector paper template (lined, grid, dotted,
 * Cornell, to-do), and ALL committed strokes into a single GPU-cached `SkPicture`.
 * Because committed strokes live in a cached Picture, drawing new ink on the live
 * overlay layer stays 60/120fps even with 10,000+ committed strokes on the page.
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
import type { PageMetadata, Stroke } from '../../data/models/types';
import { PAPER_PALETTES } from '../../ui/theme/tokens';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  outlineToSvgPath,
  TOOL_DEFAULTS,
} from '../ink/smoothing';

export function buildPagePicture(page: PageMetadata, strokes: Stroke[]): SkPicture {
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, page.width, page.height);
  const canvas = recorder.beginRecording(bounds);

  drawPaperBackground(canvas, page);
  drawPaperTemplate(canvas, page);

  for (let i = 0; i < strokes.length; i++) {
    drawCommittedStroke(canvas, strokes[i]!);
  }

  return recorder.finishRecordingAsPicture();
}

function drawPaperBackground(canvas: SkCanvas, page: PageMetadata): void {
  const paper = PAPER_PALETTES[page.background] ?? PAPER_PALETTES.white;
  const bgPaint = Skia.Paint();
  bgPaint.setColor(Skia.Color(paper.fill));
  bgPaint.setStyle(PaintStyle.Fill);
  canvas.drawRect(Skia.XYWHRect(0, 0, page.width, page.height), bgPaint);
}

function drawPaperTemplate(canvas: SkCanvas, page: PageMetadata): void {
  if (page.templateId === 'blank') return;

  const paper = PAPER_PALETTES[page.background] ?? PAPER_PALETTES.white;
  const { width, height, lineSpacing } = page;
  const step = Math.max(lineSpacing || 28, 12);

  const linePaint = Skia.Paint();
  linePaint.setColor(Skia.Color(paper.lineColor));
  linePaint.setStyle(PaintStyle.Stroke);
  linePaint.setStrokeWidth(0.8);
  linePaint.setAntiAlias(true);

  const marginPaint = Skia.Paint();
  marginPaint.setColor(Skia.Color(paper.marginColor));
  marginPaint.setStyle(PaintStyle.Stroke);
  marginPaint.setStrokeWidth(1.0);
  marginPaint.setAntiAlias(true);

  const dotPaint = Skia.Paint();
  dotPaint.setColor(Skia.Color(paper.dotColor));
  dotPaint.setStyle(PaintStyle.Fill);
  dotPaint.setAntiAlias(true);

  const topHeader = 72;
  const sideMargin = 40;

  if (page.templateId === 'lined') {
    for (let y = topHeader; y < height - 32; y += step) {
      canvas.drawLine(sideMargin, y, width - sideMargin, y, linePaint);
    }
    canvas.drawLine(sideMargin + 36, 0, sideMargin + 36, height, marginPaint);
  } else if (page.templateId === 'grid') {
    for (let x = step; x < width; x += step) {
      canvas.drawLine(x, 0, x, height, linePaint);
    }
    for (let y = step; y < height; y += step) {
      canvas.drawLine(0, y, width, y, linePaint);
    }
  } else if (page.templateId === 'dotted') {
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) {
        canvas.drawCircle(x, y, 1.15, dotPaint);
      }
    }
  } else if (page.templateId === 'cornell') {
    const cueX = width * 0.28;
    const summaryTop = height - 120;

    for (let y = topHeader; y < summaryTop; y += step) {
      canvas.drawLine(cueX, y, width - 24, y, linePaint);
    }
    canvas.drawLine(24, topHeader, width - 24, topHeader, marginPaint);
    canvas.drawLine(cueX, topHeader, cueX, summaryTop, marginPaint);
    canvas.drawLine(24, summaryTop, width - 24, summaryTop, marginPaint);
  } else if (page.templateId === 'todo') {
    const checkX = sideMargin + 8;
    const boxSize = 12;
    for (let y = topHeader; y < height - 36; y += step * 1.25) {
      canvas.drawRect(Skia.XYWHRect(checkX, y - boxSize - 1, boxSize, boxSize), marginPaint);
      canvas.drawLine(checkX + boxSize + 12, y, width - sideMargin, y, linePaint);
    }
  }
}

function drawCommittedStroke(canvas: SkCanvas, stroke: Stroke): void {
  if (stroke.points.length === 0) return;

  const profile = TOOL_DEFAULTS[stroke.tool];
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(stroke.color));
  paint.setAlphaf(stroke.opacity);
  paint.setBlendMode(stroke.blendMode === 'multiply' ? BlendMode.Multiply : BlendMode.SrcOver);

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
