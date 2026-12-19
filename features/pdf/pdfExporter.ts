/**
 * Vector PDF exporter for "I Love Notes" powered by pdf-lib.
 *
 * Flattens every page's paper background, vector template rulings (lined, grid,
 * dotted, Cornell, to-do), and crisp vector ink strokes (variable-width ribbons
 * for Fountain/Brush/Pencil, smooth centerlines with Multiply blend mode for
 * Highlighters) into a standards-compliant PDF document.
 */

import { BlendMode, degrees, LineCapStyle, PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { Notebook, PageContent, PageMetadata, Stroke } from '../../data/models/types';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  outlineToSvgPath,
  TOOL_DEFAULTS,
} from '../../engine/ink/smoothing';
import { PAPER_PALETTES } from '../../ui/theme/tokens';

export interface PdfExportResult {
  fileUri: string | null;
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  shared: boolean;
}

export function parseHexToPdfRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const int = parseInt(full, 16);
  const r = ((int >> 16) & 255) / 255;
  const g = ((int >> 8) & 255) / 255;
  const b = (int & 255) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  );
}

/**
 * Pure PDF byte generator — safe to run in React Native, Web, and Node/Jest.
 */
export async function buildNotebookPdfBytes(
  notebook: Pick<Notebook, 'title'>,
  pages: PageMetadata[],
  contentsByPageId: Record<string, PageContent>,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(notebook.title || 'I Love Notes');
  pdfDoc.setCreator('I Love Notes');
  pdfDoc.setProducer('I Love Notes Vector PDF Engine');
  pdfDoc.setCreationDate(new Date());

  const sortedPages = pages.slice().sort((a, b) => a.pageIndex - b.pageIndex);

  for (const pageMeta of sortedPages) {
    const pdfPage = pdfDoc.addPage([pageMeta.width, pageMeta.height]);
    if (pageMeta.rotation !== 0) {
      pdfPage.setRotation(degrees(pageMeta.rotation));
    }

    drawPaperTemplateToPdf(pdfPage, pageMeta);

    const content = contentsByPageId[pageMeta.id];
    const strokes = content?.strokes ?? [];

    // Render highlighters first (underneath dark ink) or in chronological order
    for (const stroke of strokes) {
      drawStrokeToPdf(pdfPage, stroke, pageMeta.height);
    }
  }

  return pdfDoc.save();
}

function drawPaperTemplateToPdf(pdfPage: PDFPage, page: PageMetadata): void {
  const paper = PAPER_PALETTES[page.background] ?? PAPER_PALETTES.white;
  const { width, height, lineSpacing } = page;
  const step = Math.max(lineSpacing || 28, 12);

  // Fill background
  pdfPage.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: parseHexToPdfRgb(paper.fill),
  });

  if (page.templateId === 'blank') return;

  const lineColor = parseHexToPdfRgb(paper.lineColor);
  const dotColor = parseHexToPdfRgb(paper.dotColor);
  const marginColor = parseHexToPdfRgb(paper.marginColor);

  const topHeader = 72;
  const sideMargin = 40;

  if (page.templateId === 'lined') {
    for (let yTop = topHeader; yTop < height - 32; yTop += step) {
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: sideMargin, y: pdfY },
        end: { x: width - sideMargin, y: pdfY },
        thickness: 0.7,
        color: lineColor,
      });
    }
    // Vertical left margin rule
    pdfPage.drawLine({
      start: { x: sideMargin + 36, y: 0 },
      end: { x: sideMargin + 36, y: height },
      thickness: 0.85,
      color: marginColor,
    });
  } else if (page.templateId === 'grid') {
    for (let x = step; x < width; x += step) {
      pdfPage.drawLine({
        start: { x, y: 0 },
        end: { x, y: height },
        thickness: 0.55,
        color: lineColor,
      });
    }
    for (let yTop = step; yTop < height; yTop += step) {
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: 0, y: pdfY },
        end: { x: width, y: pdfY },
        thickness: 0.55,
        color: lineColor,
      });
    }
  } else if (page.templateId === 'dotted') {
    for (let x = step; x < width; x += step) {
      for (let yTop = step; yTop < height; yTop += step) {
        pdfPage.drawCircle({
          x,
          y: height - yTop,
          size: 1.05,
          color: dotColor,
        });
      }
    }
  } else if (page.templateId === 'cornell') {
    const cueX = width * 0.28;
    const summaryTop = height - 120;

    // Horizontal writing lines inside the notes area
    for (let yTop = topHeader; yTop < summaryTop; yTop += step) {
      const pdfY = height - yTop;
      pdfPage.drawLine({
        start: { x: cueX, y: pdfY },
        end: { x: width - 24, y: pdfY },
        thickness: 0.65,
        color: lineColor,
      });
    }

    // Header divider
    pdfPage.drawLine({
      start: { x: 24, y: height - topHeader },
      end: { x: width - 24, y: height - topHeader },
      thickness: 1.1,
      color: marginColor,
    });

    // Cue column divider
    pdfPage.drawLine({
      start: { x: cueX, y: height - summaryTop },
      end: { x: cueX, y: height - topHeader },
      thickness: 1.1,
      color: marginColor,
    });

    // Summary box divider
    pdfPage.drawLine({
      start: { x: 24, y: height - summaryTop },
      end: { x: width - 24, y: height - summaryTop },
      thickness: 1.1,
      color: marginColor,
    });
  } else if (page.templateId === 'todo') {
    const checkX = sideMargin + 8;
    const boxSize = 12;
    for (let yTop = topHeader; yTop < height - 36; yTop += step * 1.25) {
      const pdfY = height - yTop;
      pdfPage.drawRectangle({
        x: checkX,
        y: pdfY + 2,
        width: boxSize,
        height: boxSize,
        borderWidth: 0.9,
        borderColor: marginColor,
      });
      pdfPage.drawLine({
        start: { x: checkX + boxSize + 12, y: pdfY },
        end: { x: width - sideMargin, y: pdfY },
        thickness: 0.7,
        color: lineColor,
      });
    }
  }
}

function drawStrokeToPdf(pdfPage: PDFPage, stroke: Stroke, pageHeight: number): void {
  if (stroke.points.length === 0) return;

  const profile = TOOL_DEFAULTS[stroke.tool];
  const color = parseHexToPdfRgb(stroke.color);
  const blendMode = stroke.blendMode === 'multiply' ? BlendMode.Multiply : BlendMode.Normal;

  if (profile.usesVariableWidth) {
    const outline = buildVariableWidthOutline(stroke.points, stroke.width, stroke.tool);
    const svgPath = outlineToSvgPath(outline);
    if (!svgPath) return;

    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      color,
      opacity: stroke.opacity,
      blendMode,
    });
    return;
  }

  const svgPath = buildSmoothCenterlineSvgPath(stroke.points);
  if (!svgPath) return;

  pdfPage.drawSvgPath(svgPath, {
    x: 0,
    y: pageHeight,
    scale: 1,
    borderColor: color,
    borderWidth: stroke.width,
    borderOpacity: stroke.opacity,
    borderLineCap: stroke.tool === 'highlighter' ? LineCapStyle.Projecting : LineCapStyle.Round,
    blendMode,
  });
}

function sanitizeFileName(title: string): string {
  const cleaned = title
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return `${cleaned || 'I_Love_Notes'}.pdf`;
}

/**
 * Generates a vector PDF file in local cache storage and presents the native
 * OS share sheet (or browser download on web).
 */
export async function exportNotebookToPdf(
  notebook: Notebook,
  pages: PageMetadata[],
  contentsByPageId: Record<string, PageContent>,
): Promise<PdfExportResult> {
  const bytes = await buildNotebookPdfBytes(notebook, pages, contentsByPageId);
  const fileName = sanitizeFileName(notebook.title);

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    return {
      fileUri: null,
      fileName,
      pageCount: pages.length,
      sizeBytes: bytes.byteLength,
      shared: true,
    };
  }

  const exportDir = new Directory(Paths.cache, 'exports');
  if (!exportDir.exists) {
    exportDir.create({ idempotent: true, intermediates: true });
  }

  const outFile = new File(exportDir, fileName);
  await outFile.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(outFile.uri, {
      mimeType: 'application/pdf',
      dialogTitle: `Export ${notebook.title}`,
      UTI: 'com.adobe.pdf',
    });
  }

  return {
    fileUri: outFile.uri,
    fileName,
    pageCount: pages.length,
    sizeBytes: bytes.byteLength,
    shared: canShare,
  };
}
