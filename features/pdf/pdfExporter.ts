/**
 * Vector PDF exporter for "I Love Notes" powered by pdf-lib.
 *
 * Flattens every page's paper background, vector template rulings (lined, grid,
 * dotted, Cornell, to-do), and crisp vector ink strokes (variable-width ribbons
 * for Fountain/Brush/Pencil, smooth centerlines with Multiply blend mode for
 * Highlighters) into a standards-compliant PDF document.
 */

import {browserPdfBytes} from '../../data/storage/browserPdf';
import {
  BlendMode,
  clip,
  degrees,
  endPath,
  LineCapStyle,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type {
  CanvasObject,
  ImageObjectPayload,
  Notebook,
  PageContent,
  PageMetadata,
  ShapeObjectPayload,
  Stroke,
  TableObjectPayload,
} from '../../data/models/types';
import {
  resolveCanonicalPdfPageImageUri,
  resolveManagedMediaUri,
} from '../../data/storage/mediaPaths';
import { buildShapeSvgPath } from '../../engine/ink/shapes';
import {
  buildCenterlineSvgPath,
  buildVariableWidthOutline,
  outlineToSvgPath,
  usesPenOutline,
} from '../../engine/ink/smoothing';
import { PAPER_PALETTES } from '../../ui/theme/tokens';
import { drawStickerOnPdfPage } from './stickerPdfDrawer';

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
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const loadedSourcePdfs = new Map<string, PDFDocument | null>();

  const loadSourcePdf = async (uri: string): Promise<PDFDocument | null> => {
    const liveUri = resolveManagedMediaUri(uri) ?? uri;
    if (loadedSourcePdfs.has(liveUri)) return loadedSourcePdfs.get(liveUri) ?? null;
    if (Platform.OS === 'web') {
      const source=await PDFDocument.load(await browserPdfBytes(liveUri));
      loadedSourcePdfs.set(liveUri,source);
      return source;
    }
    try {
      const file = new File(liveUri);
      if (!file.exists) {
        loadedSourcePdfs.set(liveUri, null);
        return null;
      }
      const bytes = await file.bytes();
      const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      loadedSourcePdfs.set(liveUri, srcDoc);
      return srcDoc;
    } catch {
      loadedSourcePdfs.set(liveUri, null);
      return null;
    }
  };

  for (const pageMeta of sortedPages) {
    let pdfPage: PDFPage | null = null;
    let effectivePageHeight = pageMeta.height;

    // Preserve original vector PDF page when exporting an imported PDF notebook!
    if (
      pageMeta.pdfSourcePath &&
      pageMeta.pdfPageIndex !== null &&
      pageMeta.pdfPageIndex !== undefined
    ) {
      const srcDoc = await loadSourcePdf(pageMeta.pdfSourcePath);
      if (srcDoc && pageMeta.pdfPageIndex < srcDoc.getPageCount()) {
        try {
          const [copied] = await pdfDoc.copyPages(srcDoc, [pageMeta.pdfPageIndex]);
          if (copied) {
            pdfPage = pdfDoc.addPage(copied);
            effectivePageHeight = pdfPage.getHeight();
          }
        } catch {
          pdfPage = null;
        }
      }
    }

    if (!pdfPage) {
      pdfPage = pdfDoc.addPage([pageMeta.width, pageMeta.height]);
      if (pageMeta.rotation !== 0) {
        pdfPage.setRotation(degrees(pageMeta.rotation));
      }

      const fallbackPdfImageUri =
        resolveManagedMediaUri(pageMeta.pdfImagePath) ??
        (pageMeta.pdfSourcePath ? resolveCanonicalPdfPageImageUri(pageMeta.id) : null);

      if (fallbackPdfImageUri && Platform.OS !== 'web') {
        try {
          const bgFile = new File(fallbackPdfImageUri);
          if (bgFile.exists) {
            const bgBytes = await bgFile.bytes();
            const embeddedBg = await pdfDoc.embedPng(bgBytes);
            pdfPage.drawImage(embeddedBg, {
              x: 0,
              y: 0,
              width: pageMeta.width,
              height: pageMeta.height,
            });
          } else {
            drawPaperTemplateToPdf(pdfPage, pageMeta);
          }
        } catch {
          drawPaperTemplateToPdf(pdfPage, pageMeta);
        }
      } else {
        drawPaperTemplateToPdf(pdfPage, pageMeta);
      }
    }

    const content = contentsByPageId[pageMeta.id];
    const objects = content?.objects ?? [];
    for (const obj of objects) {
      if (obj.type === 'table') {
        drawTableToPdf(pdfPage, obj, pageMeta, helvetica);
      } else if (obj.type === 'image') {
        await drawImageToPdf(pdfDoc, pdfPage, obj, effectivePageHeight);
      } else if (obj.type === 'shape') {
        drawShapeToPdf(pdfPage, obj, effectivePageHeight);
      } else if (obj.type === 'sticker') {
        drawStickerOnPdfPage(pdfPage, obj, effectivePageHeight, rgb, degrees);
      }
    }

    const strokes = content?.strokes ?? [];
    for (const stroke of strokes) {
      drawStrokeToPdf(pdfPage, stroke, effectivePageHeight);
    }
  }

  return pdfDoc.save();
}

function drawShapeToPdf(pdfPage: PDFPage, obj: CanvasObject, pageHeight: number): void {
  const payload = obj.payload as unknown as ShapeObjectPayload;
  if (!payload?.kind) return;
  const { x, y, width, height } = obj.transform;
  const svgPath = buildShapeSvgPath(
    payload.kind,
    x,
    y,
    width,
    height,
    payload.cornerRadius,
  );
  if (!svgPath) return;

  const isOpen = payload.kind === 'line' || payload.kind === 'arrow';
  const strokeRgb = parseHexToPdfRgb(payload.strokeColor || '#1A1B20');
  const fillRgb = !isOpen && payload.fillColor ? parseHexToPdfRgb(payload.fillColor) : undefined;
  const sw = Math.max(payload.strokeWidth || 2, 0.5);
  const dashArray =
    payload.strokeStyle === 'dashed'
      ? [sw * 3.5, sw * 2.2]
      : payload.strokeStyle === 'dotted'
        ? [sw * 0.8, sw * 2.2]
        : undefined;

  pdfPage.drawSvgPath(svgPath, {
    x: 0,
    y: pageHeight,
    scale: 1,
    color: fillRgb,
    opacity: fillRgb ? Math.max(0.05, Math.min(1, payload.fillOpacity ?? 0.25)) : undefined,
    borderColor: strokeRgb,
    borderWidth: sw,
    borderLineCap: LineCapStyle.Round,
    borderDashArray: dashArray,
  });
}

function drawTableToPdf(
  pdfPage: PDFPage,
  obj: CanvasObject,
  pageMeta: PageMetadata,
  font: PDFFont,
): void {
  const payload = obj.payload as unknown as TableObjectPayload;
  if (!payload || !payload.rows || !payload.cols) return;

  const { x, y, width, height } = obj.transform;
  const pdfBottomY = pageMeta.height - (y + height);
  const cellW = width / payload.cols;
  const cellH = height / payload.rows;
  const paper = PAPER_PALETTES[pageMeta.background] ?? PAPER_PALETTES.white;

  pdfPage.drawRectangle({
    x,
    y: pdfBottomY,
    width,
    height,
    color: parseHexToPdfRgb(paper.fill),
    borderColor: parseHexToPdfRgb(payload.borderColor || '#8A94A6'),
    borderWidth: 1,
  });

  if (payload.headerRow) {
    pdfPage.drawRectangle({
      x,
      y: pdfBottomY + height - cellH,
      width,
      height: cellH,
      color: parseHexToPdfRgb(payload.headerFill || '#FCE8EC'),
      opacity: 0.7,
    });
  }

  const borderRgb = parseHexToPdfRgb(payload.borderColor || '#8A94A6');
  for (let r = 1; r < payload.rows; r++) {
    const ly = pdfBottomY + height - r * cellH;
    pdfPage.drawLine({
      start: { x, y: ly },
      end: { x: x + width, y: ly },
      thickness: 0.85,
      color: borderRgb,
    });
  }
  for (let c = 1; c < payload.cols; c++) {
    const lx = x + c * cellW;
    pdfPage.drawLine({
      start: { x: lx, y: pdfBottomY },
      end: { x: lx, y: pdfBottomY + height },
      thickness: 0.85,
      color: borderRgb,
    });
  }

  const inkRgb = parseHexToPdfRgb(paper.defaultInk);
  payload.cells?.forEach((row, rIdx) => {
    row.forEach((cellText, cIdx) => {
      if (!cellText.trim()) return;
      const tx = x + cIdx * cellW + 5;
      const ty = pdfBottomY + height - (rIdx + 1) * cellH + cellH * 0.35;
      pdfPage.drawText(cellText.slice(0, 48), {
        x: tx,
        y: ty,
        size: 10,
        font,
        color: inkRgb,
      });
    });
  });
}

async function drawImageToPdf(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  obj: CanvasObject,
  pageHeight: number,
): Promise<void> {
  const payload = obj.payload as unknown as ImageObjectPayload;
  if (!payload?.uri || Platform.OS === 'web') return;
  try {
    const liveUri = resolveManagedMediaUri(payload.uri) ?? payload.uri;
    const file = new File(liveUri);
    if (!file.exists) return;
    const bytes = await file.bytes();
    const isPng = liveUri.toLowerCase().endsWith('.png');
    const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

    const destX = obj.transform.x;
    const destY = pageHeight - (obj.transform.y + obj.transform.height);
    const destW = obj.transform.width;
    const destH = obj.transform.height;
    const crop = payload.crop;

    if (crop) {
      const fullW = destW / Math.max(crop.width, 0.05);
      const fullH = destH / Math.max(crop.height, 0.05);
      const imgX = destX - crop.x * fullW;
      // PDF Y grows upward; crop.y is measured from top of image
      const imgY = destY - (1 - (crop.y + crop.height)) * fullH;

      pdfPage.pushOperators(
        pushGraphicsState(),
        rectangle(destX, destY, destW, destH),
        clip(),
        endPath(),
      );
      pdfPage.drawImage(embedded, {
        x: imgX,
        y: imgY,
        width: fullW,
        height: fullH,
      });
      pdfPage.pushOperators(popGraphicsState());
    } else {
      pdfPage.drawImage(embedded, {
        x: destX,
        y: destY,
        width: destW,
        height: destH,
        rotate: payload.rotation ? degrees(-payload.rotation) : undefined,
      });
    }
  } catch {
    // Skip unreadable/corrupt image gracefully during PDF export
  }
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

  const effect = stroke.inkEffect ?? 'solid';
  const color = parseHexToPdfRgb(stroke.color);
  const blendMode = stroke.blendMode === 'multiply' ? BlendMode.Multiply : BlendMode.Normal;

  if (effect === 'dotted' || effect === 'dashed') {
    const svgPath = buildCenterlineSvgPath(stroke.points, stroke.raw);
    if (!svgPath) return;
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: color,
      borderWidth: stroke.width,
      borderOpacity: stroke.opacity,
      borderLineCap: LineCapStyle.Round,
      borderDashArray:
        effect === 'dotted'
          ? [0.6, Math.max(stroke.width * 2.2, 4)]
          : [Math.max(stroke.width * 3.2, 7), Math.max(stroke.width * 2.0, 5)],
      blendMode,
    });
    return;
  }

  if (effect === 'neon') {
    const svgPath = buildCenterlineSvgPath(stroke.points, stroke.raw);
    if (!svgPath) return;
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: color,
      borderWidth: stroke.width * 2.2,
      borderOpacity: 0.3,
      borderLineCap: LineCapStyle.Round,
    });
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: color,
      borderWidth: stroke.width * 1.25,
      borderOpacity: 0.95,
      borderLineCap: LineCapStyle.Round,
    });
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: rgb(1, 1, 1),
      borderWidth: Math.max(1, stroke.width * 0.45),
      borderOpacity: 0.9,
      borderLineCap: LineCapStyle.Round,
    });
    return;
  }

  if (effect === 'outline') {
    const svgPath = buildCenterlineSvgPath(stroke.points, stroke.raw);
    if (!svgPath) return;
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: color,
      borderWidth: Math.max(stroke.width * 1.9, stroke.width + 3),
      borderLineCap: LineCapStyle.Round,
    });
    pdfPage.drawSvgPath(svgPath, {
      x: 0,
      y: pageHeight,
      scale: 1,
      borderColor: rgb(1, 1, 1),
      borderWidth: Math.max(1.2, stroke.width * 1.05),
      borderLineCap: LineCapStyle.Round,
    });
    return;
  }

  if (usesPenOutline(stroke)) {
    const outline = buildVariableWidthOutline(
      stroke.points, stroke.width, stroke.tool, stroke.raw, stroke.nibVersion === 2,
    );
    const svgPath = outlineToSvgPath(outline, !stroke.raw);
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

  const svgPath = buildCenterlineSvgPath(stroke.points, stroke.raw);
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
