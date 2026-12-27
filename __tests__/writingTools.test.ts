import { notesDb } from '../data/db/database';
import { useSettingsStore } from '../features/settings/settingsStore';
import type { Stroke, StrokePoint } from '../data/models/types';
import { detectScribbleToErase } from '../engine/ink/scribbleDetector';
import { computeStrokeBBox } from '../engine/ink/smoothing';
import { applyPrecisionEraser } from '../engine/ink/eraser';
import { createEraserSweep } from '../engine/ink/eraserSweep';
import { findLassoSelection } from '../engine/ink/lasso';
import { boxLasso, resizeHeldShape, visibleLaserTrails } from '../engine/ink/toolOptions';

function point(x: number, y: number): StrokePoint {
  return { x, y, pressure: 0.5, tilt: 0, t: 0 };
}
function ink(id: string, points: StrokePoint[], width = 1): Stroke {
  return {
    id,
    tool: 'ballpoint',
    width,
    color: '#111111',
    opacity: 1,
    blendMode: 'srcOver',
    createdAt: 0,
    points,
    bbox: computeStrokeBBox(points, width),
  };
}
function scratch(scale = 1) {
  return Array.from({ length: 7 }, (_, i) => point((i % 2 ? 40 : 0) / scale, (i * 2) / scale));
}

describe('Scribble targeting', () => {
  const target = ink('target', [point(3, 6), point(35, 6)]);
  const adjacent = ink('adjacent', [point(2, 15), point(36, 15)]);
  const crossing = ink('crossing', [point(20, -60), point(20, 60)]);
  const page = [target, adjacent, crossing];
  it('defaults to majority by length, preserves crossing and nearby ink', () => {
    expect(detectScribbleToErase(scratch(), page).erasedStrokeIds).toEqual(['target']);
  });
  it('distinguishes contact from adjustable proximity', () => {
    expect(detectScribbleToErase(scratch(), page, { mode: 'touch' }).erasedStrokeIds).toEqual([
      'target',
      'crossing',
    ]);
    expect(
      detectScribbleToErase(scratch(), page, { mode: 'radius', radius: 1 }).erasedStrokeIds,
    ).toEqual(['target', 'crossing']);
    expect(
      detectScribbleToErase(scratch(), page, { mode: 'radius', radius: 4 }).erasedStrokeIds,
    ).toEqual(['target', 'adjacent', 'crossing']);
  });
  test.each([1, 2, 4.5])('recognizes small gestures at %sx', (scale) => {
    const stroke = ink(
      'ink',
      [point(4 / scale, 6 / scale), point(36 / scale, 6 / scale)],
      1 / scale,
    );
    expect(
      detectScribbleToErase(scratch(scale), [stroke], { scale, width: 2 / scale }).erasedStrokeIds,
    ).toEqual(['ink']);
  });
  it('does not erase on a single crossing or a short normal pen stroke', () => {
    expect(detectScribbleToErase(scratch().slice(0, 4), page, { mode: 'touch' }).isScribble).toBe(
      false,
    );
  });
});
describe('Eraser sweep', () => {
  it('splits sparse lines at radius one', () => {
    const line = ink('line', [point(0, 0), point(100, 0)]);
    const result = applyPrecisionEraser(
      [line],
      point(50, -3),
      point(50, 3),
      { radius: 1, highlighterOnly: false },
      () => 'part',
    );
    expect(result.nextStrokes).toHaveLength(2);
    expect(result.nextStrokes[0]!.bbox.maxX).toBeLessThan(50);
    expect(result.nextStrokes[1]!.bbox.minX).toBeGreaterThan(50);
  });
  it('coalesces previews and commits one undoable edit across dense ink', () => {
    const initialRAF = globalThis.requestAnimationFrame,
      initialCancel = globalThis.cancelAnimationFrame;
    const schedule = jest.fn((_cb: FrameRequestCallback) => 1);
    globalThis.requestAnimationFrame = schedule;
    globalThis.cancelAnimationFrame = jest.fn();
    try {
      const page = Array.from({ length: 1000 }, (_, i) =>
        ink(String(i), [point(i, 0), point(i, 15)]),
      );
      const preview = jest.fn(),
        commit = jest.fn();
      const sweep = createEraserSweep(preview, commit, () => 'fragment');
      sweep.begin('p', page, point(0, 5), { radius: 1, highlighterOnly: false }, false);
      for (let i = 1; i <= 50; i++) sweep.move(point(i, 5));
      expect(schedule).toHaveBeenCalledTimes(1);
      schedule.mock.calls[0]![0](1);
      expect(preview).toHaveBeenCalledTimes(1);
      sweep.move(point(60, 5));
      sweep.finish();
      expect(commit).toHaveBeenCalledTimes(1);
      expect(commit.mock.calls[0]![1]).toBe(page);
      expect(commit.mock.calls[0]![2]).toHaveLength(938);
      expect(globalThis.cancelAnimationFrame).toHaveBeenCalledTimes(1);
      sweep.begin('p', page, point(0, 5), { radius: 200, highlighterOnly: false }, false);
      schedule.mock.calls[2]![0](2);
      sweep.finish(true);
      expect(preview).toHaveBeenLastCalledWith('p', page);
      expect(commit).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.requestAnimationFrame = initialRAF;
      globalThis.cancelAnimationFrame = initialCancel;
    }
  });
});
describe('Selection, held shapes and laser', () => {
  it('drags a square in reverse and distinguishes it from a rectangle', () => {
    const page = [ink('inside', [point(85, 85)]), ink('outside', [point(60, 85)])];
    const start = point(100, 100),
      end = point(50, 80);
    expect(findLassoSelection(boxLasso(start, end, true), page, []).strokeIds).toEqual(['inside']);
    expect(findLassoSelection(boxLasso(start, end), page, []).strokeIds).toEqual([
      'inside',
      'outside',
    ]);
  });
  it('scales the grabbed edges independently from the original snapped shape', () => {
    const points = boxLasso(point(10, 20), point(80, 70)).map((p) => point(p.x, p.y));
    const snap = { points, kind: 'rectangle' as const, pointer: point(10, 20) };
    const page = { width: 200, height: 200 };
    expect(computeStrokeBBox(resizeHeldShape(snap, point(30, 20), page))).toEqual({
      minX: 30,
      minY: 20,
      maxX: 80,
      maxY: 70,
    });
    expect(computeStrokeBBox(resizeHeldShape(snap, point(10, 5), page))).toEqual({
      minX: 10,
      minY: 5,
      maxX: 80,
      maxY: 70,
    });
    expect(resizeHeldShape(snap, point(10, 20), page)).toEqual(points);
  });
  it('retains the entire laser trail until pen up, then expires it on time', () => {
    const trail = {
      id: 'laser',
      width: 5,
      color: 'red',
      points: [point(1, 1), point(2, 2)],
      fadeAfterLift: true,
      liftedAt: null,
    };
    expect(visibleLaserTrails([trail], 5000, 500)[0]?.points).toHaveLength(2);
    expect(
      visibleLaserTrails([{ ...trail, fadeAfterLift: false }], 5000, 500)[0]?.points,
    ).toHaveLength(1);
    const lifted = { ...trail, liftedAt: 5000 };
    expect(visibleLaserTrails([lifted], 5499, 500)).toHaveLength(1);
    expect(visibleLaserTrails([lifted], 5500, 500)).toHaveLength(0);
  });
});

jest.mock('../data/db/database', () => ({
  notesDb: { init: jest.fn(), getSetting: jest.fn(), setSetting: jest.fn(async () => {}) },
}));
jest.mock('../data/models/id', () => ({ createId: jest.fn() }));

it('uses conservative defaults and restores tool preferences on next launch', async () => {
  jest.useFakeTimers();
  try {
    const original = useSettingsStore.getInitialState();
    expect(original.scribbleMode).toBe('majority');
    original.setScribbleMode('radius');
    original.setScribbleRadius(7);
    original.setLassoMode('square');
    original.setLaserWidth(9);
    original.setLaserFadeAfterLift(true);
    jest.runOnlyPendingTimers();
    const payload = jest.mocked(notesDb.setSetting).mock.calls[0]![1];
    useSettingsStore.setState(original);
    jest.mocked(notesDb.getSetting).mockResolvedValueOnce(payload);
    await original.hydrateSettings();
    expect(useSettingsStore.getState()).toMatchObject({
      scribbleMode: 'radius',
      scribbleRadius: 7,
      lassoMode: 'square',
      laserWidth: 9,
      laserFadeAfterLift: true,
    });
  } finally {
    jest.useRealTimers();
  }
});
