/**
 * Production vector stationery Sticker Library for "I Love Notes".
 *
 * Inspired by Goodnotes Elements & CollaNote Stickers — 70 original, crisp
 * vector stationery stickers organized across 7 curated packs:
 *   1. Washi Tape (10)
 *   2. Study & Notes (10)
 *   3. Sticky Notes (9)
 *   4. Planner & Habits (10)
 *   5. Arrows & Callouts (10)
 *   6. Hearts & Aesthetic (11)
 *   7. Badges & Stationery (10)
 *
 * Zero React Native dependencies so react-native-svg previews, GPU Skia canvas
 * rendering, Web fallback, and pdf-lib vector PDF export share 100% identical
 * vector geometry (including crisp geometric vector lettering with no .ttf
 * font dependencies).
 */

import type { StickerCategoryId } from '../../data/models/types';

export interface StickerPoint {
  x: number;
  y: number;
}

export interface StickerPrimitiveCommon {
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  strokeDasharray?: number[];
  strokeLinecap?: 'round' | 'butt' | 'square';
  strokeLinejoin?: 'round' | 'miter' | 'bevel';
  opacity?: number;
  /** Optional local rotation in degrees around (rotateCx, rotateCy) */
  rotation?: number;
  rotateCx?: number;
  rotateCy?: number;
  /** Optional tint hook when StickerObjectPayload.tintColor is applied */
  tintRole?: 'fill' | 'stroke';
}

export type StickerPrimitive =
  | (StickerPrimitiveCommon & {
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      ry?: number;
    })
  | (StickerPrimitiveCommon & {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
    })
  | (StickerPrimitiveCommon & {
      type: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
    })
  | (StickerPrimitiveCommon & {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    })
  | (StickerPrimitiveCommon & {
      type: 'path';
      d: string;
    })
  | (StickerPrimitiveCommon & {
      type: 'polygon';
      points: StickerPoint[];
    })
  | (StickerPrimitiveCommon & {
      type: 'text';
      text: string;
      /** Anchor X (center when align === 'center') */
      x: number;
      /** Vertical center Y */
      y: number;
      /** Glyph height in viewBox units */
      fontSize: number;
      color: string;
      align?: 'left' | 'center' | 'right';
      letterSpacing?: number;
    });

export interface StickerDefinition {
  id: string;
  categoryId: StickerCategoryId;
  label: string;
  viewBox: { width: number; height: number };
  defaultWidth: number;
  defaultHeight: number;
  tags: string[];
  primitives: StickerPrimitive[];
}

export interface StickerCategoryMeta {
  id: StickerCategoryId;
  label: string;
  shortLabel: string;
  emoji: string;
  accent: string;
  softBg: string;
}

export const STICKER_CATEGORIES: readonly StickerCategoryMeta[] = [
  {
    id: 'washi',
    label: 'Washi Tape',
    shortLabel: 'Washi',
    emoji: '🎀',
    accent: '#E2556E',
    softBg: 'rgba(226, 85, 110, 0.12)',
  },
  {
    id: 'study',
    label: 'Study & Notes',
    shortLabel: 'Study',
    emoji: '📚',
    accent: '#3B6CC9',
    softBg: 'rgba(59, 108, 201, 0.12)',
  },
  {
    id: 'sticky',
    label: 'Sticky Notes',
    shortLabel: 'Sticky',
    emoji: '🗒️',
    accent: '#D48A29',
    softBg: 'rgba(212, 138, 41, 0.13)',
  },
  {
    id: 'planner',
    label: 'Planner & Habits',
    shortLabel: 'Planner',
    emoji: '📅',
    accent: '#3E7D63',
    softBg: 'rgba(62, 125, 99, 0.12)',
  },
  {
    id: 'arrows',
    label: 'Arrows & Callouts',
    shortLabel: 'Arrows',
    emoji: '↪️',
    accent: '#7D5BA6',
    softBg: 'rgba(125, 91, 166, 0.12)',
  },
  {
    id: 'cute',
    label: 'Hearts & Aesthetic',
    shortLabel: 'Cute',
    emoji: '✨',
    accent: '#E66884',
    softBg: 'rgba(230, 104, 132, 0.12)',
  },
  {
    id: 'badges',
    label: 'Badges & Stationery',
    shortLabel: 'Badges',
    emoji: '🏅',
    accent: '#C96D4B',
    softBg: 'rgba(201, 109, 75, 0.12)',
  },
] as const;

// ============================================================================
// Pure Vector Geometry & Geometric Stroke Font Helpers
// ============================================================================

function f(n: number): string {
  return Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '0';
}

export function polygonToSvgPath(points: readonly StickerPoint[]): string {
  if (points.length === 0) return '';
  const parts: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i]!;
    parts.push(`${i === 0 ? 'M' : 'L'} ${f(pt.x)} ${f(pt.y)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export function rectToSvgPath(
  x: number,
  y: number,
  width: number,
  height: number,
  rx = 0,
  ry = rx,
): string {
  const w = Math.max(width, 0);
  const h = Math.max(height, 0);
  const rX = Math.min(Math.max(rx, 0), w * 0.5);
  const rY = Math.min(Math.max(ry, 0), h * 0.5);
  if (rX <= 0.01 && rY <= 0.01) {
    return `M ${f(x)} ${f(y)} L ${f(x + w)} ${f(y)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`;
  }
  const kx = rX * 0.55228475;
  const ky = rY * 0.55228475;
  return [
    `M ${f(x + rX)} ${f(y)}`,
    `L ${f(x + w - rX)} ${f(y)}`,
    `C ${f(x + w - rX + kx)} ${f(y)} ${f(x + w)} ${f(y + rY - ky)} ${f(x + w)} ${f(y + rY)}`,
    `L ${f(x + w)} ${f(y + h - rY)}`,
    `C ${f(x + w)} ${f(y + h - rY + ky)} ${f(x + w - rX + kx)} ${f(y + h)} ${f(x + w - rX)} ${f(y + h)}`,
    `L ${f(x + rX)} ${f(y + h)}`,
    `C ${f(x + rX - kx)} ${f(y + h)} ${f(x)} ${f(y + h - rY + ky)} ${f(x)} ${f(y + h - rY)}`,
    `L ${f(x)} ${f(y + rY)}`,
    `C ${f(x)} ${f(y + rY - ky)} ${f(x + rX - kx)} ${f(y)} ${f(x + rX)} ${f(y)}`,
    'Z',
  ].join(' ');
}

export function ellipseToSvgPath(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * 0.55228475;
  const ky = ry * 0.55228475;
  return [
    `M ${f(cx)} ${f(cy - ry)}`,
    `C ${f(cx + kx)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ky)} ${f(cx + rx)} ${f(cy)}`,
    `C ${f(cx + rx)} ${f(cy + ky)} ${f(cx + kx)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)}`,
    `C ${f(cx - kx)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ky)} ${f(cx - rx)} ${f(cy)}`,
    `C ${f(cx - rx)} ${f(cy - ky)} ${f(cx - kx)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}`,
    'Z',
  ].join(' ');
}

export function lineToSvgPath(x1: number, y1: number, x2: number, y2: number): string {
  return `M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)}`;
}

/**
 * Transforms an absolute SVG path (`M`, `L`, `Q`, `C`, `Z`) through an arbitrary
 * 2D point mapping function. Because lines, quadratic, and cubic Beziers are
 * affine-invariant, mapping control points yields 100% exact rotated, flipped,
 * and non-uniformly scaled vector paths for PDF & canvas export.
 */
export function transformSvgPath(
  d: string,
  mapPoint: (x: number, y: number) => StickerPoint,
): string {
  const tokens = d.match(/[MLQCZmlqcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
  if (!tokens || tokens.length === 0) return '';

  const out: string[] = [];
  let i = 0;
  let cmd = '';

  const readPair = (): StickerPoint | null => {
    const sx = tokens[i];
    const sy = tokens[i + 1];
    if (sx === undefined || sy === undefined) return null;
    i += 2;
    return mapPoint(parseFloat(sx), parseFloat(sy));
  };

  while (i < tokens.length) {
    const tok = tokens[i]!;
    if (/^[MLQCZmlqcz]$/.test(tok)) {
      cmd = tok.toUpperCase();
      i += 1;
      if (cmd === 'Z') {
        out.push('Z');
      }
      continue;
    }

    if (cmd === 'M' || cmd === 'L') {
      const p = readPair();
      if (!p) break;
      out.push(`${cmd} ${f(p.x)} ${f(p.y)}`);
      if (cmd === 'M') cmd = 'L';
    } else if (cmd === 'Q') {
      const c = readPair();
      const p = readPair();
      if (!c || !p) break;
      out.push(`Q ${f(c.x)} ${f(c.y)} ${f(p.x)} ${f(p.y)}`);
    } else if (cmd === 'C') {
      const c1 = readPair();
      const c2 = readPair();
      const p = readPair();
      if (!c1 || !c2 || !p) break;
      out.push(`C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p.x)} ${f(p.y)}`);
    } else {
      i += 1;
    }
  }

  return out.join(' ');
}

interface VectorGlyph {
  w: number;
  d: string;
}

/**
 * Crisp geometric rounded monoline stationery font on a 14-unit tall coordinate grid.
 * Uses only absolute M / L / C commands so SVG, Skia, and pdf-lib render 100%
 * identically with zero external .ttf font files required.
 */
const VECTOR_GLYPHS: Record<string, VectorGlyph> = {
  A: { w: 10, d: 'M 0.6 14 L 5 0 L 9.4 14 M 2.2 9.6 L 7.8 9.6' },
  B: {
    w: 9.2,
    d: 'M 1 0 L 1 14 M 1 0 L 5.6 0 C 8.4 0 8.4 6.6 5.4 6.6 L 1 6.6 M 5.4 6.6 C 8.9 6.6 8.9 14 5.6 14 L 1 14',
  },
  C: {
    w: 9.2,
    d: 'M 8.6 3 C 7.5 0.6 5.4 0 3.8 0.4 C 1.2 1.2 0.7 4.2 0.7 7 C 0.7 9.8 1.2 12.8 3.8 13.6 C 5.4 14 7.5 13.4 8.6 11',
  },
  D: {
    w: 9.4,
    d: 'M 1 0 L 1 14 L 4.8 14 C 8.6 14 8.8 10.2 8.8 7 C 8.8 3.8 8.6 0 4.8 0 L 1 0',
  },
  E: { w: 8.4, d: 'M 7.8 0 L 1 0 L 1 14 L 7.8 14 M 1 7 L 6.6 7' },
  F: { w: 8.2, d: 'M 7.6 0 L 1 0 L 1 14 M 1 7 L 6.4 7' },
  G: {
    w: 9.8,
    d: 'M 8.8 3 C 7.6 0.6 5.6 0 4 0.4 C 1.2 1.2 0.7 4.2 0.7 7 C 0.7 9.8 1.2 12.8 4 13.6 C 6.2 14.2 8.6 13.2 9 10 L 9 7.4 L 5.2 7.4',
  },
  H: { w: 9.2, d: 'M 1 0 L 1 14 M 8.2 0 L 8.2 14 M 1 7 L 8.2 7' },
  I: { w: 5.2, d: 'M 0.8 0 L 4.4 0 M 2.6 0 L 2.6 14 M 0.8 14 L 4.4 14' },
  J: { w: 8.2, d: 'M 7.2 0 L 7.2 9.8 C 7.2 13 5.4 14 3.6 14 C 1.8 14 0.9 12.6 0.6 10.8' },
  K: { w: 9.2, d: 'M 1 0 L 1 14 M 8.4 0 L 1.2 7.4 L 8.6 14' },
  L: { w: 7.8, d: 'M 1 0 L 1 14 L 7.4 14' },
  M: { w: 11.4, d: 'M 0.8 14 L 0.8 0 L 5.7 8.4 L 10.6 0 L 10.6 14' },
  N: { w: 9.2, d: 'M 1 14 L 1 0 L 8.2 14 L 8.2 0' },
  O: {
    w: 9.8,
    d: 'M 4.9 0 C 8.2 0 9.1 3.2 9.1 7 C 9.1 10.8 8.2 14 4.9 14 C 1.6 14 0.7 10.8 0.7 7 C 0.7 3.2 1.6 0 4.9 0',
  },
  P: { w: 8.8, d: 'M 1 14 L 1 0 L 5.2 0 C 8.4 0 8.4 7.4 5.2 7.4 L 1 7.4' },
  Q: {
    w: 9.8,
    d: 'M 4.9 0 C 8.2 0 9.1 3.2 9.1 7 C 9.1 10.8 8.2 14 4.9 14 C 1.6 14 0.7 10.8 0.7 7 C 0.7 3.2 1.6 0 4.9 0 M 6 10.2 L 9.4 14.2',
  },
  R: {
    w: 9.2,
    d: 'M 1 14 L 1 0 L 5.2 0 C 8.4 0 8.4 7.2 5.2 7.2 L 1 7.2 M 5 7.2 L 8.6 14',
  },
  S: {
    w: 8.8,
    d: 'M 8 2.8 C 7.2 0.5 5.3 0 3.7 0.2 C 1.4 0.6 0.8 2.2 0.8 3.6 C 0.8 5.4 2.4 6.2 4.7 6.8 C 7.2 7.5 8.4 8.6 8.4 10.6 C 8.4 12.8 6.6 14 4.3 14 C 2.3 14 1.1 13 0.6 11.4',
  },
  T: { w: 8.8, d: 'M 0.4 0 L 8.4 0 M 4.4 0 L 4.4 14' },
  U: {
    w: 9.2,
    d: 'M 1 0 L 1 9.4 C 1 12.6 2.5 14 4.6 14 C 6.7 14 8.2 12.6 8.2 9.4 L 8.2 0',
  },
  V: { w: 9.4, d: 'M 0.6 0 L 4.7 14 L 8.8 0' },
  W: { w: 11.8, d: 'M 0.6 0 L 3.1 14 L 5.9 5.2 L 8.7 14 L 11.2 0' },
  X: { w: 9.2, d: 'M 0.8 0 L 8.4 14 M 8.4 0 L 0.8 14' },
  Y: { w: 9.2, d: 'M 0.8 0 L 4.6 6.8 L 8.4 0 M 4.6 6.8 L 4.6 14' },
  Z: { w: 8.8, d: 'M 0.8 0 L 8 0 L 0.8 14 L 8 14' },
  '0': {
    w: 9.2,
    d: 'M 4.6 0 C 7.6 0 8.5 3.2 8.5 7 C 8.5 10.8 7.6 14 4.6 14 C 1.6 14 0.7 10.8 0.7 7 C 0.7 3.2 1.6 0 4.6 0',
  },
  '1': { w: 6.4, d: 'M 1.2 3.2 L 3.7 0 L 3.7 14 M 1 14 L 5.8 14' },
  '2': {
    w: 8.8,
    d: 'M 1 3.4 C 1.4 0.8 3.2 0 4.9 0 C 7 0 8.2 1.6 8.2 3.6 C 8.2 5.8 6.2 7.6 1 14 L 8.4 14',
  },
  '3': {
    w: 8.8,
    d: 'M 1.2 2.4 C 2.2 0.5 4.1 0 5.6 0.2 C 7.4 0.5 8.2 1.8 8.2 3.4 C 8.2 5.4 6.6 6.6 4.3 6.8 C 7 7 8.4 8.4 8.4 10.6 C 8.4 12.8 6.6 14 4.5 14 C 2.5 14 1.3 13.2 0.8 11.8',
  },
  '4': { w: 9.2, d: 'M 6.6 14 L 6.6 0 L 0.8 9.6 L 8.6 9.6' },
  '5': {
    w: 8.8,
    d: 'M 7.8 0 L 1.6 0 L 1.2 6.2 C 2.4 5.2 3.9 5 5.3 5.2 C 7.4 5.6 8.4 7.4 8.4 9.8 C 8.4 12.4 6.6 14 4.3 14 C 2.3 14 1.2 13 0.8 11.6',
  },
  '6': {
    w: 8.8,
    d: 'M 7.6 2.2 C 6.6 0.4 4.9 0 3.5 0.6 C 1.4 1.6 0.8 4.8 0.8 8.4 C 0.8 12.2 2.5 14 4.9 14 C 7.2 14 8.4 12.2 8.4 9.8 C 8.4 7.4 6.8 6 4.7 6 C 2.8 6 1.4 7 0.8 8.6',
  },
  '7': { w: 8.8, d: 'M 0.8 0 L 8.2 0 L 3 14' },
  '8': {
    w: 8.8,
    d: 'M 4.4 6.8 C 2.2 6.8 1.2 5.4 1.2 3.5 C 1.2 1.4 2.6 0 4.4 0 C 6.2 0 7.6 1.4 7.6 3.5 C 7.6 5.4 6.6 6.8 4.4 6.8 C 1.8 6.8 0.8 8.4 0.8 10.6 C 0.8 12.8 2.4 14 4.4 14 C 6.4 14 8 12.8 8 10.6 C 8 8.4 7 6.8 4.4 6.8',
  },
  '9': {
    w: 8.8,
    d: 'M 1.2 11.8 C 2.2 13.6 3.9 14 5.3 13.4 C 7.4 12.4 8 9.2 8 5.6 C 8 1.8 6.3 0 3.9 0 C 1.6 0 0.4 1.8 0.4 4.2 C 0.4 6.6 2 8 4.1 8 C 6 8 7.4 7 8 5.4',
  },
  '!': { w: 3.6, d: 'M 1.8 0 L 1.8 9.5 M 1.8 13.3 L 1.8 13.9' },
  '?': {
    w: 8.4,
    d: 'M 1.2 3.4 C 1.4 1 3 0 4.7 0 C 6.8 0 7.8 1.6 7.8 3.4 C 7.8 5.6 5.2 6.4 4.4 8.2 L 4.4 9.7 M 4.4 13.3 L 4.4 13.9',
  },
  '+': { w: 8.8, d: 'M 4.4 2.5 L 4.4 11.5 M 0.5 7 L 8.3 7' },
  '-': { w: 6.6, d: 'M 1 7 L 5.6 7' },
  '%': {
    w: 11,
    d: 'M 9.6 0.6 L 1.4 13.4 M 2.6 0.8 C 4 0.8 4.4 2 4.4 3 C 4.4 4 4 5.2 2.6 5.2 C 1.2 5.2 0.8 4 0.8 3 C 0.8 2 1.2 0.8 2.6 0.8 M 8.4 8.8 C 9.8 8.8 10.2 10 10.2 11 C 10.2 12 9.8 13.2 8.4 13.2 C 7 13.2 6.6 12 6.6 11 C 6.6 10 7 8.8 8.4 8.8',
  },
  '(': { w: 4.8, d: 'M 3.8 0 C 1.4 3.2 1.4 10.8 3.8 14' },
  ')': { w: 4.8, d: 'M 1 0 C 3.4 3.2 3.4 10.8 1 14' },
  ':': { w: 3.6, d: 'M 1.8 4.2 L 1.8 4.8 M 1.8 11.2 L 1.8 11.8' },
  '.': { w: 3.6, d: 'M 1.8 13.3 L 1.8 13.9' },
  '/': { w: 7, d: 'M 6.2 0.4 L 0.8 13.6' },
  ' ': { w: 5.2, d: '' },
};

/**
 * Converts a short stationery label into a crisp single SVG stroke path.
 */
export function buildVectorTextSvgPath(
  text: string,
  x: number,
  y: number,
  fontSize: number,
  align: 'left' | 'center' | 'right' = 'center',
  letterSpacing = 2.2,
): string {
  const upper = text.toUpperCase();
  if (!upper.length) return '';

  const scale = fontSize / 14;
  const glyphs: VectorGlyph[] = [];
  let totalUnscaledW = 0;

  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i]!;
    const g = VECTOR_GLYPHS[ch] ?? VECTOR_GLYPHS[' ']!;
    glyphs.push(g);
    totalUnscaledW += g.w;
    if (i < upper.length - 1) {
      totalUnscaledW += letterSpacing;
    }
  }

  const totalW = totalUnscaledW * scale;
  let cursorX = align === 'center' ? x - totalW * 0.5 : align === 'right' ? x - totalW : x;
  const topY = y - fontSize * 0.5;
  const segments: string[] = [];

  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i]!;
    if (g.d) {
      const originX = cursorX;
      segments.push(
        transformSvgPath(g.d, (gx, gy) => ({
          x: originX + gx * scale,
          y: topY + gy * scale,
        })),
      );
    }
    cursorX += (g.w + letterSpacing) * scale;
  }

  return segments.join(' ');
}

// ============================================================================
// Decorative Stationery Path Generators
// ============================================================================

function buildStarPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes = 5,
  startAngleDeg = -90,
): StickerPoint[] {
  const pts: StickerPoint[] = [];
  const startRad = (startAngleDeg * Math.PI) / 180;
  for (let i = 0; i < spikes * 2; i++) {
    const a = startRad + (i * Math.PI) / spikes;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function buildScallopCirclePath(
  cx: number,
  cy: number,
  baseR: number,
  lobes = 16,
  amp = 3.2,
): string {
  const parts: string[] = [];
  for (let i = 0; i < lobes; i++) {
    const a0 = (i / lobes) * Math.PI * 2;
    const aMid = ((i + 0.5) / lobes) * Math.PI * 2;
    const a1 = ((i + 1) / lobes) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * (baseR - amp * 0.45);
    const y0 = cy + Math.sin(a0) * (baseR - amp * 0.45);
    const xc = cx + Math.cos(aMid) * (baseR + amp * 1.4);
    const yc = cy + Math.sin(aMid) * (baseR + amp * 1.4);
    const x1 = cx + Math.cos(a1) * (baseR - amp * 0.45);
    const y1 = cy + Math.sin(a1) * (baseR - amp * 0.45);
    if (i === 0) parts.push(`M ${f(x0)} ${f(y0)}`);
    parts.push(`Q ${f(xc)} ${f(yc)} ${f(x1)} ${f(y1)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

/** Authentic torn zig-zag paper tape silhouette */
function buildWashiTapePath(w: number, h: number, jag = 5, teeth = 6): string {
  const pts: string[] = [`M ${f(jag)} 2`, `L ${f(w - jag)} 2`];
  const step = (h - 4) / teeth;
  // Right torn edge (top -> bottom)
  for (let i = 0; i < teeth; i++) {
    const yMid = 2 + (i + 0.5) * step;
    const yNext = 2 + (i + 1) * step;
    const outX = i % 2 === 0 ? w - 1 : w - jag * 0.4;
    pts.push(`L ${f(outX)} ${f(yMid)}`);
    pts.push(`L ${f(w - jag)} ${f(yNext)}`);
  }
  pts.push(`L ${f(jag)} ${f(h - 2)}`);
  // Left torn edge (bottom -> top)
  for (let i = teeth - 1; i >= 0; i--) {
    const yMid = 2 + (i + 0.5) * step;
    const yPrev = 2 + i * step;
    const outX = i % 2 === 0 ? 1 : jag * 0.4;
    pts.push(`L ${f(outX)} ${f(yMid)}`);
    pts.push(`L ${f(jag)} ${f(yPrev)}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

function buildHeartPath(cx: number, cy: number, w: number, h: number): string {
  const x = cx - w * 0.5;
  const y = cy - h * 0.5;
  return [
    `M ${f(cx)} ${f(y + h * 0.28)}`,
    `C ${f(cx - w * 0.06)} ${f(y + h * 0.02)} ${f(x)} ${f(y + h * 0.02)} ${f(x)} ${f(y + h * 0.32)}`,
    `C ${f(x)} ${f(y + h * 0.62)} ${f(cx - w * 0.16)} ${f(y + h * 0.78)} ${f(cx)} ${f(y + h)}`,
    `C ${f(cx + w * 0.16)} ${f(y + h * 0.78)} ${f(x + w)} ${f(y + h * 0.62)} ${f(x + w)} ${f(y + h * 0.32)}`,
    `C ${f(x + w)} ${f(y + h * 0.02)} ${f(cx + w * 0.06)} ${f(y + h * 0.02)} ${f(cx)} ${f(y + h * 0.28)}`,
    'Z',
  ].join(' ');
}

function buildSparkle4Path(cx: number, cy: number, rx: number, ry = rx): string {
  const k = 0.22;
  return [
    `M ${f(cx)} ${f(cy - ry)}`,
    `Q ${f(cx + rx * k)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)}`,
    `Q ${f(cx + rx * k)} ${f(cy + ry * k)} ${f(cx)} ${f(cy + ry)}`,
    `Q ${f(cx - rx * k)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)}`,
    `Q ${f(cx - rx * k)} ${f(cy - ry * k)} ${f(cx)} ${f(cy - ry)}`,
    'Z',
  ].join(' ');
}

function buildTornNotePath(x: number, y: number, w: number, h: number, jagCount = 12): string {
  const parts: string[] = [
    `M ${f(x)} ${f(y)}`,
    `L ${f(x + w)} ${f(y)}`,
    `L ${f(x + w)} ${f(y + h - 9)}`,
  ];
  const step = w / jagCount;
  for (let i = jagCount - 1; i >= 0; i--) {
    const xMid = x + (i + 0.5) * step;
    const xLeft = x + i * step;
    const dip = i % 2 === 0 ? 0 : 3.5;
    parts.push(`L ${f(xMid)} ${f(y + h - dip)}`);
    parts.push(`L ${f(xLeft)} ${f(y + h - 8.5 + (i % 3) * 1.2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function buildMiniDaisy(
  cx: number,
  cy: number,
  petalR: number,
  petalColor: string,
  centerColor: string,
): StickerPrimitive[] {
  const out: StickerPrimitive[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    out.push({
      type: 'circle',
      cx: cx + Math.cos(a) * petalR * 1.1,
      cy: cy + Math.sin(a) * petalR * 1.1,
      r: petalR,
      fill: petalColor,
    });
  }
  out.push({ type: 'circle', cx, cy, r: petalR * 0.82, fill: centerColor });
  return out;
}

// ============================================================================
// Curated 70-Sticker Stationery Catalog
// ============================================================================

const WASHI_TAPE_SILHOUETTE = buildWashiTapePath(200, 48, 6, 6);

const WASHI_STICKERS: StickerDefinition[] = [
  // 1. Pastel Stripes
  {
    id: 'washi_pastel_stripes',
    categoryId: 'washi',
    label: 'Pastel Stripes',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'pastel', 'stripes', 'pink', 'aesthetic', 'divider'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#FCE4EC', fillOpacity: 0.9, tintRole: 'fill' },
      ...[18, 42, 66, 90, 114, 138, 162, 182].map((sx, idx): StickerPrimitive => ({
        type: 'polygon',
        points: [
          { x: sx, y: 2 },
          { x: sx + 11, y: 2 },
          { x: sx - 5, y: 46 },
          { x: sx - 16, y: 46 },
        ],
        fill: ['#F5A7B8', '#FAD6A5', '#BEE3D0', '#C5D8F6'][idx % 4]!,
        fillOpacity: 0.72,
      })),
      {
        type: 'path',
        d: WASHI_TAPE_SILHOUETTE,
        stroke: '#E4A8B7',
        strokeWidth: 1,
        strokeOpacity: 0.55,
      },
    ],
  },
  // 2. Polka Dots
  {
    id: 'washi_polka_dots',
    categoryId: 'washi',
    label: 'Polka Dots',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'polka', 'dots', 'mint', 'sage', 'cute'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#BFE4D2', fillOpacity: 0.9, tintRole: 'fill' },
      ...[22, 48, 74, 100, 126, 152, 178].map((cx): StickerPrimitive => ({
        type: 'circle',
        cx,
        cy: 15,
        r: 4.2,
        fill: '#FFFFFF',
        fillOpacity: 0.9,
      })),
      ...[35, 61, 87, 113, 139, 165].map((cx): StickerPrimitive => ({
        type: 'circle',
        cx,
        cy: 33,
        r: 4.2,
        fill: '#FFFFFF',
        fillOpacity: 0.9,
      })),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#86BFA5', strokeWidth: 1, strokeOpacity: 0.5 },
    ],
  },
  // 3. Grid Tape
  {
    id: 'washi_grid_tape',
    categoryId: 'washi',
    label: 'Grid Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'grid', 'graph', 'minimal', 'linen', 'blue'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#F6F1E7', fillOpacity: 0.92, tintRole: 'fill' },
      ...[14, 24, 34].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 8,
        y1: y,
        x2: 192,
        y2: y,
        stroke: '#7E9BC8',
        strokeWidth: 0.9,
        strokeOpacity: 0.55,
      })),
      ...[20, 34, 48, 62, 76, 90, 104, 118, 132, 146, 160, 174, 188].map(
        (x): StickerPrimitive => ({
          type: 'line',
          x1: x,
          y1: 3,
          x2: x,
          y2: 45,
          stroke: '#7E9BC8',
          strokeWidth: 0.9,
          strokeOpacity: 0.55,
        }),
      ),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#C9BEA9', strokeWidth: 1, strokeOpacity: 0.7 },
    ],
  },
  // 4. Gold Foil
  {
    id: 'washi_gold_foil',
    categoryId: 'washi',
    label: 'Gold Foil',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'gold', 'foil', 'luxury', 'sparkle', 'glitter'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#F9EAE1', fillOpacity: 0.92, tintRole: 'fill' },
      { type: 'line', x1: 10, y1: 8, x2: 190, y2: 8, stroke: '#D4A13E', strokeWidth: 1.4, strokeOpacity: 0.85 },
      { type: 'line', x1: 10, y1: 40, x2: 190, y2: 40, stroke: '#D4A13E', strokeWidth: 1.4, strokeOpacity: 0.85 },
      ...[26, 62, 98, 134, 170].map((cx): StickerPrimitive => ({
        type: 'path',
        d: buildSparkle4Path(cx, 24, 7.5, 9),
        fill: '#D8A236',
      })),
      ...[44, 80, 116, 152].map((cx): StickerPrimitive => ({
        type: 'circle',
        cx,
        cy: 24,
        r: 2.3,
        fill: '#E7BE5E',
      })),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#D8B78E', strokeWidth: 1, strokeOpacity: 0.6 },
    ],
  },
  // 5. Gingham Check
  {
    id: 'washi_gingham',
    categoryId: 'washi',
    label: 'Gingham Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'gingham', 'plaid', 'check', 'sky', 'picnic'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#F2F7FD', fillOpacity: 0.94 },
      { type: 'rect', x: 7, y: 2, width: 186, height: 14, fill: '#9CC4EE', fillOpacity: 0.45 },
      { type: 'rect', x: 7, y: 32, width: 186, height: 14, fill: '#9CC4EE', fillOpacity: 0.45 },
      ...[14, 42, 70, 98, 126, 154, 182].map((x): StickerPrimitive => ({
        type: 'rect',
        x,
        y: 2,
        width: 14,
        height: 44,
        fill: '#78AEE6',
        fillOpacity: 0.4,
      })),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#8AB5E3', strokeWidth: 1, strokeOpacity: 0.6 },
    ],
  },
  // 6. Floral Ribbon
  {
    id: 'washi_floral_ribbon',
    categoryId: 'washi',
    label: 'Floral Ribbon',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'floral', 'flower', 'daisy', 'spring', 'ribbon'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#FFF6E6', fillOpacity: 0.94, tintRole: 'fill' },
      ...[32, 76, 120, 164].flatMap((cx, i) => [
        {
          type: 'ellipse' as const,
          cx: cx - 12,
          cy: i % 2 === 0 ? 29 : 19,
          rx: 5.5,
          ry: 2.6,
          fill: '#7BAE8C',
          rotation: -22,
          rotateCx: cx - 12,
          rotateCy: i % 2 === 0 ? 29 : 19,
        },
        {
          type: 'ellipse' as const,
          cx: cx + 12,
          cy: i % 2 === 0 ? 22 : 30,
          rx: 5.5,
          ry: 2.6,
          fill: '#7BAE8C',
          rotation: 24,
          rotateCx: cx + 12,
          rotateCy: i % 2 === 0 ? 22 : 30,
        },
        ...buildMiniDaisy(
          cx,
          i % 2 === 0 ? 24 : 25,
          4.2,
          i % 2 === 0 ? '#F29EB0' : '#F6B882',
          '#F5C443',
        ),
      ]),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#E5CFA8', strokeWidth: 1, strokeOpacity: 0.6 },
    ],
  },
  // 7. Kraft Tape
  {
    id: 'washi_kraft_tape',
    categoryId: 'washi',
    label: 'Kraft Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'kraft', 'vintage', 'brown', 'paper', 'scrapbook'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#D4B48C', fillOpacity: 0.9, tintRole: 'fill' },
      {
        type: 'line',
        x1: 12,
        y1: 9,
        x2: 188,
        y2: 9,
        stroke: '#8F6B43',
        strokeWidth: 1.2,
        strokeDasharray: [5, 4],
        strokeOpacity: 0.65,
      },
      {
        type: 'line',
        x1: 12,
        y1: 39,
        x2: 188,
        y2: 39,
        stroke: '#8F6B43',
        strokeWidth: 1.2,
        strokeDasharray: [5, 4],
        strokeOpacity: 0.65,
      },
      { type: 'line', x1: 28, y1: 20, x2: 52, y2: 20, stroke: '#B99267', strokeWidth: 1.4, strokeLinecap: 'round', strokeOpacity: 0.55 },
      { type: 'line', x1: 88, y1: 27, x2: 120, y2: 27, stroke: '#B99267', strokeWidth: 1.4, strokeLinecap: 'round', strokeOpacity: 0.55 },
      { type: 'line', x1: 145, y1: 19, x2: 172, y2: 19, stroke: '#B99267', strokeWidth: 1.4, strokeLinecap: 'round', strokeOpacity: 0.55 },
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#A88459', strokeWidth: 1, strokeOpacity: 0.55 },
    ],
  },
  // 8. Rainbow Tape
  {
    id: 'washi_rainbow_tape',
    categoryId: 'washi',
    label: 'Rainbow Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'rainbow', 'colorful', 'pastel', 'bright'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#F7A2B1', fillOpacity: 0.9 },
      { type: 'rect', x: 6, y: 10, width: 188, height: 7.5, fill: '#FBC799', fillOpacity: 0.92 },
      { type: 'rect', x: 6, y: 17.5, width: 188, height: 7.5, fill: '#FCE796', fillOpacity: 0.92 },
      { type: 'rect', x: 6, y: 25, width: 188, height: 7.5, fill: '#B2E4C6', fillOpacity: 0.92 },
      { type: 'rect', x: 6, y: 32.5, width: 188, height: 7.5, fill: '#A8D4F8', fillOpacity: 0.92 },
      { type: 'rect', x: 6, y: 40, width: 188, height: 6, fill: '#D5BDF7', fillOpacity: 0.92 },
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#E0C5CF', strokeWidth: 1, strokeOpacity: 0.5 },
    ],
  },
  // 9. Hearts Tape
  {
    id: 'washi_hearts_tape',
    categoryId: 'washi',
    label: 'Hearts Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'hearts', 'love', 'rose', 'pink', 'valentine'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#FDE8EE', fillOpacity: 0.93, tintRole: 'fill' },
      ...[26, 56, 86, 116, 146, 174].map((cx, i): StickerPrimitive => ({
        type: 'path',
        d: buildHeartPath(cx, i % 2 === 0 ? 22 : 26, 15, 13.5),
        fill: i % 2 === 0 ? '#E2556E' : '#F28DA0',
      })),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#EBB5C3', strokeWidth: 1, strokeOpacity: 0.65 },
    ],
  },
  // 10. Botanical Tape
  {
    id: 'washi_botanical_tape',
    categoryId: 'washi',
    label: 'Botanical Tape',
    viewBox: { width: 200, height: 48 },
    defaultWidth: 200,
    defaultHeight: 48,
    tags: ['washi', 'tape', 'botanical', 'leaf', 'vine', 'sage', 'nature'],
    primitives: [
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, fill: '#F4F7F2', fillOpacity: 0.94 },
      {
        type: 'path',
        d: 'M 14 26 Q 44 16 74 25 Q 104 34 134 23 Q 164 14 188 24',
        stroke: '#4F8468',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
      },
      ...[28, 56, 86, 116, 146, 172].flatMap((cx, i): StickerPrimitive[] => [
        {
          type: 'ellipse',
          cx: cx - 3,
          cy: i % 2 === 0 ? 15 : 33,
          rx: 6.5,
          ry: 3.3,
          fill: '#6FA384',
          fillOpacity: 0.88,
          rotation: i % 2 === 0 ? -28 : 26,
          rotateCx: cx - 3,
          rotateCy: i % 2 === 0 ? 15 : 33,
        },
        {
          type: 'ellipse',
          cx: cx + 9,
          cy: i % 2 === 0 ? 31 : 17,
          rx: 5.8,
          ry: 2.9,
          fill: '#9BC4AA',
          fillOpacity: 0.9,
          rotation: i % 2 === 0 ? 22 : -24,
          rotateCx: cx + 9,
          rotateCy: i % 2 === 0 ? 31 : 17,
        },
      ]),
      { type: 'path', d: WASHI_TAPE_SILHOUETTE, stroke: '#BDD2C4', strokeWidth: 1, strokeOpacity: 0.7 },
    ],
  },
];

const STUDY_STICKERS: StickerDefinition[] = [
  // 11. Important!
  {
    id: 'study_important',
    categoryId: 'study',
    label: 'Important!',
    viewBox: { width: 168, height: 52 },
    defaultWidth: 164,
    defaultHeight: 50,
    tags: ['study', 'important', 'alert', 'urgent', 'tag', 'banner', 'exam'],
    primitives: [
      { type: 'rect', x: 5, y: 7, width: 160, height: 40, rx: 20, fill: '#1A1B20', fillOpacity: 0.1 },
      { type: 'rect', x: 3, y: 4, width: 160, height: 40, rx: 20, fill: '#E2556E', tintRole: 'fill' },
      { type: 'rect', x: 7, y: 8, width: 152, height: 32, rx: 16, stroke: '#FFFFFF', strokeWidth: 1.4, strokeOpacity: 0.45, strokeDasharray: [4, 3] },
      { type: 'circle', cx: 24, cy: 24, r: 10, fill: '#FFFFFF', fillOpacity: 0.22 },
      { type: 'line', x1: 24, y1: 17.5, x2: 24, y2: 25.5, stroke: '#FFFFFF', strokeWidth: 2.8, strokeLinecap: 'round' },
      { type: 'circle', cx: 24, cy: 30, r: 1.6, fill: '#FFFFFF' },
      { type: 'text', text: 'IMPORTANT!', x: 96, y: 24.5, fontSize: 13.5, color: '#FFFFFF', strokeWidth: 2.3, letterSpacing: 1.8 },
    ],
  },
  // 12. Exam Prep
  {
    id: 'study_exam_prep',
    categoryId: 'study',
    label: 'Exam Prep',
    viewBox: { width: 164, height: 54 },
    defaultWidth: 160,
    defaultHeight: 52,
    tags: ['study', 'exam', 'test', 'quiz', 'prep', 'school', 'college'],
    primitives: [
      { type: 'rect', x: 5, y: 7, width: 156, height: 42, rx: 12, fill: '#1A1B20', fillOpacity: 0.1 },
      { type: 'rect', x: 3, y: 4, width: 156, height: 42, rx: 12, fill: '#2E4C86', tintRole: 'fill' },
      { type: 'rect', x: 3, y: 4, width: 12, height: 42, rx: 6, fill: '#F5C14A' },
      { type: 'polygon', points: buildStarPoints(30, 25, 9, 4.2, 5), fill: '#F5C14A' },
      { type: 'text', text: 'EXAM PREP', x: 98, y: 25.5, fontSize: 13, color: '#FFFFFF', strokeWidth: 2.2, letterSpacing: 1.8 },
    ],
  },
  // 13. A+ Star
  {
    id: 'study_a_plus',
    categoryId: 'study',
    label: 'A+ Star',
    viewBox: { width: 112, height: 112 },
    defaultWidth: 106,
    defaultHeight: 106,
    tags: ['study', 'grade', 'a+', 'star', 'excellent', 'reward', 'score'],
    primitives: [
      { type: 'polygon', points: buildStarPoints(58, 60, 48, 30, 10), fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'polygon', points: buildStarPoints(56, 56, 48, 30, 10), fill: '#FFD85E', stroke: '#E09B24', strokeWidth: 2.2, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'circle', cx: 56, cy: 56, r: 27, fill: '#FFF8DF', stroke: '#E8A830', strokeWidth: 1.6 },
      { type: 'text', text: 'A+', x: 57, y: 56, fontSize: 22, color: '#D43B4B', strokeWidth: 3.4, letterSpacing: 1.5 },
      { type: 'path', d: buildSparkle4Path(95, 20, 7, 7), fill: '#E2556E' },
      { type: 'circle', cx: 18, cy: 26, r: 3, fill: '#F5B942' },
    ],
  },
  // 14. Key Idea Bulb
  {
    id: 'study_key_idea',
    categoryId: 'study',
    label: 'Key Idea',
    viewBox: { width: 104, height: 116 },
    defaultWidth: 96,
    defaultHeight: 108,
    tags: ['study', 'idea', 'lightbulb', 'tip', 'key', 'insight', 'brainstorm'],
    primitives: [
      { type: 'line', x1: 52, y1: 6, x2: 52, y2: 15, stroke: '#F2AE30', strokeWidth: 3.2, strokeLinecap: 'round' },
      { type: 'line', x1: 20, y1: 18, x2: 27, y2: 24, stroke: '#F2AE30', strokeWidth: 3.2, strokeLinecap: 'round' },
      { type: 'line', x1: 84, y1: 18, x2: 77, y2: 24, stroke: '#F2AE30', strokeWidth: 3.2, strokeLinecap: 'round' },
      { type: 'line', x1: 11, y1: 48, x2: 20, y2: 48, stroke: '#F2AE30', strokeWidth: 3.2, strokeLinecap: 'round' },
      { type: 'line', x1: 93, y1: 48, x2: 84, y2: 48, stroke: '#F2AE30', strokeWidth: 3.2, strokeLinecap: 'round' },
      {
        type: 'path',
        d: 'M 52 22 C 34 22 25 36 25 50 C 25 62 34 69 37 78 L 67 78 C 70 69 79 62 79 50 C 79 36 70 22 52 22 Z',
        fill: '#FFE478',
        stroke: '#D99322',
        strokeWidth: 2.5,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'path', d: 'M 36 44 C 36 35 42 30 49 29', stroke: '#FFFFFF', strokeWidth: 3.2, strokeLinecap: 'round', strokeOpacity: 0.8 },
      { type: 'path', d: 'M 46 77 L 46 60 L 52 54 L 58 60 L 58 77', stroke: '#D9821E', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' },
      { type: 'rect', x: 38, y: 78, width: 28, height: 10, rx: 3, fill: '#B6C0D0', stroke: '#6E788A', strokeWidth: 1.8 },
      { type: 'rect', x: 41, y: 88, width: 22, height: 8, rx: 3, fill: '#9DA8BC', stroke: '#6E788A', strokeWidth: 1.8 },
      { type: 'path', d: 'M 45 96 Q 52 106 59 96 Z', fill: '#6E788A' },
    ],
  },
  // 15. Formula Tag
  {
    id: 'study_formula',
    categoryId: 'study',
    label: 'Formula Tag',
    viewBox: { width: 158, height: 54 },
    defaultWidth: 154,
    defaultHeight: 52,
    tags: ['study', 'formula', 'math', 'science', 'equation', 'stem', 'tag'],
    primitives: [
      { type: 'rect', x: 4, y: 6, width: 150, height: 42, rx: 10, fill: '#E4F5F0', stroke: '#328B75', strokeWidth: 2.2, tintRole: 'stroke' },
      { type: 'rect', x: 4, y: 6, width: 46, height: 42, rx: 10, fill: '#328B75', tintRole: 'fill' },
      { type: 'rect', x: 38, y: 6, width: 12, height: 42, fill: '#328B75', tintRole: 'fill' },
      { type: 'text', text: 'F(X)', x: 27, y: 27, fontSize: 12, color: '#FFFFFF', strokeWidth: 2, letterSpacing: 1.1 },
      { type: 'text', text: 'FORMULA', x: 102, y: 27.5, fontSize: 12.5, color: '#1F6352', strokeWidth: 2.1, letterSpacing: 1.7 },
    ],
  },
  // 16. Bookmark Flag
  {
    id: 'study_bookmark',
    categoryId: 'study',
    label: 'Bookmark Flag',
    viewBox: { width: 72, height: 116 },
    defaultWidth: 64,
    defaultHeight: 104,
    tags: ['study', 'bookmark', 'ribbon', 'flag', 'save', 'reading', 'page'],
    primitives: [
      {
        type: 'path',
        d: 'M 15 10 L 61 10 L 61 108 L 38 89 L 15 108 Z',
        fill: '#1A1B20',
        fillOpacity: 0.1,
      },
      {
        type: 'path',
        d: 'M 12 6 L 58 6 L 58 104 L 35 85 L 12 104 Z',
        fill: '#E2556E',
        stroke: '#BA3850',
        strokeWidth: 2,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      {
        type: 'path',
        d: 'M 18 12 L 52 12 L 52 94 L 35 79 L 18 94 Z',
        stroke: '#FFFFFF',
        strokeWidth: 1.2,
        strokeDasharray: [4, 3],
        strokeOpacity: 0.55,
      },
      { type: 'polygon', points: buildStarPoints(35, 44, 13, 6, 5), fill: '#FFE27A', stroke: '#D99E26', strokeWidth: 1.4, strokeLinejoin: 'round' },
    ],
  },
  // 17. Open Book
  {
    id: 'study_open_book',
    categoryId: 'study',
    label: 'Open Book',
    viewBox: { width: 136, height: 96 },
    defaultWidth: 126,
    defaultHeight: 88,
    tags: ['study', 'book', 'reading', 'textbook', 'chapter', 'notes'],
    primitives: [
      { type: 'rect', x: 8, y: 18, width: 120, height: 68, rx: 8, fill: '#4E8C72', stroke: '#356651', strokeWidth: 2.2, tintRole: 'fill' },
      {
        type: 'path',
        d: 'M 16 20 Q 42 12 68 22 L 68 78 Q 42 70 16 78 Z',
        fill: '#FCF9F2',
        stroke: '#C5B89E',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
      },
      {
        type: 'path',
        d: 'M 68 22 Q 94 12 120 20 L 120 78 Q 94 70 68 78 Z',
        fill: '#FFFDF8',
        stroke: '#C5B89E',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
      },
      ...[32, 43, 54, 65].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 24,
        y1: y,
        x2: 58,
        y2: y + 1.5,
        stroke: '#C6D1E0',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      })),
      ...[32, 43, 54, 65].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 78,
        y1: y + 1.5,
        x2: 112,
        y2: y,
        stroke: '#C6D1E0',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      })),
      { type: 'path', d: 'M 88 18 L 98 18 L 98 46 L 93 40 L 88 46 Z', fill: '#E2556E' },
    ],
  },
  // 18. Question Badge
  {
    id: 'study_question',
    categoryId: 'study',
    label: 'Question Badge',
    viewBox: { width: 96, height: 96 },
    defaultWidth: 88,
    defaultHeight: 88,
    tags: ['study', 'question', 'ask', 'help', 'doubt', 'quiz', 'purple'],
    primitives: [
      { type: 'circle', cx: 50, cy: 50, r: 40, fill: '#1A1B20', fillOpacity: 0.09 },
      { type: 'circle', cx: 48, cy: 48, r: 40, fill: '#7D5BA6', stroke: '#5F4185', strokeWidth: 2.2, tintRole: 'fill' },
      { type: 'circle', cx: 48, cy: 48, r: 32, stroke: '#FFFFFF', strokeWidth: 1.5, strokeOpacity: 0.4, strokeDasharray: [4, 4] },
      { type: 'text', text: '?', x: 48, y: 48, fontSize: 34, color: '#FFFFFF', strokeWidth: 5 },
    ],
  },
  // 19. Remember Tag
  {
    id: 'study_remember',
    categoryId: 'study',
    label: 'Remember Tag',
    viewBox: { width: 168, height: 58 },
    defaultWidth: 162,
    defaultHeight: 56,
    tags: ['study', 'remember', 'memo', 'tag', 'kraft', 'amber', 'reminder'],
    primitives: [
      {
        type: 'path',
        d: 'M 28 10 L 158 10 Q 164 10 164 16 L 164 46 Q 164 52 158 52 L 28 52 L 8 31 Z',
        fill: '#1A1B20',
        fillOpacity: 0.09,
      },
      {
        type: 'path',
        d: 'M 26 7 L 156 7 Q 162 7 162 13 L 162 43 Q 162 49 156 49 L 26 49 L 6 28 Z',
        fill: '#FCE5B4',
        stroke: '#D2922B',
        strokeWidth: 2.2,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'circle', cx: 24, cy: 28, r: 5.5, fill: '#FFFFFF', stroke: '#D2922B', strokeWidth: 2 },
      { type: 'text', text: 'REMEMBER', x: 96, y: 28.5, fontSize: 13.5, color: '#7A4A0B', strokeWidth: 2.2, letterSpacing: 1.7 },
    ],
  },
  // 20. Definition Pill
  {
    id: 'study_definition',
    categoryId: 'study',
    label: 'Definition Pill',
    viewBox: { width: 168, height: 52 },
    defaultWidth: 162,
    defaultHeight: 50,
    tags: ['study', 'definition', 'vocab', 'glossary', 'term', 'green', 'pill'],
    primitives: [
      { type: 'rect', x: 4, y: 6, width: 160, height: 40, rx: 20, fill: '#EAF5EF', stroke: '#3E7D63', strokeWidth: 2, tintRole: 'stroke' },
      { type: 'circle', cx: 24, cy: 26, r: 9, fill: '#3E7D63', tintRole: 'fill' },
      { type: 'circle', cx: 24, cy: 26, r: 3.5, fill: '#FFFFFF' },
      { type: 'text', text: 'DEFINITION', x: 96, y: 26.5, fontSize: 12.2, color: '#275944', strokeWidth: 2.1, letterSpacing: 1.6 },
    ],
  },
];

const STICKY_STICKERS: StickerDefinition[] = [
  // 21. Cream Sticky
  {
    id: 'sticky_cream',
    categoryId: 'sticky',
    label: 'Cream Sticky',
    viewBox: { width: 152, height: 152 },
    defaultWidth: 150,
    defaultHeight: 150,
    tags: ['sticky', 'note', 'postit', 'cream', 'yellow', 'paper', 'memo'],
    primitives: [
      { type: 'path', d: 'M 14 16 L 144 16 L 144 122 L 118 146 L 14 146 Z', fill: '#1A1B20', fillOpacity: 0.09 },
      {
        type: 'path',
        d: 'M 10 10 L 140 10 L 140 116 L 114 142 L 10 142 Z',
        fill: '#FFF2B2',
        stroke: '#E4CD75',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'rect', x: 10, y: 10, width: 130, height: 16, fill: '#F7E38C', fillOpacity: 0.65 },
      {
        type: 'path',
        d: 'M 114 142 L 116 116 L 140 116 Z',
        fill: '#EBD37A',
        stroke: '#D9BD5B',
        strokeWidth: 1.2,
        strokeLinejoin: 'round',
      },
    ],
  },
  // 22. Rose Memo
  {
    id: 'sticky_rose_memo',
    categoryId: 'sticky',
    label: 'Rose Memo',
    viewBox: { width: 152, height: 152 },
    defaultWidth: 150,
    defaultHeight: 150,
    tags: ['sticky', 'note', 'rose', 'pink', 'memo', 'lined', 'cute'],
    primitives: [
      { type: 'rect', x: 14, y: 16, width: 130, height: 130, rx: 8, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 10, y: 10, width: 130, height: 130, rx: 8, fill: '#FFE7EC', stroke: '#F0B6C3', strokeWidth: 1.6, tintRole: 'fill' },
      { type: 'rect', x: 10, y: 10, width: 130, height: 24, rx: 8, fill: '#F4A6B7' },
      { type: 'rect', x: 10, y: 24, width: 130, height: 10, fill: '#F4A6B7' },
      ...[54, 76, 98, 120].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 22,
        y1: y,
        x2: 128,
        y2: y,
        stroke: '#E9B5C2',
        strokeWidth: 1.1,
      })),
    ],
  },
  // 23. Mint Note
  {
    id: 'sticky_mint_note',
    categoryId: 'sticky',
    label: 'Mint Note',
    viewBox: { width: 152, height: 156 },
    defaultWidth: 150,
    defaultHeight: 154,
    tags: ['sticky', 'note', 'mint', 'green', 'sage', 'pinned', 'memo'],
    primitives: [
      { type: 'rect', x: 14, y: 22, width: 130, height: 128, rx: 6, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 10, y: 18, width: 130, height: 128, rx: 6, fill: '#DCF3E6', stroke: '#9ED1B5', strokeWidth: 1.6, tintRole: 'fill' },
      ...[54, 76, 98, 120].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 22,
        y1: y,
        x2: 128,
        y2: y,
        stroke: '#A4D4BA',
        strokeWidth: 1.1,
        strokeDasharray: [3, 3],
      })),
      { type: 'circle', cx: 77, cy: 19, r: 9.5, fill: '#1A1B20', fillOpacity: 0.14 },
      { type: 'circle', cx: 75, cy: 16, r: 9.5, fill: '#E2556E', stroke: '#BE3A52', strokeWidth: 1.5 },
      { type: 'circle', cx: 72, cy: 13, r: 2.8, fill: '#FFFFFF', fillOpacity: 0.65 },
    ],
  },
  // 24. Sky Tab
  {
    id: 'sticky_sky_tab',
    categoryId: 'sticky',
    label: 'Sky Tab',
    viewBox: { width: 172, height: 74 },
    defaultWidth: 168,
    defaultHeight: 72,
    tags: ['sticky', 'tab', 'flag', 'index', 'sky', 'blue', 'header'],
    primitives: [
      { type: 'rect', x: 10, y: 12, width: 156, height: 54, rx: 10, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 6, y: 8, width: 156, height: 54, rx: 10, fill: '#E2F1FD', stroke: '#95C4EE', strokeWidth: 1.6, tintRole: 'fill' },
      { type: 'rect', x: 132, y: 8, width: 30, height: 54, rx: 10, fill: '#5B9BE0' },
      { type: 'rect', x: 132, y: 8, width: 12, height: 54, fill: '#5B9BE0' },
      { type: 'line', x1: 20, y1: 28, x2: 118, y2: 28, stroke: '#9BC4EA', strokeWidth: 1.2 },
      { type: 'line', x1: 20, y1: 44, x2: 100, y2: 44, stroke: '#9BC4EA', strokeWidth: 1.2 },
    ],
  },
  // 25. Lavender Slip
  {
    id: 'sticky_lavender_slip',
    categoryId: 'sticky',
    label: 'Lavender Slip',
    viewBox: { width: 180, height: 116 },
    defaultWidth: 176,
    defaultHeight: 112,
    tags: ['sticky', 'lavender', 'purple', 'slip', 'card', 'memo', 'pastel'],
    primitives: [
      { type: 'rect', x: 12, y: 14, width: 160, height: 96, rx: 12, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 8, y: 10, width: 160, height: 96, rx: 12, fill: '#EFE7FA', stroke: '#BEA8DF', strokeWidth: 1.6, tintRole: 'fill' },
      { type: 'rect', x: 15, y: 17, width: 146, height: 82, rx: 8, stroke: '#B69CD9', strokeWidth: 1.2, strokeDasharray: [4, 4] },
      ...[28, 52, 76, 100, 124, 148].map((cx): StickerPrimitive => ({
        type: 'circle',
        cx,
        cy: 10,
        r: 4,
        fill: '#9F81CA',
      })),
    ],
  },
  // 26. Taped Polaroid
  {
    id: 'sticky_taped_polaroid',
    categoryId: 'sticky',
    label: 'Taped Polaroid',
    viewBox: { width: 160, height: 186 },
    defaultWidth: 152,
    defaultHeight: 178,
    tags: ['sticky', 'polaroid', 'frame', 'photo', 'scrapbook', 'tape', 'aesthetic'],
    primitives: [
      { type: 'rect', x: 18, y: 26, width: 128, height: 152, rx: 4, fill: '#1A1B20', fillOpacity: 0.1 },
      { type: 'rect', x: 14, y: 22, width: 128, height: 152, rx: 4, fill: '#FFFDF9', stroke: '#DFD7C8', strokeWidth: 1.5 },
      { type: 'rect', x: 24, y: 32, width: 108, height: 104, rx: 2, fill: '#F3EEE6', stroke: '#E0D7C8', strokeWidth: 1.2 },
      // Top decorative blush washi tape holding the polaroid
      {
        type: 'rect',
        x: 48,
        y: 8,
        width: 60,
        height: 22,
        rx: 2,
        fill: '#F4A6B7',
        fillOpacity: 0.8,
        rotation: -5,
        rotateCx: 78,
        rotateCy: 19,
      },
      { type: 'line', x1: 38, y1: 156, x2: 118, y2: 156, stroke: '#DDD4C5', strokeWidth: 1.2, strokeDasharray: [3, 3] },
    ],
  },
  // 27. Grid Index Card
  {
    id: 'sticky_grid_card',
    categoryId: 'sticky',
    label: 'Grid Index Card',
    viewBox: { width: 188, height: 128 },
    defaultWidth: 184,
    defaultHeight: 126,
    tags: ['sticky', 'index', 'card', 'flashcard', 'grid', 'study', 'graph'],
    primitives: [
      { type: 'rect', x: 10, y: 12, width: 172, height: 110, rx: 8, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 6, y: 8, width: 172, height: 110, rx: 8, fill: '#FFFEFB', stroke: '#D6CFC2', strokeWidth: 1.5 },
      { type: 'line', x1: 6, y1: 30, x2: 178, y2: 30, stroke: '#E698A7', strokeWidth: 1.6 },
      ...[48, 66, 84, 102].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 12,
        y1: y,
        x2: 172,
        y2: y,
        stroke: '#D2E0F2',
        strokeWidth: 0.9,
      })),
      ...[28, 48, 68, 88, 108, 128, 148, 168].map((x): StickerPrimitive => ({
        type: 'line',
        x1: x,
        y1: 31,
        x2: x,
        y2: 114,
        stroke: '#D2E0F2',
        strokeWidth: 0.9,
      })),
    ],
  },
  // 28. Torn Note
  {
    id: 'sticky_torn_note',
    categoryId: 'sticky',
    label: 'Torn Note',
    viewBox: { width: 160, height: 156 },
    defaultWidth: 154,
    defaultHeight: 150,
    tags: ['sticky', 'torn', 'ripped', 'paper', 'sheet', 'notebook', 'scrapbook'],
    primitives: [
      { type: 'path', d: buildTornNotePath(16, 22, 132, 126), fill: '#1A1B20', fillOpacity: 0.08 },
      {
        type: 'path',
        d: buildTornNotePath(12, 18, 132, 126),
        fill: '#FCF8EE',
        stroke: '#DCD2BE',
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
      },
      ...[44, 64, 84, 104, 122].map((y): StickerPrimitive => ({
        type: 'line',
        x1: 22,
        y1: y,
        x2: 134,
        y2: y,
        stroke: '#DDD4C3',
        strokeWidth: 1,
      })),
      { type: 'line', x1: 34, y1: 19, x2: 34, y2: 136, stroke: '#EBB0BB', strokeWidth: 1.1 },
      {
        type: 'rect',
        x: 52,
        y: 6,
        width: 54,
        height: 20,
        rx: 2,
        fill: '#C4DFC9',
        fillOpacity: 0.85,
        rotation: 3,
        rotateCx: 79,
        rotateCy: 16,
      },
    ],
  },
  // 29. Peach Checklist
  {
    id: 'sticky_peach_checklist',
    categoryId: 'sticky',
    label: 'Peach Checklist',
    viewBox: { width: 154, height: 166 },
    defaultWidth: 150,
    defaultHeight: 162,
    tags: ['sticky', 'checklist', 'todo', 'peach', 'tasks', 'list', 'planner'],
    primitives: [
      { type: 'rect', x: 12, y: 14, width: 134, height: 146, rx: 12, fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'rect', x: 8, y: 10, width: 134, height: 146, rx: 12, fill: '#FFF0E4', stroke: '#F0BC9A', strokeWidth: 1.6, tintRole: 'fill' },
      { type: 'rect', x: 8, y: 10, width: 134, height: 28, rx: 12, fill: '#F0A174' },
      { type: 'rect', x: 8, y: 26, width: 134, height: 12, fill: '#F0A174' },
      { type: 'text', text: 'TO-DO', x: 75, y: 24, fontSize: 11, color: '#FFFFFF', strokeWidth: 2, letterSpacing: 2 },
      ...[54, 78, 102, 126].flatMap((y): StickerPrimitive[] => [
        { type: 'rect', x: 22, y: y - 7, width: 14, height: 14, rx: 4, fill: '#FFFFFF', stroke: '#E3956B', strokeWidth: 1.6 },
        { type: 'line', x1: 44, y1: y + 4, x2: 126, y2: y + 4, stroke: '#EBC2A8', strokeWidth: 1.2 },
      ]),
    ],
  },
];

const PLANNER_STICKERS: StickerDefinition[] = [
  // 30. To-Do Banner
  {
    id: 'planner_todo_banner',
    categoryId: 'planner',
    label: 'To-Do Banner',
    viewBox: { width: 184, height: 58 },
    defaultWidth: 178,
    defaultHeight: 56,
    tags: ['planner', 'todo', 'tasks', 'banner', 'ribbon', 'header', 'list'],
    primitives: [
      { type: 'polygon', points: [{ x: 6, y: 18 }, { x: 34, y: 18 }, { x: 34, y: 50 }, { x: 6, y: 50 }, { x: 16, y: 34 }], fill: '#C94760' },
      { type: 'polygon', points: [{ x: 178, y: 18 }, { x: 150, y: 18 }, { x: 150, y: 50 }, { x: 178, y: 50 }, { x: 168, y: 34 }], fill: '#C94760' },
      { type: 'rect', x: 26, y: 8, width: 132, height: 38, rx: 8, fill: '#E2556E', stroke: '#C43E57', strokeWidth: 1.5, tintRole: 'fill' },
      { type: 'text', text: 'TO-DO', x: 92, y: 27.5, fontSize: 15, color: '#FFFFFF', strokeWidth: 2.6, letterSpacing: 2.6 },
    ],
  },
  // 31. Priority High
  {
    id: 'planner_priority_high',
    categoryId: 'planner',
    label: 'Priority High',
    viewBox: { width: 166, height: 54 },
    defaultWidth: 160,
    defaultHeight: 52,
    tags: ['planner', 'priority', 'high', 'urgent', 'important', 'flag', 'red'],
    primitives: [
      { type: 'rect', x: 5, y: 7, width: 158, height: 40, rx: 10, fill: '#FDE8EA', stroke: '#D43B4B', strokeWidth: 2.2, tintRole: 'stroke' },
      { type: 'polygon', points: [{ x: 28, y: 14 }, { x: 40, y: 36 }, { x: 16, y: 36 }], fill: '#D43B4B', tintRole: 'fill' },
      { type: 'line', x1: 28, y1: 21, x2: 28, y2: 28, stroke: '#FFFFFF', strokeWidth: 2.2, strokeLinecap: 'round' },
      { type: 'circle', cx: 28, cy: 32.2, r: 1.3, fill: '#FFFFFF' },
      { type: 'text', text: 'HIGH PRIORITY', x: 101, y: 27.5, fontSize: 10.6, color: '#B42333', strokeWidth: 2, letterSpacing: 1.3 },
    ],
  },
  // 32. DONE Stamp
  {
    id: 'planner_done_stamp',
    categoryId: 'planner',
    label: 'DONE Stamp',
    viewBox: { width: 148, height: 78 },
    defaultWidth: 140,
    defaultHeight: 74,
    tags: ['planner', 'done', 'complete', 'stamp', 'checked', 'green', 'finish'],
    primitives: [
      {
        type: 'rect',
        x: 12,
        y: 13,
        width: 124,
        height: 52,
        rx: 10,
        fill: '#E5F7EE',
        fillOpacity: 0.72,
        stroke: '#2A9361',
        strokeWidth: 3.4,
        rotation: -6,
        rotateCx: 74,
        rotateCy: 39,
        tintRole: 'stroke',
      },
      {
        type: 'rect',
        x: 18,
        y: 19,
        width: 112,
        height: 40,
        rx: 6,
        stroke: '#2A9361',
        strokeWidth: 1.4,
        strokeDasharray: [4, 3],
        rotation: -6,
        rotateCx: 74,
        rotateCy: 39,
      },
      {
        type: 'text',
        text: 'DONE',
        x: 74,
        y: 39.5,
        fontSize: 20,
        color: '#207A4F',
        strokeWidth: 3.4,
        letterSpacing: 3,
        rotation: -6,
        rotateCx: 74,
        rotateCy: 39,
      },
    ],
  },
  // 33. Date Pill
  {
    id: 'planner_date_pill',
    categoryId: 'planner',
    label: 'Date Pill',
    viewBox: { width: 160, height: 68 },
    defaultWidth: 156,
    defaultHeight: 66,
    tags: ['planner', 'date', 'calendar', 'header', 'day', 'journal'],
    primitives: [
      { type: 'rect', x: 6, y: 14, width: 148, height: 48, rx: 12, fill: '#FFFFFF', stroke: '#D8CFC2', strokeWidth: 1.8 },
      { type: 'rect', x: 6, y: 14, width: 148, height: 18, rx: 12, fill: '#E2556E', tintRole: 'fill' },
      { type: 'rect', x: 6, y: 24, width: 148, height: 8, fill: '#E2556E', tintRole: 'fill' },
      { type: 'rect', x: 32, y: 6, width: 8, height: 16, rx: 4, fill: '#6E7484' },
      { type: 'rect', x: 120, y: 6, width: 8, height: 16, rx: 4, fill: '#6E7484' },
      { type: 'text', text: 'DATE', x: 80, y: 23.5, fontSize: 8.5, color: '#FFFFFF', strokeWidth: 1.6, letterSpacing: 2.2 },
      { type: 'line', x1: 24, y1: 50, x2: 136, y2: 50, stroke: '#DDD5C7', strokeWidth: 1.4, strokeDasharray: [3, 3] },
    ],
  },
  // 34. Goal Target
  {
    id: 'planner_goal_target',
    categoryId: 'planner',
    label: 'Goal Target',
    viewBox: { width: 112, height: 112 },
    defaultWidth: 104,
    defaultHeight: 104,
    tags: ['planner', 'goal', 'target', 'bullseye', 'focus', 'objective'],
    primitives: [
      { type: 'circle', cx: 52, cy: 60, r: 42, fill: '#E2556E', stroke: '#C23B53', strokeWidth: 2, tintRole: 'fill' },
      { type: 'circle', cx: 52, cy: 60, r: 30, fill: '#FFFDF8' },
      { type: 'circle', cx: 52, cy: 60, r: 19, fill: '#E2556E' },
      { type: 'circle', cx: 52, cy: 60, r: 8.5, fill: '#FFD55A' },
      // Arrow piercing bullseye
      { type: 'line', x1: 54, y1: 58, x2: 96, y2: 16, stroke: '#2B3A55', strokeWidth: 3.4, strokeLinecap: 'round' },
      { type: 'polygon', points: [{ x: 84, y: 16 }, { x: 96, y: 16 }, { x: 90, y: 22 }, { x: 78, y: 22 }], fill: '#4E9C81' },
      { type: 'polygon', points: [{ x: 96, y: 16 }, { x: 96, y: 28 }, { x: 90, y: 34 }, { x: 90, y: 22 }], fill: '#3B7F68' },
      { type: 'circle', cx: 52, cy: 60, r: 3.2, fill: '#2B3A55' },
    ],
  },
  // 35. Coffee Break
  {
    id: 'planner_coffee_break',
    categoryId: 'planner',
    label: 'Coffee Break',
    viewBox: { width: 108, height: 108 },
    defaultWidth: 100,
    defaultHeight: 100,
    tags: ['planner', 'coffee', 'break', 'mug', 'rest', 'cafe', 'tea'],
    primitives: [
      { type: 'path', d: 'M 36 28 Q 32 19 38 12', stroke: '#C9B199', strokeWidth: 2.6, strokeLinecap: 'round' },
      { type: 'path', d: 'M 50 26 Q 46 16 52 9', stroke: '#C9B199', strokeWidth: 2.6, strokeLinecap: 'round' },
      { type: 'path', d: 'M 64 28 Q 60 19 66 12', stroke: '#C9B199', strokeWidth: 2.6, strokeLinecap: 'round' },
      { type: 'path', d: 'M 78 46 C 95 46 95 72 78 72', stroke: '#C96D4B', strokeWidth: 6, strokeLinecap: 'round' },
      { type: 'rect', x: 20, y: 36, width: 60, height: 50, rx: 14, fill: '#D97B56', stroke: '#B45B3A', strokeWidth: 2.2, tintRole: 'fill' },
      { type: 'ellipse', cx: 50, cy: 38, rx: 28, ry: 8, fill: '#7B4B32', stroke: '#B45B3A', strokeWidth: 1.8 },
      { type: 'path', d: buildHeartPath(50, 62, 18, 16), fill: '#FFF4E8' },
      { type: 'ellipse', cx: 50, cy: 90, rx: 38, ry: 6, fill: '#E8DDD0', stroke: '#CFC0AF', strokeWidth: 1.5 },
    ],
  },
  // 36. Focus Clock
  {
    id: 'planner_focus_clock',
    categoryId: 'planner',
    label: 'Focus Clock',
    viewBox: { width: 108, height: 114 },
    defaultWidth: 100,
    defaultHeight: 106,
    tags: ['planner', 'clock', 'timer', 'pomodoro', 'focus', 'time', 'study'],
    primitives: [
      { type: 'circle', cx: 24, cy: 26, r: 12, fill: '#5B87D6', stroke: '#3B64B0', strokeWidth: 2 },
      { type: 'circle', cx: 84, cy: 26, r: 12, fill: '#5B87D6', stroke: '#3B64B0', strokeWidth: 2 },
      { type: 'line', x1: 28, y1: 92, x2: 20, y2: 104, stroke: '#3B64B0', strokeWidth: 4.5, strokeLinecap: 'round' },
      { type: 'line', x1: 80, y1: 92, x2: 88, y2: 104, stroke: '#3B64B0', strokeWidth: 4.5, strokeLinecap: 'round' },
      { type: 'circle', cx: 54, cy: 60, r: 38, fill: '#5B87D6', stroke: '#3B64B0', strokeWidth: 2.4, tintRole: 'fill' },
      { type: 'circle', cx: 54, cy: 60, r: 31, fill: '#FFFDF7' },
      // 25-min Pomodoro wedge
      { type: 'path', d: 'M 54 60 L 54 32 C 69 32 82 44 82 60 C 82 68 78 75 72 80 Z', fill: '#F7B4C1', fillOpacity: 0.72 },
      { type: 'line', x1: 54, y1: 60, x2: 54, y2: 39, stroke: '#1F2A44', strokeWidth: 3.2, strokeLinecap: 'round' },
      { type: 'line', x1: 54, y1: 60, x2: 70, y2: 68, stroke: '#E2556E', strokeWidth: 2.8, strokeLinecap: 'round' },
      { type: 'circle', cx: 54, cy: 60, r: 3.8, fill: '#1F2A44' },
    ],
  },
  // 37. Weekly Dots
  {
    id: 'planner_weekly_dots',
    categoryId: 'planner',
    label: 'Weekly Dots',
    viewBox: { width: 214, height: 58 },
    defaultWidth: 210,
    defaultHeight: 56,
    tags: ['planner', 'weekly', 'habit', 'tracker', 'days', 'dots', 'routine'],
    primitives: [
      { type: 'rect', x: 4, y: 6, width: 206, height: 46, rx: 14, fill: '#FCF9F2', stroke: '#DED5C5', strokeWidth: 1.6 },
      ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].flatMap((day, idx): StickerPrimitive[] => {
        const cx = 23 + idx * 28;
        const accent = idx >= 5 ? '#E2556E' : '#4E8C72';
        return [
          { type: 'text', text: day, x: cx, y: 17, fontSize: 8.5, color: accent, strokeWidth: 1.6 },
          { type: 'circle', cx, cy: 36, r: 9.5, fill: '#FFFFFF', stroke: accent, strokeWidth: 1.8 },
        ];
      }),
    ],
  },
  // 38. Checkmark Seal
  {
    id: 'planner_checkmark_seal',
    categoryId: 'planner',
    label: 'Checkmark Seal',
    viewBox: { width: 104, height: 104 },
    defaultWidth: 96,
    defaultHeight: 96,
    tags: ['planner', 'check', 'checkmark', 'seal', 'verified', 'done', 'success'],
    primitives: [
      { type: 'path', d: buildScallopCirclePath(54, 54, 42, 14, 3.2), fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'path', d: buildScallopCirclePath(52, 52, 42, 14, 3.2), fill: '#359B6D', stroke: '#257652', strokeWidth: 1.8, tintRole: 'fill' },
      { type: 'circle', cx: 52, cy: 52, r: 32, stroke: '#FFFFFF', strokeWidth: 1.4, strokeOpacity: 0.45 },
      { type: 'path', d: 'M 35 53 L 47 65 L 70 40', stroke: '#FFFFFF', strokeWidth: 6.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
    ],
  },
  // 39. Deadline Tag
  {
    id: 'planner_deadline_flag',
    categoryId: 'planner',
    label: 'Due Flag',
    viewBox: { width: 148, height: 52 },
    defaultWidth: 144,
    defaultHeight: 50,
    tags: ['planner', 'due', 'deadline', 'date', 'amber', 'flag', 'urgent'],
    primitives: [
      {
        type: 'path',
        d: 'M 10 8 L 128 8 L 144 26 L 128 44 L 10 44 Q 4 44 4 38 L 4 14 Q 4 8 10 8 Z',
        fill: '#F2994A',
        stroke: '#C87226',
        strokeWidth: 1.8,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'circle', cx: 26, cy: 26, r: 9.5, fill: '#FFFFFF', fillOpacity: 0.25 },
      { type: 'line', x1: 26, y1: 20, x2: 26, y2: 26, stroke: '#FFFFFF', strokeWidth: 2, strokeLinecap: 'round' },
      { type: 'line', x1: 26, y1: 26, x2: 31, y2: 29, stroke: '#FFFFFF', strokeWidth: 2, strokeLinecap: 'round' },
      { type: 'text', text: 'DUE SOON', x: 84, y: 26.5, fontSize: 11.5, color: '#FFFFFF', strokeWidth: 2.1, letterSpacing: 1.4 },
    ],
  },
];

const ARROW_STICKERS: StickerDefinition[] = [
  // 40. Curved Arrow
  {
    id: 'arrows_curved',
    categoryId: 'arrows',
    label: 'Curved Arrow',
    viewBox: { width: 144, height: 92 },
    defaultWidth: 136,
    defaultHeight: 86,
    tags: ['arrow', 'curved', 'pointer', 'swoosh', 'callout', 'diagram'],
    primitives: [
      {
        type: 'path',
        d: 'M 18 72 C 24 26 78 16 124 44',
        stroke: '#E2556E',
        strokeWidth: 6.5,
        strokeLinecap: 'round',
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 102 24 L 127 45 L 98 56',
        stroke: '#E2556E',
        strokeWidth: 6.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        tintRole: 'stroke',
      },
    ],
  },
  // 41. Double Arrow
  {
    id: 'arrows_double',
    categoryId: 'arrows',
    label: 'Double Arrow',
    viewBox: { width: 172, height: 54 },
    defaultWidth: 164,
    defaultHeight: 50,
    tags: ['arrow', 'double', 'bidirectional', 'compare', 'both', 'connector'],
    primitives: [
      { type: 'line', x1: 18, y1: 27, x2: 154, y2: 27, stroke: '#3B6CC9', strokeWidth: 5.5, strokeLinecap: 'round', tintRole: 'stroke' },
      { type: 'path', d: 'M 34 12 L 15 27 L 34 42', stroke: '#3B6CC9', strokeWidth: 5.5, strokeLinecap: 'round', strokeLinejoin: 'round', tintRole: 'stroke' },
      { type: 'path', d: 'M 138 12 L 157 27 L 138 42', stroke: '#3B6CC9', strokeWidth: 5.5, strokeLinecap: 'round', strokeLinejoin: 'round', tintRole: 'stroke' },
    ],
  },
  // 42. Dotted Pointer
  {
    id: 'arrows_dotted_pointer',
    categoryId: 'arrows',
    label: 'Dotted Pointer',
    viewBox: { width: 160, height: 76 },
    defaultWidth: 154,
    defaultHeight: 72,
    tags: ['arrow', 'dotted', 'dashed', 'pointer', 'arc', 'purple'],
    primitives: [
      {
        type: 'path',
        d: 'M 14 58 Q 74 8 134 38',
        stroke: '#7D5BA6',
        strokeWidth: 4.6,
        strokeLinecap: 'round',
        strokeDasharray: [3, 9],
        tintRole: 'stroke',
      },
      {
        type: 'polygon',
        points: [{ x: 146, y: 44 }, { x: 122, y: 49 }, { x: 132, y: 27 }],
        fill: '#7D5BA6',
        tintRole: 'fill',
      },
    ],
  },
  // 43. Ribbon Banner
  {
    id: 'arrows_ribbon_banner',
    categoryId: 'arrows',
    label: 'Ribbon Banner',
    viewBox: { width: 204, height: 68 },
    defaultWidth: 196,
    defaultHeight: 64,
    tags: ['banner', 'ribbon', 'header', 'title', 'scroll', 'callout'],
    primitives: [
      { type: 'polygon', points: [{ x: 6, y: 22 }, { x: 38, y: 22 }, { x: 38, y: 58 }, { x: 6, y: 58 }, { x: 18, y: 40 }], fill: '#F0B6C2', stroke: '#D67F93', strokeWidth: 1.8, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 198, y: 22 }, { x: 166, y: 22 }, { x: 166, y: 58 }, { x: 198, y: 58 }, { x: 186, y: 40 }], fill: '#F0B6C2', stroke: '#D67F93', strokeWidth: 1.8, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 30, y: 48 }, { x: 38, y: 48 }, { x: 38, y: 58 }], fill: '#C96A80' },
      { type: 'polygon', points: [{ x: 174, y: 48 }, { x: 166, y: 48 }, { x: 166, y: 58 }], fill: '#C96A80' },
      { type: 'rect', x: 30, y: 10, width: 144, height: 38, rx: 8, fill: '#FFF3F6', stroke: '#D67F93', strokeWidth: 2, tintRole: 'fill' },
      { type: 'rect', x: 36, y: 15, width: 132, height: 28, rx: 5, stroke: '#E59EAD', strokeWidth: 1.1, strokeDasharray: [4, 3] },
    ],
  },
  // 44. Speech Bubble
  {
    id: 'arrows_speech_bubble',
    categoryId: 'arrows',
    label: 'Speech Bubble',
    viewBox: { width: 172, height: 120 },
    defaultWidth: 162,
    defaultHeight: 112,
    tags: ['callout', 'speech', 'bubble', 'quote', 'comment', 'talk'],
    primitives: [
      {
        type: 'path',
        d: 'M 32 14 L 146 14 C 158 14 164 22 164 34 L 164 78 C 164 90 158 96 146 96 L 62 96 L 34 114 L 40 96 L 32 96 C 20 96 12 90 12 78 L 12 34 C 12 22 20 14 32 14 Z',
        fill: '#1A1B20',
        fillOpacity: 0.07,
      },
      {
        type: 'path',
        d: 'M 28 10 L 142 10 C 154 10 160 18 160 30 L 160 74 C 160 86 154 92 142 92 L 58 92 L 30 110 L 36 92 L 28 92 C 16 92 8 86 8 74 L 8 30 C 8 18 16 10 28 10 Z',
        fill: '#FFFDF8',
        stroke: '#3B6CC9',
        strokeWidth: 2.8,
        strokeLinejoin: 'round',
        tintRole: 'stroke',
      },
      { type: 'circle', cx: 64, cy: 52, r: 4.5, fill: '#A8C4F0' },
      { type: 'circle', cx: 84, cy: 52, r: 4.5, fill: '#A8C4F0' },
      { type: 'circle', cx: 104, cy: 52, r: 4.5, fill: '#A8C4F0' },
    ],
  },
  // 45. Thought Cloud
  {
    id: 'arrows_thought_cloud',
    categoryId: 'arrows',
    label: 'Thought Cloud',
    viewBox: { width: 176, height: 128 },
    defaultWidth: 164,
    defaultHeight: 118,
    tags: ['callout', 'thought', 'cloud', 'bubble', 'dream', 'idea'],
    primitives: [
      {
        type: 'path',
        d: 'M 42 84 C 22 84 14 70 18 56 C 14 40 28 24 46 28 C 54 12 80 10 94 22 C 110 12 136 18 140 36 C 158 38 166 56 156 72 C 152 82 140 86 128 84 Z',
        fill: '#F0F7FF',
        stroke: '#6FA3DB',
        strokeWidth: 2.6,
        strokeLinejoin: 'round',
        tintRole: 'stroke',
      },
      { type: 'circle', cx: 48, cy: 99, r: 7.5, fill: '#F0F7FF', stroke: '#6FA3DB', strokeWidth: 2.2 },
      { type: 'circle', cx: 32, cy: 113, r: 4.5, fill: '#F0F7FF', stroke: '#6FA3DB', strokeWidth: 2 },
    ],
  },
  // 46. Starburst Callout
  {
    id: 'arrows_starburst',
    categoryId: 'arrows',
    label: 'Starburst',
    viewBox: { width: 148, height: 128 },
    defaultWidth: 138,
    defaultHeight: 118,
    tags: ['callout', 'starburst', 'burst', 'pop', 'comic', 'emphasis', 'wow'],
    primitives: [
      {
        type: 'polygon',
        points: buildStarPoints(76, 66, 60, 40, 12, -15),
        fill: '#1A1B20',
        fillOpacity: 0.08,
      },
      {
        type: 'polygon',
        points: buildStarPoints(74, 64, 60, 40, 12, -15),
        fill: '#FFE478',
        stroke: '#E2556E',
        strokeWidth: 2.8,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
    ],
  },
  // 47. Highlight Swoosh
  {
    id: 'arrows_highlight_swoosh',
    categoryId: 'arrows',
    label: 'Highlight Swoosh',
    viewBox: { width: 192, height: 46 },
    defaultWidth: 186,
    defaultHeight: 44,
    tags: ['highlight', 'swoosh', 'underline', 'brush', 'marker', 'yellow'],
    primitives: [
      {
        type: 'path',
        d: 'M 14 28 C 60 16 132 16 178 24',
        stroke: '#FFE066',
        strokeWidth: 16,
        strokeLinecap: 'round',
        strokeOpacity: 0.72,
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 22 31 C 70 21 136 22 172 28',
        stroke: '#F7C948',
        strokeWidth: 4,
        strokeLinecap: 'round',
        strokeOpacity: 0.65,
      },
    ],
  },
  // 48. Bracket Note
  {
    id: 'arrows_bracket_note',
    categoryId: 'arrows',
    label: 'Bracket Note',
    viewBox: { width: 58, height: 164 },
    defaultWidth: 50,
    defaultHeight: 148,
    tags: ['bracket', 'brace', 'margin', 'group', 'summary', 'callout'],
    primitives: [
      {
        type: 'path',
        d: 'M 40 12 C 26 12 24 22 24 34 L 24 66 C 24 76 18 82 10 82 C 18 82 24 88 24 98 L 24 130 C 24 142 26 152 40 152',
        stroke: '#3C4252',
        strokeWidth: 4.2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        tintRole: 'stroke',
      },
      { type: 'circle', cx: 44, cy: 82, r: 5.5, fill: '#E2556E' },
    ],
  },
  // 49. Loop-de-Loop Arrow
  {
    id: 'arrows_loop_arrow',
    categoryId: 'arrows',
    label: 'Loop Arrow',
    viewBox: { width: 156, height: 88 },
    defaultWidth: 148,
    defaultHeight: 82,
    tags: ['arrow', 'loop', 'curly', 'whimsical', 'sage', 'pointer'],
    primitives: [
      {
        type: 'path',
        d: 'M 14 68 C 44 68 78 52 78 30 C 78 16 62 14 58 28 C 54 44 82 54 134 40',
        stroke: '#3E7D63',
        strokeWidth: 4.8,
        strokeLinecap: 'round',
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 118 28 L 138 39 L 122 54',
        stroke: '#3E7D63',
        strokeWidth: 4.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        tintRole: 'stroke',
      },
    ],
  },
];

const CUTE_STICKERS: StickerDefinition[] = [
  // 50. I Love Notes Heart
  {
    id: 'cute_iln_heart',
    categoryId: 'cute',
    label: 'I Love Notes Heart',
    viewBox: { width: 112, height: 106 },
    defaultWidth: 102,
    defaultHeight: 96,
    tags: ['heart', 'love', 'rose', 'pink', 'favorite', 'brand', 'cute'],
    primitives: [
      { type: 'path', d: buildHeartPath(58, 56, 86, 78), fill: '#1A1B20', fillOpacity: 0.08 },
      { type: 'path', d: buildHeartPath(56, 53, 86, 78), fill: '#E2556E', stroke: '#C23952', strokeWidth: 2.2, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'path', d: buildHeartPath(56, 54, 62, 55), fill: '#EE7289', fillOpacity: 0.55 },
      { type: 'path', d: 'M 28 38 C 28 28 36 24 42 26', stroke: '#FFFFFF', strokeWidth: 4.2, strokeLinecap: 'round', strokeOpacity: 0.78 },
      { type: 'path', d: buildSparkle4Path(94, 22, 8, 8), fill: '#FFD55A' },
    ],
  },
  // 51. Sparkles Cluster
  {
    id: 'cute_sparkles',
    categoryId: 'cute',
    label: 'Sparkles Cluster',
    viewBox: { width: 116, height: 108 },
    defaultWidth: 106,
    defaultHeight: 98,
    tags: ['sparkles', 'stars', 'glitter', 'magic', 'aesthetic', 'gold', 'shine'],
    primitives: [
      { type: 'path', d: buildSparkle4Path(50, 56, 32, 36), fill: '#FFD452', stroke: '#E09B24', strokeWidth: 2, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'path', d: buildSparkle4Path(88, 28, 17, 19), fill: '#F79FB3', stroke: '#D9647E', strokeWidth: 1.6, strokeLinejoin: 'round' },
      { type: 'path', d: buildSparkle4Path(84, 78, 12, 14), fill: '#8CC5F2', stroke: '#5493CC', strokeWidth: 1.4, strokeLinejoin: 'round' },
      { type: 'circle', cx: 22, cy: 26, r: 4, fill: '#FFD452' },
      { type: 'circle', cx: 24, cy: 84, r: 3, fill: '#F79FB3' },
    ],
  },
  // 52. Shooting Star
  {
    id: 'cute_shooting_star',
    categoryId: 'cute',
    label: 'Shooting Star',
    viewBox: { width: 162, height: 88 },
    defaultWidth: 152,
    defaultHeight: 82,
    tags: ['star', 'shooting', 'rainbow', 'wish', 'cute', 'magic', 'sparkle'],
    primitives: [
      { type: 'path', d: 'M 14 68 Q 56 34 106 34', stroke: '#F69EB2', strokeWidth: 8, strokeLinecap: 'round', strokeOpacity: 0.82 },
      { type: 'path', d: 'M 20 76 Q 60 44 108 42', stroke: '#FFE278', strokeWidth: 7, strokeLinecap: 'round', strokeOpacity: 0.85 },
      { type: 'path', d: 'M 28 82 Q 66 54 110 50', stroke: '#9FD4F9', strokeWidth: 6.5, strokeLinecap: 'round', strokeOpacity: 0.82 },
      { type: 'polygon', points: buildStarPoints(120, 40, 28, 13, 5, -72), fill: '#FFD64D', stroke: '#DC971E', strokeWidth: 2.2, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'circle', cx: 113, cy: 38, r: 2.2, fill: '#543A14' },
      { type: 'circle', cx: 125, cy: 38, r: 2.2, fill: '#543A14' },
      { type: 'path', d: 'M 116 44 Q 119 47 122 44', stroke: '#543A14', strokeWidth: 1.8, strokeLinecap: 'round' },
    ],
  },
  // 53. Crescent Moon
  {
    id: 'cute_crescent_moon',
    categoryId: 'cute',
    label: 'Crescent Moon',
    viewBox: { width: 108, height: 116 },
    defaultWidth: 98,
    defaultHeight: 106,
    tags: ['moon', 'crescent', 'night', 'sleep', 'celestial', 'aesthetic', 'dream'],
    primitives: [
      {
        type: 'path',
        d: 'M 66 16 C 36 18 16 44 20 72 C 24 98 52 110 78 98 C 56 96 42 78 44 54 C 46 34 56 22 66 16 Z',
        fill: '#FFE17D',
        stroke: '#D99E2B',
        strokeWidth: 2.2,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'line', x1: 74, y1: 30, x2: 74, y2: 48, stroke: '#D99E2B', strokeWidth: 1.4 },
      { type: 'polygon', points: buildStarPoints(74, 54, 9, 4.2, 5), fill: '#F79EB3', stroke: '#D46680', strokeWidth: 1.2, strokeLinejoin: 'round' },
      { type: 'path', d: buildSparkle4Path(88, 28, 7, 7), fill: '#FFD65A' },
      { type: 'circle', cx: 64, cy: 76, r: 2.6, fill: '#FFD65A' },
    ],
  },
  // 54. Sunburst
  {
    id: 'cute_sunburst',
    categoryId: 'cute',
    label: 'Sunburst',
    viewBox: { width: 118, height: 118 },
    defaultWidth: 108,
    defaultHeight: 108,
    tags: ['sun', 'sunburst', 'boho', 'summer', 'warm', 'morning', 'happy'],
    primitives: [
      ...[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg, idx): StickerPrimitive => {
        const rad = (deg * Math.PI) / 180;
        const r1 = 33;
        const r2 = idx % 2 === 0 ? 52 : 44;
        return {
          type: 'line',
          x1: 59 + Math.cos(rad) * r1,
          y1: 59 + Math.sin(rad) * r1,
          x2: 59 + Math.cos(rad) * r2,
          y2: 59 + Math.sin(rad) * r2,
          stroke: idx % 2 === 0 ? '#E89538' : '#F4BE52',
          strokeWidth: idx % 2 === 0 ? 4 : 3,
          strokeLinecap: 'round',
        };
      }),
      { type: 'circle', cx: 59, cy: 59, r: 26, fill: '#FFD55E', stroke: '#E0922A', strokeWidth: 2.2, tintRole: 'fill' },
      { type: 'circle', cx: 50, cy: 56, r: 2.4, fill: '#6A4113' },
      { type: 'circle', cx: 68, cy: 56, r: 2.4, fill: '#6A4113' },
      { type: 'ellipse', cx: 45, cy: 62, rx: 4, ry: 2.2, fill: '#F48C9E', fillOpacity: 0.65 },
      { type: 'ellipse', cx: 73, cy: 62, rx: 4, ry: 2.2, fill: '#F48C9E', fillOpacity: 0.65 },
      { type: 'path', d: 'M 53 63 Q 59 69 65 63', stroke: '#6A4113', strokeWidth: 2.2, strokeLinecap: 'round' },
    ],
  },
  // 55. Daisy Blossom
  {
    id: 'cute_daisy',
    categoryId: 'cute',
    label: 'Daisy Blossom',
    viewBox: { width: 112, height: 112 },
    defaultWidth: 102,
    defaultHeight: 102,
    tags: ['daisy', 'flower', 'blossom', 'spring', 'botanical', 'cute', 'floral'],
    primitives: [
      { type: 'ellipse', cx: 28, cy: 86, rx: 14, ry: 7, fill: '#6EA383', stroke: '#4A7B5E', strokeWidth: 1.5, rotation: -28, rotateCx: 28, rotateCy: 86 },
      { type: 'ellipse', cx: 84, cy: 84, rx: 13, ry: 6.5, fill: '#82B696', stroke: '#4A7B5E', strokeWidth: 1.5, rotation: 24, rotateCx: 84, rotateCy: 84 },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((deg): StickerPrimitive => {
        const rad = (deg * Math.PI) / 180;
        const px = 56 + Math.cos(rad) * 24;
        const py = 54 + Math.sin(rad) * 24;
        return {
          type: 'ellipse',
          cx: px,
          cy: py,
          rx: 14,
          ry: 9.5,
          fill: '#FFFDF8',
          stroke: '#E4D8C5',
          strokeWidth: 1.8,
          rotation: deg,
          rotateCx: px,
          rotateCy: py,
        };
      }),
      { type: 'circle', cx: 56, cy: 54, r: 16, fill: '#F8C544', stroke: '#D99C22', strokeWidth: 2, tintRole: 'fill' },
      { type: 'circle', cx: 51, cy: 49, r: 2.2, fill: '#FFE79A' },
      { type: 'circle', cx: 61, cy: 58, r: 1.8, fill: '#E09E20' },
    ],
  },
  // 56. Botanical Leaf
  {
    id: 'cute_botanical_leaf',
    categoryId: 'cute',
    label: 'Botanical Leaf',
    viewBox: { width: 96, height: 134 },
    defaultWidth: 88,
    defaultHeight: 122,
    tags: ['botanical', 'leaf', 'eucalyptus', 'plant', 'sage', 'green', 'nature'],
    primitives: [
      { type: 'path', d: 'M 48 124 Q 44 74 52 16', stroke: '#4A7C60', strokeWidth: 3, strokeLinecap: 'round' },
      { type: 'ellipse', cx: 52, cy: 18, rx: 9, ry: 13, fill: '#79B190', stroke: '#4A7C60', strokeWidth: 1.5, rotation: 8, rotateCx: 52, rotateCy: 18, tintRole: 'fill' },
      { type: 'ellipse', cx: 31, cy: 42, rx: 14, ry: 9, fill: '#649D7B', stroke: '#427155', strokeWidth: 1.5, rotation: -34, rotateCx: 31, rotateCy: 42 },
      { type: 'ellipse', cx: 68, cy: 48, rx: 14, ry: 9, fill: '#8BC0A0', stroke: '#4A7C60', strokeWidth: 1.5, rotation: 30, rotateCx: 68, rotateCy: 48 },
      { type: 'ellipse', cx: 29, cy: 76, rx: 15, ry: 9.5, fill: '#8BC0A0', stroke: '#4A7C60', strokeWidth: 1.5, rotation: -28, rotateCx: 29, rotateCy: 76 },
      { type: 'ellipse', cx: 67, cy: 84, rx: 15, ry: 9.5, fill: '#649D7B', stroke: '#427155', strokeWidth: 1.5, rotation: 26, rotateCx: 67, rotateCy: 84 },
      { type: 'ellipse', cx: 34, cy: 106, rx: 12, ry: 7.5, fill: '#9ECDB0', stroke: '#4A7C60', strokeWidth: 1.4, rotation: -24, rotateCx: 34, rotateCy: 106 },
    ],
  },
  // 57. Rainbow Arc
  {
    id: 'cute_rainbow_arc',
    categoryId: 'cute',
    label: 'Rainbow Arc',
    viewBox: { width: 156, height: 100 },
    defaultWidth: 148,
    defaultHeight: 94,
    tags: ['rainbow', 'boho', 'pastel', 'cloud', 'aesthetic', 'happy', 'color'],
    primitives: [
      { type: 'path', d: 'M 22 76 C 22 28 134 28 134 76', stroke: '#E87A8E', strokeWidth: 11, strokeLinecap: 'round' },
      { type: 'path', d: 'M 33 76 C 33 40 123 40 123 76', stroke: '#F4B66A', strokeWidth: 10.5, strokeLinecap: 'round' },
      { type: 'path', d: 'M 44 76 C 44 52 112 52 112 76', stroke: '#8CC4A3', strokeWidth: 10, strokeLinecap: 'round' },
      { type: 'path', d: 'M 55 76 C 55 62 101 62 101 76', stroke: '#93BCEB', strokeWidth: 9.5, strokeLinecap: 'round' },
      // Left cloud
      { type: 'circle', cx: 20, cy: 78, r: 11, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'circle', cx: 32, cy: 76, r: 12, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'circle', cx: 43, cy: 79, r: 9.5, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'rect', x: 18, y: 74, width: 26, height: 14, fill: '#FFFFFF' },
      // Right cloud
      { type: 'circle', cx: 113, cy: 79, r: 9.5, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'circle', cx: 124, cy: 76, r: 12, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'circle', cx: 136, cy: 78, r: 11, fill: '#FFFFFF', stroke: '#DDD7CE', strokeWidth: 1.6 },
      { type: 'rect', x: 112, y: 74, width: 26, height: 14, fill: '#FFFFFF' },
    ],
  },
  // 58. Cozy Coffee
  {
    id: 'cute_cozy_coffee',
    categoryId: 'cute',
    label: 'Cozy Coffee',
    viewBox: { width: 96, height: 124 },
    defaultWidth: 88,
    defaultHeight: 114,
    tags: ['coffee', 'latte', 'cup', 'cozy', 'aesthetic', 'study', 'cafe'],
    primitives: [
      { type: 'path', d: 'M 40 20 Q 36 12 42 6', stroke: '#D0B9A2', strokeWidth: 2.4, strokeLinecap: 'round' },
      { type: 'path', d: 'M 54 18 Q 50 10 56 4', stroke: '#D0B9A2', strokeWidth: 2.4, strokeLinecap: 'round' },
      { type: 'polygon', points: [{ x: 24, y: 42 }, { x: 72, y: 42 }, { x: 64, y: 116 }, { x: 32, y: 116 }], fill: '#FFF7EC', stroke: '#C8B098', strokeWidth: 2, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 26, y: 60 }, { x: 70, y: 60 }, { x: 67, y: 94 }, { x: 29, y: 94 }], fill: '#CFA47A', stroke: '#AA7D53', strokeWidth: 1.8, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'path', d: buildHeartPath(48, 77, 17, 15), fill: '#E2556E' },
      { type: 'rect', x: 18, y: 32, width: 60, height: 11, rx: 5, fill: '#FFFFFF', stroke: '#C8B098', strokeWidth: 2 },
      { type: 'rect', x: 25, y: 24, width: 46, height: 9, rx: 4, fill: '#F7EFE6', stroke: '#C8B098', strokeWidth: 1.8 },
    ],
  },
  // 59. Cute Cat
  {
    id: 'cute_cat',
    categoryId: 'cute',
    label: 'Cute Cat',
    viewBox: { width: 118, height: 110 },
    defaultWidth: 108,
    defaultHeight: 100,
    tags: ['cat', 'kitty', 'kawaii', 'cute', 'animal', 'pet', 'aesthetic'],
    primitives: [
      // Ears
      { type: 'polygon', points: [{ x: 24, y: 46 }, { x: 28, y: 12 }, { x: 52, y: 32 }], fill: '#FFF1DE', stroke: '#C79B74', strokeWidth: 2.4, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'polygon', points: [{ x: 94, y: 46 }, { x: 90, y: 12 }, { x: 66, y: 32 }], fill: '#FFF1DE', stroke: '#C79B74', strokeWidth: 2.4, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'polygon', points: [{ x: 30, y: 40 }, { x: 32, y: 21 }, { x: 46, y: 32 }], fill: '#F9B4C2' },
      { type: 'polygon', points: [{ x: 88, y: 40 }, { x: 86, y: 21 }, { x: 72, y: 32 }], fill: '#F9B4C2' },
      // Head
      { type: 'ellipse', cx: 59, cy: 64, rx: 40, ry: 34, fill: '#FFF4E6', stroke: '#C79B74', strokeWidth: 2.4, tintRole: 'fill' },
      // Forehead stripes
      { type: 'line', x1: 59, y1: 31, x2: 59, y2: 40, stroke: '#DFB690', strokeWidth: 3, strokeLinecap: 'round' },
      { type: 'line', x1: 51, y1: 33, x2: 53, y2: 40, stroke: '#DFB690', strokeWidth: 2.6, strokeLinecap: 'round' },
      { type: 'line', x1: 67, y1: 33, x2: 65, y2: 40, stroke: '#DFB690', strokeWidth: 2.6, strokeLinecap: 'round' },
      // Eyes & Blush
      { type: 'circle', cx: 43, cy: 60, r: 4, fill: '#3A2E2A' },
      { type: 'circle', cx: 75, cy: 60, r: 4, fill: '#3A2E2A' },
      { type: 'circle', cx: 41.8, cy: 58.6, r: 1.3, fill: '#FFFFFF' },
      { type: 'circle', cx: 73.8, cy: 58.6, r: 1.3, fill: '#FFFFFF' },
      { type: 'ellipse', cx: 34, cy: 69, rx: 6, ry: 3.5, fill: '#F79FB3', fillOpacity: 0.65 },
      { type: 'ellipse', cx: 84, cy: 69, rx: 6, ry: 3.5, fill: '#F79FB3', fillOpacity: 0.65 },
      // Nose & Smile
      { type: 'polygon', points: [{ x: 55.5, y: 66 }, { x: 62.5, y: 66 }, { x: 59, y: 70 }], fill: '#E87A90' },
      { type: 'path', d: 'M 51 74 Q 55 78 59 73 Q 63 78 67 74', stroke: '#6E5042', strokeWidth: 2, strokeLinecap: 'round' },
      // Whiskers
      { type: 'line', x1: 12, y1: 62, x2: 26, y2: 65, stroke: '#B58963', strokeWidth: 1.8, strokeLinecap: 'round' },
      { type: 'line', x1: 12, y1: 72, x2: 26, y2: 71, stroke: '#B58963', strokeWidth: 1.8, strokeLinecap: 'round' },
      { type: 'line', x1: 106, y1: 62, x2: 92, y2: 65, stroke: '#B58963', strokeWidth: 1.8, strokeLinecap: 'round' },
      { type: 'line', x1: 106, y1: 72, x2: 92, y2: 71, stroke: '#B58963', strokeWidth: 1.8, strokeLinecap: 'round' },
    ],
  },
  // 60. Smiling Cloud
  {
    id: 'cute_smiling_cloud',
    categoryId: 'cute',
    label: 'Smiling Cloud',
    viewBox: { width: 148, height: 98 },
    defaultWidth: 140,
    defaultHeight: 92,
    tags: ['cloud', 'smile', 'kawaii', 'cute', 'sky', 'weather', 'happy'],
    primitives: [
      {
        type: 'path',
        d: 'M 36 80 L 114 80 C 130 80 140 68 138 54 C 136 42 126 34 114 34 C 110 18 94 10 78 14 C 66 10 48 16 44 32 C 26 32 14 44 14 58 C 14 70 24 80 36 80 Z',
        fill: '#EEF7FF',
        stroke: '#8ABCEB',
        strokeWidth: 2.4,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'path', d: 'M 52 50 Q 57 44 62 50', stroke: '#3B5674', strokeWidth: 2.4, strokeLinecap: 'round' },
      { type: 'path', d: 'M 86 50 Q 91 44 96 50', stroke: '#3B5674', strokeWidth: 2.4, strokeLinecap: 'round' },
      { type: 'ellipse', cx: 47, cy: 59, rx: 6, ry: 3.4, fill: '#F8A1B4', fillOpacity: 0.7 },
      { type: 'ellipse', cx: 101, cy: 59, rx: 6, ry: 3.4, fill: '#F8A1B4', fillOpacity: 0.7 },
      { type: 'path', d: 'M 67 59 Q 74 66 81 59', stroke: '#3B5674', strokeWidth: 2.4, strokeLinecap: 'round' },
    ],
  },
];

const BADGE_STICKERS: StickerDefinition[] = [
  // 61. Gold Medal
  {
    id: 'badges_gold_medal',
    categoryId: 'badges',
    label: 'Gold Medal',
    viewBox: { width: 98, height: 128 },
    defaultWidth: 90,
    defaultHeight: 118,
    tags: ['badge', 'medal', 'gold', 'award', 'winner', 'first', 'achievement'],
    primitives: [
      { type: 'polygon', points: [{ x: 22, y: 8 }, { x: 44, y: 8 }, { x: 52, y: 54 }, { x: 34, y: 54 }], fill: '#E2556E', stroke: '#BA3850', strokeWidth: 1.6, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 76, y: 8 }, { x: 54, y: 8 }, { x: 46, y: 54 }, { x: 64, y: 54 }], fill: '#C9415A', stroke: '#A82E45', strokeWidth: 1.6, strokeLinejoin: 'round' },
      { type: 'circle', cx: 49, cy: 82, r: 34, fill: '#FFD24C', stroke: '#D6941E', strokeWidth: 2.6, tintRole: 'fill' },
      { type: 'circle', cx: 49, cy: 82, r: 26, fill: '#FFE278', stroke: '#DE9F28', strokeWidth: 1.6 },
      { type: 'polygon', points: buildStarPoints(49, 82, 16, 7.2, 5), fill: '#FFF6CF', stroke: '#D6941E', strokeWidth: 1.5, strokeLinejoin: 'round' },
    ],
  },
  // 62. Royal Crown
  {
    id: 'badges_crown',
    categoryId: 'badges',
    label: 'Crown',
    viewBox: { width: 122, height: 94 },
    defaultWidth: 112,
    defaultHeight: 86,
    tags: ['badge', 'crown', 'king', 'queen', 'vip', 'gold', 'top'],
    primitives: [
      {
        type: 'path',
        d: 'M 18 76 L 12 30 L 40 50 L 61 18 L 82 50 L 110 30 L 104 76 Z',
        fill: '#FFD452',
        stroke: '#D6921E',
        strokeWidth: 2.4,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'rect', x: 18, y: 74, width: 86, height: 11, rx: 4, fill: '#F2B632', stroke: '#C98316', strokeWidth: 2 },
      { type: 'circle', cx: 12, cy: 26, r: 5.5, fill: '#FFE588', stroke: '#D6921E', strokeWidth: 1.8 },
      { type: 'circle', cx: 61, cy: 14, r: 6.5, fill: '#FFE588', stroke: '#D6921E', strokeWidth: 1.8 },
      { type: 'circle', cx: 110, cy: 26, r: 5.5, fill: '#FFE588', stroke: '#D6921E', strokeWidth: 1.8 },
      { type: 'circle', cx: 61, cy: 60, r: 5.5, fill: '#E2556E' },
      { type: 'circle', cx: 38, cy: 63, r: 4, fill: '#5B9BE0' },
      { type: 'circle', cx: 84, cy: 63, r: 4, fill: '#5B9BE0' },
    ],
  },
  // 63. Trophy Cup
  {
    id: 'badges_trophy',
    categoryId: 'badges',
    label: 'Trophy',
    viewBox: { width: 108, height: 122 },
    defaultWidth: 98,
    defaultHeight: 112,
    tags: ['badge', 'trophy', 'cup', 'winner', 'champion', 'goal', 'gold'],
    primitives: [
      { type: 'path', d: 'M 26 26 C 8 26 8 54 28 56', stroke: '#E0A128', strokeWidth: 5, strokeLinecap: 'round' },
      { type: 'path', d: 'M 82 26 C 100 26 100 54 80 56', stroke: '#E0A128', strokeWidth: 5, strokeLinecap: 'round' },
      {
        type: 'path',
        d: 'M 24 16 L 84 16 L 80 54 C 78 72 68 80 54 80 C 40 80 30 72 28 54 Z',
        fill: '#FFD554',
        stroke: '#D6921E',
        strokeWidth: 2.4,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      { type: 'rect', x: 47, y: 80, width: 14, height: 16, fill: '#E8A82C', stroke: '#C48116', strokeWidth: 1.8 },
      { type: 'rect', x: 30, y: 95, width: 48, height: 10, rx: 4, fill: '#5D473A', stroke: '#3F2F26', strokeWidth: 1.8 },
      { type: 'rect', x: 24, y: 104, width: 60, height: 10, rx: 4, fill: '#4A382E', stroke: '#32251E', strokeWidth: 1.8 },
      { type: 'polygon', points: buildStarPoints(54, 44, 13, 6, 5), fill: '#FFF7D6' },
    ],
  },
  // 64. Flame Streak
  {
    id: 'badges_flame_streak',
    categoryId: 'badges',
    label: 'Flame Streak',
    viewBox: { width: 96, height: 118 },
    defaultWidth: 88,
    defaultHeight: 108,
    tags: ['badge', 'flame', 'fire', 'streak', 'hot', 'habit', 'motivation'],
    primitives: [
      {
        type: 'path',
        d: 'M 50 10 C 62 28 84 44 82 72 C 80 96 66 108 48 108 C 28 108 14 94 14 72 C 14 54 24 44 30 34 C 31 44 36 48 40 44 C 40 28 44 18 50 10 Z',
        fill: '#F26B3A',
        stroke: '#CC4820',
        strokeWidth: 2.4,
        strokeLinejoin: 'round',
        tintRole: 'fill',
      },
      {
        type: 'path',
        d: 'M 49 44 C 58 56 68 64 66 80 C 65 94 57 101 48 101 C 36 101 28 92 29 78 C 30 66 40 56 49 44 Z',
        fill: '#FFBC3B',
      },
      {
        type: 'path',
        d: 'M 48 68 C 54 75 58 81 56 90 C 55 96 51 99 47 99 C 42 99 38 94 39 88 C 40 80 44 74 48 68 Z',
        fill: '#FFF0A0',
      },
    ],
  },
  // 65. 100% Stamp
  {
    id: 'badges_100_stamp',
    categoryId: 'badges',
    label: '100% Stamp',
    viewBox: { width: 144, height: 92 },
    defaultWidth: 134,
    defaultHeight: 86,
    tags: ['badge', '100', 'perfect', 'score', 'stamp', 'exam', 'red'],
    primitives: [
      {
        type: 'text',
        text: '100%',
        x: 72,
        y: 38,
        fontSize: 30,
        color: '#D43B4B',
        strokeWidth: 4.8,
        letterSpacing: 2.2,
        rotation: -7,
        rotateCx: 72,
        rotateCy: 46,
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 22 65 Q 72 58 122 63',
        stroke: '#D43B4B',
        strokeWidth: 4.2,
        strokeLinecap: 'round',
        rotation: -7,
        rotateCx: 72,
        rotateCy: 46,
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 30 76 Q 74 70 116 74',
        stroke: '#D43B4B',
        strokeWidth: 3.6,
        strokeLinecap: 'round',
        rotation: -7,
        rotateCx: 72,
        rotateCy: 46,
        tintRole: 'stroke',
      },
    ],
  },
  // 66. Push Pin
  {
    id: 'badges_push_pin',
    categoryId: 'badges',
    label: 'Push Pin',
    viewBox: { width: 88, height: 98 },
    defaultWidth: 76,
    defaultHeight: 86,
    tags: ['stationery', 'pin', 'pushpin', 'tack', 'board', 'note', 'rose'],
    primitives: [
      { type: 'line', x1: 42, y1: 58, x2: 24, y2: 88, stroke: '#8E99AB', strokeWidth: 4.5, strokeLinecap: 'round' },
      { type: 'line', x1: 41, y1: 58, x2: 26, y2: 83, stroke: '#D2DAE6', strokeWidth: 1.6, strokeLinecap: 'round' },
      { type: 'ellipse', cx: 47, cy: 52, rx: 22, ry: 11, fill: '#C83B54', stroke: '#A1293F', strokeWidth: 1.8, rotation: 30, rotateCx: 47, rotateCy: 52 },
      { type: 'polygon', points: [{ x: 40, y: 44 }, { x: 56, y: 54 }, { x: 66, y: 34 }, { x: 50, y: 24 }], fill: '#E2556E', stroke: '#B6334C', strokeWidth: 1.6, strokeLinejoin: 'round', tintRole: 'fill' },
      { type: 'ellipse', cx: 61, cy: 25, rx: 17, ry: 9.5, fill: '#F06E85', stroke: '#B6334C', strokeWidth: 1.8, rotation: 30, rotateCx: 61, rotateCy: 25 },
      { type: 'ellipse', cx: 57, cy: 21, rx: 5.5, ry: 2.2, fill: '#FFFFFF', fillOpacity: 0.65, rotation: 30, rotateCx: 57, rotateCy: 21 },
    ],
  },
  // 67. Paperclip
  {
    id: 'badges_paperclip',
    categoryId: 'badges',
    label: 'Paperclip',
    viewBox: { width: 68, height: 128 },
    defaultWidth: 58,
    defaultHeight: 112,
    tags: ['stationery', 'paperclip', 'clip', 'office', 'metal', 'attach'],
    primitives: [
      {
        type: 'path',
        d: 'M 46 34 L 46 92 C 46 108 20 108 20 92 L 20 28 C 20 10 52 10 52 28 L 52 96 C 52 118 14 118 14 96 L 14 42',
        stroke: '#1A1B20',
        strokeWidth: 7.5,
        strokeLinecap: 'round',
        strokeOpacity: 0.1,
      },
      {
        type: 'path',
        d: 'M 44 32 L 44 90 C 44 106 18 106 18 90 L 18 26 C 18 8 50 8 50 26 L 50 94 C 50 116 12 116 12 94 L 12 40',
        stroke: '#5E6D87',
        strokeWidth: 6.2,
        strokeLinecap: 'round',
        tintRole: 'stroke',
      },
      {
        type: 'path',
        d: 'M 44 32 L 44 90 C 44 106 18 106 18 90 L 18 26 C 18 8 50 8 50 26 L 50 94 C 50 116 12 116 12 94 L 12 40',
        stroke: '#BCC8DB',
        strokeWidth: 2,
        strokeLinecap: 'round',
      },
    ],
  },
  // 68. Wax Seal
  {
    id: 'badges_wax_seal',
    categoryId: 'badges',
    label: 'Wax Seal',
    viewBox: { width: 112, height: 112 },
    defaultWidth: 100,
    defaultHeight: 100,
    tags: ['stationery', 'wax', 'seal', 'stamp', 'letter', 'vintage', 'heart'],
    primitives: [
      { type: 'path', d: buildScallopCirclePath(58, 58, 44, 12, 3.8), fill: '#1A1B20', fillOpacity: 0.12 },
      { type: 'path', d: buildScallopCirclePath(56, 56, 44, 12, 3.8), fill: '#B8344E', stroke: '#8E2036', strokeWidth: 2, tintRole: 'fill' },
      { type: 'circle', cx: 56, cy: 56, r: 32, fill: '#C9415A', stroke: '#93233A', strokeWidth: 2.2 },
      { type: 'circle', cx: 56, cy: 56, r: 27, stroke: '#E87E93', strokeWidth: 1.2, strokeOpacity: 0.55 },
      { type: 'path', d: buildHeartPath(56, 57, 30, 27), fill: '#99253C', stroke: '#F08EA1', strokeWidth: 1.2 },
    ],
  },
  // 69. Star Ribbon
  {
    id: 'badges_star_ribbon',
    categoryId: 'badges',
    label: 'Star Ribbon',
    viewBox: { width: 108, height: 134 },
    defaultWidth: 96,
    defaultHeight: 120,
    tags: ['badge', 'ribbon', 'rosette', 'star', 'award', 'blue', 'seal'],
    primitives: [
      { type: 'polygon', points: [{ x: 30, y: 74 }, { x: 50, y: 74 }, { x: 44, y: 126 }, { x: 34, y: 116 }, { x: 22, y: 124 }], fill: '#2B4B85', stroke: '#1E3663', strokeWidth: 1.6, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 58, y: 74 }, { x: 78, y: 74 }, { x: 86, y: 124 }, { x: 74, y: 116 }, { x: 64, y: 126 }], fill: '#3B6CC9', stroke: '#264C94', strokeWidth: 1.6, strokeLinejoin: 'round' },
      { type: 'path', d: buildScallopCirclePath(54, 50, 38, 16, 3.2), fill: '#3B6CC9', stroke: '#254B91', strokeWidth: 1.8, tintRole: 'fill' },
      { type: 'circle', cx: 54, cy: 50, r: 27, fill: '#2D54A1', stroke: '#8AB5F0', strokeWidth: 1.4 },
      { type: 'polygon', points: buildStarPoints(54, 50, 17, 7.8, 5), fill: '#FFD65A', stroke: '#E09B24', strokeWidth: 1.4, strokeLinejoin: 'round' },
    ],
  },
  // 70. Stationery Pencil
  {
    id: 'badges_pencil_charm',
    categoryId: 'badges',
    label: 'Stationery Pencil',
    viewBox: { width: 152, height: 52 },
    defaultWidth: 146,
    defaultHeight: 50,
    tags: ['stationery', 'pencil', 'draw', 'write', 'school', 'desk', 'yellow'],
    primitives: [
      // Pink eraser
      { type: 'rect', x: 8, y: 15, width: 18, height: 22, rx: 6, fill: '#F497AC', stroke: '#CE6B82', strokeWidth: 1.8 },
      // Silver ferrule
      { type: 'rect', x: 24, y: 15, width: 14, height: 22, fill: '#CFD7E3', stroke: '#8D98AB', strokeWidth: 1.6 },
      { type: 'line', x1: 29, y1: 16, x2: 29, y2: 36, stroke: '#9AA5B8', strokeWidth: 1.3 },
      { type: 'line', x1: 33, y1: 16, x2: 33, y2: 36, stroke: '#9AA5B8', strokeWidth: 1.3 },
      // Wooden barrel
      { type: 'rect', x: 38, y: 15, width: 78, height: 22, fill: '#F9CA4B', stroke: '#D49A22', strokeWidth: 1.8, tintRole: 'fill' },
      { type: 'line', x1: 39, y1: 22, x2: 115, y2: 22, stroke: '#FFE285', strokeWidth: 2.2 },
      { type: 'line', x1: 39, y1: 30, x2: 115, y2: 30, stroke: '#E0A82C', strokeWidth: 2 },
      // Sharpened cone & graphite tip
      { type: 'polygon', points: [{ x: 116, y: 15 }, { x: 144, y: 26 }, { x: 116, y: 37 }], fill: '#F5DEC0', stroke: '#C8A379', strokeWidth: 1.8, strokeLinejoin: 'round' },
      { type: 'polygon', points: [{ x: 134, y: 22 }, { x: 145, y: 26 }, { x: 134, y: 30 }], fill: '#2B2D36' },
    ],
  },
];

export const STICKER_CATALOG: readonly StickerDefinition[] = [
  ...WASHI_STICKERS,
  ...STUDY_STICKERS,
  ...STICKY_STICKERS,
  ...PLANNER_STICKERS,
  ...ARROW_STICKERS,
  ...CUTE_STICKERS,
  ...BADGE_STICKERS,
];

export const STICKER_BY_ID: Readonly<Record<string, StickerDefinition>> = Object.fromEntries(
  STICKER_CATALOG.map((s) => [s.id, s]),
);

export function getStickerById(stickerId: string): StickerDefinition | undefined {
  return STICKER_BY_ID[stickerId];
}

export function getStickersByCategory(categoryId: StickerCategoryId): StickerDefinition[] {
  return STICKER_CATALOG.filter((s) => s.categoryId === categoryId);
}

export function searchStickers(
  query: string,
  categoryId: StickerCategoryId | 'all' = 'all',
): StickerDefinition[] {
  const base =
    categoryId === 'all'
      ? STICKER_CATALOG
      : STICKER_CATALOG.filter((s) => s.categoryId === categoryId);
  const q = query.trim().toLowerCase();
  if (!q) return [...base];
  const terms = q.split(/\s+/).filter(Boolean);
  return base.filter((s) => {
    const haystack = `${s.label} ${s.categoryId} ${s.tags.join(' ')}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}
