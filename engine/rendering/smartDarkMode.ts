/**
 * Smart Dark Mode rendering utilities for "I Love Notes".
 *
 * Adapts light stationery sheets & dark ink strokes purely at render time for
 * comfortable night writing, without mutating stored stroke colors or exported PDFs.
 */

import type { PaperBackgroundId } from '../../data/models/types';
import { PAPER_PALETTES, type PaperPalette } from '../../ui/theme/tokens';

export function getEffectivePaperPalette(
  background: PaperBackgroundId,
  smartDarkActive: boolean,
): PaperPalette {
  if (smartDarkActive && background !== 'dark') {
    return PAPER_PALETTES.dark;
  }
  return PAPER_PALETTES[background] ?? PAPER_PALETTES.white;
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  return null;
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

/**
 * Computes relative perceived luminance in [0, 1].
 */
function relativeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * When Smart Dark Mode is active on a light page (`background !== 'dark'`),
 * dark ink colors (black, charcoal, navy, dark forest, etc.) are lifted to crisp
 * light tones so they remain legible on dark paper, while bright colors stay intact.
 */
export function adaptStrokeColorForSmartDark(
  hex: string,
  background: PaperBackgroundId,
  smartDarkActive: boolean,
): string {
  if (!smartDarkActive || background === 'dark') {
    return hex;
  }

  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;

  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
  if (lum >= 0.28) {
    return hex;
  }

  const maxC = Math.max(rgb.r, rgb.g, rgb.b);
  const minC = Math.min(rgb.r, rgb.g, rgb.b);
  const chroma = maxC - minC;

  // Neutral darks (black, charcoal, warm ink) -> crisp warm chalk
  if (chroma < 26) {
    return '#F3F1EC';
  }

  // Tinted darks (navy, dark green, burgundy) -> blend strongly toward crisp pastel tint
  const lift = 0.68;
  const nr = rgb.r + (245 - rgb.r) * lift;
  const ng = rgb.g + (245 - rgb.g) * lift;
  const nb = rgb.b + (248 - rgb.b) * lift;
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}
