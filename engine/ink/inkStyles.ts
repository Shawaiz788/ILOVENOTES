import type { BoundingBox } from '../../data/models/types';

export const RAINBOW_SPECTRUM_HEX = [
  '#FF3B5C',
  '#FF8A2B',
  '#FFD426',
  '#2AD17E',
  '#2E90FF',
  '#8B5CF6',
  '#FF4D9D',
];

export function dashIntervals(effect: 'dotted' | 'dashed', width: number): number[] {
  return effect === 'dotted'
    ? [0.4, Math.max(width * 2.25, 4)]
    : [Math.max(width * 3.2, 7), Math.max(width * 2, 5)];
}

export function gradientEndpoints(b: BoundingBox, rainbow = false) {
  if (rainbow) {
    // A fixed diagonal loses its colors on strokes perpendicular to it.
    const horizontal = b.maxX - b.minX >= b.maxY - b.minY;
    return {
      start: { x: b.minX, y: b.minY },
      end: { x: horizontal ? b.maxX : b.minX, y: horizontal ? b.minY : b.maxY },
    };
  }
  const spanW = Math.max(b.maxX - b.minX, 36);
  const spanH = Math.max(b.maxY - b.minY, 36);
  return {
    start: { x: b.minX, y: b.minY },
    end: { x: b.minX + spanW, y: b.minY + spanH * 0.65 },
  };
}
