/**
 * Pure SVG vector path generators for customizable predefined shapes.
 * Zero React Native dependencies so Skia, react-native-svg previews, Web fallback,
 * and pdf-lib vector PDF export render 100% identical geometry.
 */

import type { ShapeKind } from '../../data/models/types';

export interface ShapeCatalogItem {
  id: ShapeKind;
  label: string;
  defaultWidth: number;
  defaultHeight: number;
  isOpen?: boolean;
}

export const SHAPE_CATALOG: ShapeCatalogItem[] = [
  { id: 'rectangle', label: 'Rectangle', defaultWidth: 200, defaultHeight: 130 },
  { id: 'square', label: 'Square', defaultWidth: 150, defaultHeight: 150 },
  { id: 'rounded_rect', label: 'Rounded', defaultWidth: 200, defaultHeight: 130 },
  { id: 'circle', label: 'Circle', defaultWidth: 150, defaultHeight: 150 },
  { id: 'triangle', label: 'Triangle', defaultWidth: 170, defaultHeight: 150 },
  { id: 'diamond', label: 'Diamond', defaultWidth: 150, defaultHeight: 150 },
  { id: 'star', label: 'Star', defaultWidth: 160, defaultHeight: 160 },
  { id: 'heart', label: 'Heart', defaultWidth: 160, defaultHeight: 148 },
  { id: 'line', label: 'Line', defaultWidth: 210, defaultHeight: 32, isOpen: true },
  { id: 'arrow', label: 'Arrow', defaultWidth: 210, defaultHeight: 48, isOpen: true },
];

function f(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0';
}

/**
 * Generates an SVG path string inside the bounding rectangle `(x, y, width, height)`.
 */
export function buildShapeSvgPath(
  kind: ShapeKind,
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius = 14,
): string {
  const w = Math.max(width, 4);
  const h = Math.max(height, 4);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  switch (kind) {
    case 'rectangle':
    case 'square':
      return `M ${f(x)} ${f(y)} L ${f(x + w)} ${f(y)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`;

    case 'rounded_rect': {
      const r = Math.min(Math.max(cornerRadius, 0), w * 0.45, h * 0.45);
      return [
        `M ${f(x + r)} ${f(y)}`,
        `L ${f(x + w - r)} ${f(y)}`,
        `Q ${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)}`,
        `L ${f(x + w)} ${f(y + h - r)}`,
        `Q ${f(x + w)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)}`,
        `L ${f(x + r)} ${f(y + h)}`,
        `Q ${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - r)}`,
        `L ${f(x)} ${f(y + r)}`,
        `Q ${f(x)} ${f(y)} ${f(x + r)} ${f(y)}`,
        'Z',
      ].join(' ');
    }

    case 'circle': {
      const rx = w * 0.5;
      const ry = h * 0.5;
      // 4-cubic-bezier ellipse approximation (works cleanly in Skia, SVG & pdf-lib!)
      const kx = rx * 0.55228475;
      const ky = ry * 0.55228475;
      return [
        `M ${f(cx)} ${f(y)}`,
        `C ${f(cx + kx)} ${f(y)} ${f(x + w)} ${f(cy - ky)} ${f(x + w)} ${f(cy)}`,
        `C ${f(x + w)} ${f(cy + ky)} ${f(cx + kx)} ${f(y + h)} ${f(cx)} ${f(y + h)}`,
        `C ${f(cx - kx)} ${f(y + h)} ${f(x)} ${f(cy + ky)} ${f(x)} ${f(cy)}`,
        `C ${f(x)} ${f(cy - ky)} ${f(cx - kx)} ${f(y)} ${f(cx)} ${f(y)}`,
        'Z',
      ].join(' ');
    }

    case 'triangle':
      return `M ${f(cx)} ${f(y)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`;

    case 'diamond':
      return `M ${f(cx)} ${f(y)} L ${f(x + w)} ${f(cy)} L ${f(cx)} ${f(y + h)} L ${f(x)} ${f(cy)} Z`;

    case 'star': {
      const outerRx = w * 0.5;
      const outerRy = h * 0.5;
      const innerRx = outerRx * 0.4;
      const innerRy = outerRy * 0.4;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const rx = i % 2 === 0 ? outerRx : innerRx;
        const ry = i % 2 === 0 ? outerRy : innerRy;
        const px = cx + Math.cos(angle) * rx;
        const py = cy + Math.sin(angle) * ry;
        pts.push(`${i === 0 ? 'M' : 'L'} ${f(px)} ${f(py)}`);
      }
      pts.push('Z');
      return pts.join(' ');
    }

    case 'heart': {
      // Smooth symmetric heart inside (x, y, w, h)
      return [
        `M ${f(cx)} ${f(y + h * 0.28)}`,
        `C ${f(cx - w * 0.06)} ${f(y + h * 0.02)} ${f(x)} ${f(y + h * 0.02)} ${f(x)} ${f(y + h * 0.32)}`,
        `C ${f(x)} ${f(y + h * 0.62)} ${f(cx - w * 0.16)} ${f(y + h * 0.78)} ${f(cx)} ${f(y + h)}`,
        `C ${f(cx + w * 0.16)} ${f(y + h * 0.78)} ${f(x + w)} ${f(y + h * 0.62)} ${f(x + w)} ${f(y + h * 0.32)}`,
        `C ${f(x + w)} ${f(y + h * 0.02)} ${f(cx + w * 0.06)} ${f(y + h * 0.02)} ${f(cx)} ${f(y + h * 0.28)}`,
        'Z',
      ].join(' ');
    }

    case 'line':
      return `M ${f(x)} ${f(cy)} L ${f(x + w)} ${f(cy)}`;

    case 'arrow': {
      const headLen = Math.min(w * 0.28, Math.max(h * 0.45, 14));
      const headHalfH = Math.min(h * 0.42, headLen * 0.85);
      const tipX = x + w;
      return [
        `M ${f(x)} ${f(cy)}`,
        `L ${f(tipX)} ${f(cy)}`,
        `M ${f(tipX - headLen)} ${f(cy - headHalfH)}`,
        `L ${f(tipX)} ${f(cy)}`,
        `L ${f(tipX - headLen)} ${f(cy + headHalfH)}`,
      ].join(' ');
    }
  }
}
