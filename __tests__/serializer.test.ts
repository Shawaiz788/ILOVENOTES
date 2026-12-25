import {
  decodePoints,
  deserializePageContent,
  encodePoints,
  serializePageContent,
} from '../engine/ink/serializer';
import { computeStrokeBBox } from '../engine/ink/smoothing';
import type { PageContent, Stroke, StrokePoint } from '../data/models/types';

describe('Compact Delta Page Serializer (.ilnp)', () => {
  test('round-trips stroke points within 0.1pt spatial and 0.01 pressure quantization', () => {
    const points: StrokePoint[] = [
      { x: 12.34, y: 45.67, pressure: 0.42, tilt: 0.15, t: 0 },
      { x: 18.91, y: 52.12, pressure: 0.78, tilt: 0.22, t: 16 },
      { x: 125.55, y: 310.04, pressure: 0.63, tilt: -0.05, t: 48 },
    ];
    const encoded = encodePoints(points);
    const decoded = decodePoints(encoded);

    expect(decoded).toHaveLength(points.length);
    for (let i = 0; i < points.length; i++) {
      expect(decoded[i]!.x).toBeCloseTo(points[i]!.x, 1);
      expect(decoded[i]!.y).toBeCloseTo(points[i]!.y, 1);
      expect(decoded[i]!.pressure).toBeCloseTo(points[i]!.pressure, 2);
      expect(decoded[i]!.tilt).toBeCloseTo(points[i]!.tilt, 2);
      expect(decoded[i]!.t).toBe(points[i]!.t);
    }
  });

  test('serializes and deserializes a full page with multiple pen types', () => {
    const pts: StrokePoint[] = [
      { x: 50, y: 100, pressure: 0.5, tilt: 0, t: 0 },
      { x: 250, y: 100, pressure: 0.8, tilt: 0.1, t: 50 },
    ];
    const page: PageContent = {
      version: 1,
      pageId: 'pg_test_1',
      updatedAt: 1700000000000,
      objects: [],
      strokes: [
        {
          id: 'stk_1',
          tool: 'highlighter',
          color: '#FFE26A',
          width: 22,
          opacity: 0.36,
          blendMode: 'multiply',
          points: pts,
          bbox: computeStrokeBBox(pts, 22),
          createdAt: 1700000000000,
          isStraight: true,
        },
      ],
    };

    const raw = serializePageContent(page);
    const restored = deserializePageContent(raw, 'pg_test_1');

    expect(restored.pageId).toBe('pg_test_1');
    expect(restored.strokes).toHaveLength(1);
    expect(restored.strokes[0]!.tool).toBe('highlighter');
    expect(restored.strokes[0]!.isStraight).toBe(true);
    expect(restored.strokes[0]!.raw).toBeUndefined();
    expect(restored.strokes[0]!.bbox.maxX).toBeGreaterThan(250);
  });

  test('round-trips optional raw (0% stabilizer) flag cleanly while staying backward compatible', () => {
    const pts: StrokePoint[] = [
      { x: 10, y: 10, pressure: 0.5, tilt: 0, t: 0 },
      { x: 20, y: 30, pressure: 0.6, tilt: 0, t: 16 },
      { x: 30, y: 10, pressure: 0.5, tilt: 0, t: 32 },
    ];
    const page: PageContent = {
      version: 1,
      pageId: 'pg_raw',
      updatedAt: 1700000001000,
      objects: [],
      strokes: [
        {
          id: 'stk_raw',
          tool: 'fountain',
          color: '#1A1B20',
          width: 3,
          opacity: 1,
          blendMode: 'srcOver',
          points: pts,
          bbox: computeStrokeBBox(pts, 4),
          createdAt: 1700000001000,
          raw: true,
          nibVersion: 2,
        },
        {
          id: 'stk_smooth',
          tool: 'ballpoint',
          color: '#1A1B20',
          width: 2.5,
          opacity: 1,
          blendMode: 'srcOver',
          points: pts,
          bbox: computeStrokeBBox(pts, 4),
          createdAt: 1700000001010,
        },
      ],
    };

    const encoded = serializePageContent(page);
    const decoded = deserializePageContent(encoded, 'pg_raw');
    expect(decoded.strokes).toHaveLength(2);
    expect(decoded.strokes[0]!.nibVersion).toBe(2);
    expect(decoded.strokes[1]!.nibVersion).toBeUndefined();
    expect(decoded.strokes[0]!.raw).toBe(true);
    expect(decoded.strokes[1]!.raw).toBeUndefined();
  });

  test('handles 5,000 strokes compactly and rapidly', () => {
    const strokes: Stroke[] = Array.from({ length: 5000 }, (_, i) => {
      const pts: StrokePoint[] = [
        { x: (i % 50) * 10, y: Math.floor(i / 50) * 8, pressure: 0.5, tilt: 0, t: 0 },
        { x: (i % 50) * 10 + 12, y: Math.floor(i / 50) * 8 + 4, pressure: 0.65, tilt: 0, t: 16 },
        { x: (i % 50) * 10 + 25, y: Math.floor(i / 50) * 8 + 2, pressure: 0.55, tilt: 0, t: 32 },
      ];
      return {
        id: `s_${i}`,
        tool: 'fountain',
        color: '#1A1B20',
        width: 3,
        opacity: 1,
        blendMode: 'srcOver',
        points: pts,
        bbox: computeStrokeBBox(pts, 3),
        createdAt: 1000 + i,
      };
    });

    const page: PageContent = {
      version: 1,
      pageId: 'pg_stress',
      strokes,
      objects: [],
      updatedAt: 2000,
    };

    const raw = serializePageContent(page);
    const restored = deserializePageContent(raw, 'pg_stress');

    expect(restored.strokes).toHaveLength(5000);
    // Compact delta format stays well under 1MB even for 5,000 strokes
    expect(raw.length).toBeLessThan(950_000);
  });
});
