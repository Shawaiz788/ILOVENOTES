import { createRulerWheelFilter, parseRulerDegrees } from '../engine/gestures/rulerMath';

test.each(['0', '360', '-360', '1.5', '-12.3', '044', '179.9'])(
  'accepts exact angle %s',
  (value) => {
    expect(parseRulerDegrees(value)).toBe(Number(value));
  },
);

test.each(['', '-', '361', '360.1', '-361', '1e2', '44.', '10.22', '1-0', '45°', '0000'])(
  'rejects invalid angle %s',
  (value) => expect(parseRulerDegrees(value)).toBeNull(),
);

test('keeps a diagonal swipe on one axis until the next gesture', () => {
  const rotate = createRulerWheelFilter();
  expect(rotate(-4, 5, 0)).toBeCloseTo(0.75);
  expect(rotate(-6, 4, 16)).toBeCloseTo(0.6);
  expect(rotate(-6, 4, 240)).toBeCloseTo(-0.9);
});

test('filters small reversals without losing deliberate fine adjustments', () => {
  const rotate = createRulerWheelFilter();
  expect(rotate(0, 1, 0)).toBeCloseTo(0.15);
  expect(rotate(0, -1, 12)).toBe(0);
  expect(rotate(0, 1, 24)).toBeCloseTo(0.15);
  expect(rotate(0, -1, 36)).toBe(0);
  expect(rotate(0, -1, 48)).toBeCloseTo(-0.3);
});
