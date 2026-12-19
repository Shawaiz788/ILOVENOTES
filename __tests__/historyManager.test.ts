import { HistoryManager } from '../engine/history/HistoryManager';
import { computeStrokeBBox } from '../engine/ink/smoothing';
import type { Stroke } from '../data/models/types';

function makeStroke(id: string): Stroke {
  const points = [
    { x: 0, y: 0, pressure: 0.5, tilt: 0, t: 0 },
    { x: 10, y: 10, pressure: 0.5, tilt: 0, t: 10 },
  ];
  return {
    id,
    tool: 'fountain',
    color: '#1A1B20',
    width: 3,
    opacity: 1,
    blendMode: 'srcOver',
    points,
    bbox: computeStrokeBBox(points, 3),
    createdAt: Date.now(),
  };
}

describe('HistoryManager Undo / Redo Engine', () => {
  test('add_stroke undo and redo preserves order and clears redo on new push', () => {
    const history = new HistoryManager(50);
    const s1 = makeStroke('s1');
    const s2 = makeStroke('s2');
    const s3 = makeStroke('s3');

    let strokes: Stroke[] = [s1];
    history.push({ type: 'add_stroke', stroke: s1 });

    strokes = [...strokes, s2];
    history.push({ type: 'add_stroke', stroke: s2 });

    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);

    const u1 = history.undo(strokes);
    expect(u1.didUndo).toBe(true);
    expect(u1.strokes.map((s) => s.id)).toEqual(['s1']);
    expect(history.canRedo).toBe(true);

    const r1 = history.redo(u1.strokes);
    expect(r1.didRedo).toBe(true);
    expect(r1.strokes.map((s) => s.id)).toEqual(['s1', 's2']);

    // Undo once, then push new stroke -> redo stack must clear
    const u2 = history.undo(r1.strokes);
    history.push({ type: 'add_stroke', stroke: s3 });
    expect(history.canRedo).toBe(false);
    expect(history.undo([...u2.strokes, s3]).strokes.map((s) => s.id)).toEqual(['s1']);
  });

  test('remove_strokes restores exact original z-order on undo', () => {
    const history = new HistoryManager();
    const s1 = makeStroke('s1');
    const s2 = makeStroke('s2');
    const s3 = makeStroke('s3');

    history.push({
      type: 'remove_strokes',
      removed: [{ index: 1, stroke: s2 }],
    });

    const afterRemove = [s1, s3];
    const undone = history.undo(afterRemove);
    expect(undone.strokes.map((s) => s.id)).toEqual(['s1', 's2', 's3']);

    const redone = history.redo(undone.strokes);
    expect(redone.strokes.map((s) => s.id)).toEqual(['s1', 's3']);
  });

  test('clear_page and replace_strokes are fully reversible', () => {
    const history = new HistoryManager();
    const initial = [makeStroke('a'), makeStroke('b')];

    history.push({ type: 'clear_page', previousStrokes: initial });
    const restored = history.undo([]);
    expect(restored.strokes.map((s) => s.id)).toEqual(['a', 'b']);

    const replaced = [makeStroke('c')];
    history.push({ type: 'replace_strokes', before: initial, after: replaced });
    expect(history.undo(replaced).strokes.map((s) => s.id)).toEqual(['a', 'b']);
  });

  test('enforces maxDepth cap cleanly', () => {
    const history = new HistoryManager(3);
    for (let i = 0; i < 6; i++) {
      history.push({ type: 'add_stroke', stroke: makeStroke(`s${i}`) });
    }
    expect(history.undoCount).toBe(3);
  });
});
