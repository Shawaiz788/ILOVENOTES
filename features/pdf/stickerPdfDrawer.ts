/**
 * Pure `pdf-lib` vector sticker drawer for "I Love Notes".
 *
 * Converts every declarative `StickerPrimitive` (`rect`, `circle`, `ellipse`,
 * `line`, `polygon`, `path`, `text`) into crisp vector PDF paths with full
 * support for non-uniform scaling, horizontal flip (`flipX`), local & object
 * rotation, dashed strokes, tinting, and translucent opacity.
 */

import {
  degrees as defaultDegrees,
  LineCapStyle,
  rgb as defaultRgb,
  type PDFPage,
  type RGB,
  type Rotation,
} from 'pdf-lib';
import type { CanvasObject, StickerObjectPayload } from '../../data/models/types';
import {
  buildVectorTextSvgPath,
  ellipseToSvgPath,
  getStickerById,
  lineToSvgPath,
  polygonToSvgPath,
  rectToSvgPath,
  transformSvgPath,
  type StickerPoint,
  type StickerPrimitive,
} from '../../engine/ink/stickers';

function clampUnit(value: number | undefined, fallback = 1): number {
  const v = value ?? fallback;
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

function parseHexToRgb(
  hex: string,
  rgbFn: (red: number, green: number, blue: number) => RGB,
): RGB {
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
  return rgbFn(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  );
}

function mapLineCap(cap?: 'round' | 'butt' | 'square'): LineCapStyle {
  if (cap === 'butt') return LineCapStyle.Butt;
  if (cap === 'square') return LineCapStyle.Projecting;
  return LineCapStyle.Round;
}

function getPrimitiveLocalOrigin(p: StickerPrimitive): StickerPoint {
  if (p.rotateCx !== undefined && p.rotateCy !== undefined) {
    return { x: p.rotateCx, y: p.rotateCy };
  }
  switch (p.type) {
    case 'rect':
      return { x: p.x + p.width * 0.5, y: p.y + p.height * 0.5 };
    case 'circle':
      return { x: p.cx, y: p.cy };
    case 'ellipse':
      return { x: p.cx, y: p.cy };
    case 'line':
      return { x: (p.x1 + p.x2) * 0.5, y: (p.y1 + p.y2) * 0.5 };
    case 'text':
      return { x: p.x, y: p.y };
    case 'polygon': {
      if (p.points.length === 0) return { x: 0, y: 0 };
      let sx = 0;
      let sy = 0;
      for (const pt of p.points) {
        sx += pt.x;
        sy += pt.y;
      }
      return { x: sx / p.points.length, y: sy / p.points.length };
    }
    case 'path':
      return { x: 0, y: 0 };
  }
}

function primitiveToBaseSvgPath(p: StickerPrimitive): string {
  switch (p.type) {
    case 'rect':
      return rectToSvgPath(p.x, p.y, p.width, p.height, p.rx ?? 0, p.ry ?? p.rx ?? 0);
    case 'circle':
      return ellipseToSvgPath(p.cx, p.cy, p.r, p.r);
    case 'ellipse':
      return ellipseToSvgPath(p.cx, p.cy, p.rx, p.ry);
    case 'line':
      return lineToSvgPath(p.x1, p.y1, p.x2, p.y2);
    case 'polygon':
      return polygonToSvgPath(p.points);
    case 'path':
      return p.d;
    case 'text':
      return buildVectorTextSvgPath(
        p.text,
        p.x,
        p.y,
        p.fontSize,
        p.align ?? 'center',
        p.letterSpacing ?? 2.2,
      );
  }
}

/**
 * Draws a placed `CanvasObject` (`type === 'sticker'`) onto a `pdf-lib` page
 * as crisp, resolution-independent vector geometry.
 */
export function drawStickerOnPdfPage(
  pdfPage: PDFPage,
  obj: CanvasObject,
  pageHeight: number,
  rgbFn: (red: number, green: number, blue: number) => RGB = defaultRgb,
  degreesFn: (angle: number) => Rotation = defaultDegrees,
): void {
  if (obj.type !== 'sticker') return;
  const payload = obj.payload as unknown as StickerObjectPayload | undefined;
  if (!payload?.stickerId) return;

  const sticker = getStickerById(payload.stickerId);
  if (!sticker) return;

  const vw = Math.max(sticker.viewBox.width, 1);
  const vh = Math.max(sticker.viewBox.height, 1);
  const { x, y, width, height, rotation } = obj.transform;
  const safeW = Math.max(width, 2);
  const safeH = Math.max(height, 2);
  const scaleX = safeW / vw;
  const scaleY = safeH / vh;
  const strokeScale = Math.sqrt(scaleX * scaleY);

  const flipX = Boolean(payload.flipX);
  const stickerOpacity = clampUnit(payload.opacity, 1);
  const tintColor = payload.tintColor ?? null;

  const centerX = x + safeW * 0.5;
  const centerPdfY = pageHeight - (y + safeH * 0.5);
  // Screen-space clockwise rotation corresponds to negative counter-clockwise degrees in PDF space
  const pdfRotate = degreesFn(-(rotation || 0));

  for (const prim of sticker.primitives) {
    const basePath = primitiveToBaseSvgPath(prim);
    if (!basePath) continue;

    const localRotRad = prim.rotation ? (prim.rotation * Math.PI) / 180 : 0;
    const cosR = Math.cos(localRotRad);
    const sinR = Math.sin(localRotRad);
    const origin = localRotRad !== 0 ? getPrimitiveLocalOrigin(prim) : { x: 0, y: 0 };

    const centeredPath = transformSvgPath(basePath, (px, py) => {
      let lx = px;
      let ly = py;
      if (localRotRad !== 0) {
        const dx = lx - origin.x;
        const dy = ly - origin.y;
        lx = origin.x + dx * cosR - dy * sinR;
        ly = origin.y + dx * sinR + dy * cosR;
      }
      if (flipX) {
        lx = vw - lx;
      }
      return {
        x: lx * scaleX - safeW * 0.5,
        y: ly * scaleY - safeH * 0.5,
      };
    });

    if (!centeredPath) continue;

    const primOpacity = clampUnit(prim.opacity, 1) * stickerOpacity;

    if (prim.type === 'text') {
      const textColorHex = tintColor && prim.tintRole === 'stroke' ? tintColor : prim.color;
      const strokeOpacity = clampUnit(prim.strokeOpacity, 1) * primOpacity;
      const sw = Math.max(0.5, (prim.strokeWidth ?? Math.max(1.6, prim.fontSize * 0.16)) * strokeScale);

      pdfPage.drawSvgPath(centeredPath, {
        x: centerX,
        y: centerPdfY,
        scale: 1,
        rotate: pdfRotate,
        borderColor: parseHexToRgb(textColorHex, rgbFn),
        borderWidth: sw,
        borderOpacity: clampUnit(strokeOpacity, 1),
        borderLineCap: LineCapStyle.Round,
      });
      continue;
    }

    const rawFill = tintColor && prim.tintRole === 'fill' && prim.fill ? tintColor : prim.fill;
    const rawStroke =
      tintColor && prim.tintRole === 'stroke' && prim.stroke
        ? tintColor
        : prim.type === 'line'
          ? prim.stroke ?? '#1A1B20'
          : prim.stroke;

    const hasFill = Boolean(rawFill && rawFill !== 'none');
    const hasStroke = Boolean(rawStroke && rawStroke !== 'none');
    if (!hasFill && !hasStroke) continue;

    const fillRgb = hasFill && rawFill ? parseHexToRgb(rawFill, rgbFn) : undefined;
    const fillOpacity = hasFill ? clampUnit(prim.fillOpacity, 1) * primOpacity : undefined;

    const strokeRgb = hasStroke && rawStroke ? parseHexToRgb(rawStroke, rgbFn) : undefined;
    const strokeOpacity = hasStroke ? clampUnit(prim.strokeOpacity, 1) * primOpacity : undefined;
    const strokeWidth = hasStroke
      ? Math.max(0.35, (prim.strokeWidth ?? (prim.type === 'line' ? 2 : 1.5)) * strokeScale)
      : undefined;
    const dashArray =
      hasStroke && prim.strokeDasharray && prim.strokeDasharray.length >= 2
        ? prim.strokeDasharray.map((d) => Math.max(0.4, d * strokeScale))
        : undefined;

    pdfPage.drawSvgPath(centeredPath, {
      x: centerX,
      y: centerPdfY,
      scale: 1,
      rotate: pdfRotate,
      color: fillRgb,
      opacity: fillOpacity !== undefined ? clampUnit(fillOpacity, 1) : undefined,
      borderColor: strokeRgb,
      borderWidth: strokeWidth,
      borderOpacity: strokeOpacity !== undefined ? clampUnit(strokeOpacity, 1) : undefined,
      borderDashArray: dashArray,
      borderLineCap: hasStroke ? mapLineCap(prim.strokeLinecap) : undefined,
    });
  }
}
