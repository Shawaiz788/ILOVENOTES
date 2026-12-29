import { lassoTransform, type LassoDrag } from '../engine/gestures/lassoDrag';

const drag: LassoDrag = {
  mode: 'move',
  start: { x: 240, y: 130 },
  screenScale: 0.5,
  box: { minX: 30, minY: 50, maxX: 130, maxY: 100 },
  page: { width: 300, height: 400 },
};

describe('Web lasso drag', () => {
  test('converts screen movement to page units without accumulating preview offsets', () => {
    const point = { x: 250, y: 120 };
    expect(lassoTransform(drag, point)).toEqual({ dx: 20, dy: -20, scale: 1 });
    expect(lassoTransform({ ...drag, screenScale: 2 }, point)).toEqual({ dx: 5, dy: -5, scale: 1 });
    expect(lassoTransform(drag, drag.start)).toBeNull();
  });

  test('taps, jitter and attempts to move past a boundary do not create edits', () => {
    expect(lassoTransform(drag, { x: 241, y: 131 })).toBeNull();
    const edge = { ...drag, box: { ...drag.box, minX: -4 } };
    expect(lassoTransform(edge, { x: 200, y: 130 })).toBeNull();
    expect(lassoTransform(edge, { x: 200, y: 140 })).toEqual({ dx: 0, dy: 20, scale: 1 });
  });

  test('keeps the group on the original page even if the pointer leaves it', () => {
    expect(lassoTransform(drag, { x: 0, y: 500 })).toEqual({ dx: -30, dy: 300, scale: 1 });
  });

  test('resizes about the top left corner without jumping to the center of the handle', () => {
    const resize: LassoDrag = { ...drag, mode: 'resize' };
    expect(lassoTransform(resize, drag.start)).toBeNull();
    const t = lassoTransform(resize, { x: 290, y: 155 })!;
    expect(t.scale).toBe(2);
    expect(t.scale * drag.box.minX + t.dx).toBe(drag.box.minX);
    expect(t.scale * drag.box.minY + t.dy).toBe(drag.box.minY);
    expect(lassoTransform(resize, { x: 1000, y: 800 })!.scale).toBeCloseTo(2.7);
    expect(lassoTransform(resize, { x: 0, y: 0 })!.scale).toBe(0.25);
  });
});
