import type { StrokePoint } from '../data/models/types';
import { appendInkPoint, stabilizeStroke } from '../engine/ink/smoothing';
import { dashIntervals, gradientEndpoints } from '../engine/ink/inkStyles';

const samples: StrokePoint[] = Array.from({ length: 121 }, (_, i) => ({
  x: 1.7 * i,
  y: 30 + Math.sin(i * Math.PI / 5) * 3 + Math.sin(i * 2.7),
  pressure: 0.3 + 0.1 * Math.cos(i),
  tilt: 0,
  t: i * 8,
}));

test('slow wobbles get progressively smaller, while zero leaves the input untouched', () => {
  expect(stabilizeStroke(samples, 0)).toBe(samples);
  const deviations = [0, 20, 40, 68, 90, 100].map((level) => {
    const filtered = stabilizeStroke(samples, level);
    return filtered.slice(4, -1).reduce((sum, p) => sum + (p.y - 30) ** 2, 0);
  });
  for (let i = 1; i < deviations.length; i++)
    expect(deviations[i]).toBeLessThan(deviations[i - 1]!);
  expect(deviations[5]).toBeLessThan(deviations[0]! * 0.3);
});

test.each([0, 1, 35, 68, 100])('live samples match saved ink at %i percent', (level) => {
  const live: StrokePoint[] = [];
  let neighbor = null;
  for (const sample of samples) {
    const old = live.slice(0, -1);
    neighbor = appendInkPoint(live, sample, neighbor, level);
    expect(live[live.length - 1]).toBe(sample);
    expect(live.slice(0, -2)).toEqual(old);
  }
  expect(live).toEqual(stabilizeStroke(samples, level));
  expect(live[0]).toBe(samples[0]);
  expect(live.map(({ t, tilt, pressure }) => [t, tilt, pressure])).toEqual(
    samples.map(({ t, tilt, pressure }) => [t, tilt, pressure]),
  );
  if (level === 0) expect(live.every((p, i) => p === samples[i])).toBe(true);
});

test('round dots and dashes have gaps even on thick nibs', () => {
  for (const width of [0.2, 1, 8, 30]) {
    const [dot, gap] = dashIntervals('dotted', width);
    const [dash, space] = dashIntervals('dashed', width);
    expect(dot).toBeLessThan(dash!);
    expect(gap).toBeGreaterThan(width);
    expect(space).toBeGreaterThan(width);
  }
});

test('rainbow spans horizontal and vertical strokes', () => {
  const box = { minX: 0, minY: 0, maxX: 120, maxY: 8 };
  expect(gradientEndpoints(box, true).end).toEqual({ x: 120, y: 0 });
  expect(gradientEndpoints({ ...box, maxY: 200 }, true).end).toEqual({ x: 0, y: 200 });
});
