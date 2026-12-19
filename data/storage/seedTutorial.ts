/**
 * Builds a friendly starter "Welcome to I Love Notes" page with vector-drawn
 * heart motif strokes so first-time users immediately experience crisp Skia
 * rendering, undo/redo, eraser, and PDF export right out of the box.
 */

import type { Stroke, StrokePoint } from '../models/types';
import { computeStrokeBBox } from '../../engine/ink/smoothing';

function makeHeartPoints(cx: number, cy: number, scale: number): StrokePoint[] {
  const pts: StrokePoint[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t)
    );
    // Natural calligraphic pressure variation around the heart curve
    const pressure = 0.45 + 0.4 * Math.abs(Math.sin(t + 0.6));
    pts.push({
      x: cx + hx * scale,
      y: cy + hy * scale,
      pressure,
      tilt: 0.12,
      t: i * 16,
    });
  }
  return pts;
}

function makeWaveUnderline(x1: number, x2: number, y: number): StrokePoint[] {
  const pts: StrokePoint[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    pts.push({
      x: x1 + (x2 - x1) * frac,
      y: y + Math.sin(frac * Math.PI * 4) * 3.5,
      pressure: 0.55 + 0.25 * Math.sin(frac * Math.PI),
      tilt: 0,
      t: i * 14,
    });
  }
  return pts;
}

function makeHighlightBar(x1: number, x2: number, y: number): StrokePoint[] {
  return [
    { x: x1, y, pressure: 0.6, tilt: 0, t: 0 },
    { x: (x1 + x2) / 2, y, pressure: 0.6, tilt: 0, t: 120 },
    { x: x2, y, pressure: 0.6, tilt: 0, t: 240 },
  ];
}

export function buildWelcomeStrokes(): Stroke[] {
  const now = Date.now();
  const heartPts = makeHeartPoints(297, 250, 5.2);
  const highlightPts = makeHighlightBar(160, 434, 388);
  const underlinePts = makeWaveUnderline(172, 422, 412);

  return [
    {
      id: 'seed_highlight_1',
      tool: 'highlighter',
      color: '#FFE26A',
      width: 24,
      opacity: 0.36,
      blendMode: 'multiply',
      points: highlightPts,
      bbox: computeStrokeBBox(highlightPts, 24),
      createdAt: now - 2000,
      isStraight: true,
    },
    {
      id: 'seed_heart_1',
      tool: 'fountain',
      color: '#E2556E',
      width: 5.5,
      opacity: 1,
      blendMode: 'srcOver',
      points: heartPts,
      bbox: computeStrokeBBox(heartPts, 8),
      createdAt: now - 1500,
    },
    {
      id: 'seed_wave_1',
      tool: 'brush',
      color: '#2D4B8E',
      width: 4.5,
      opacity: 0.96,
      blendMode: 'srcOver',
      points: underlinePts,
      bbox: computeStrokeBBox(underlinePts, 8),
      createdAt: now - 1000,
    },
  ];
}
