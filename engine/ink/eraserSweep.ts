import type { Stroke } from '../../data/models/types';
import type { Point2D } from './smoothing';
import { applyPrecisionEraser, applyStrokeEraser, type EraserOptions } from './eraser';

// Process every input segment but publish at most one preview per display frame.
// A completed drag has a single undo entry, even if the last preview hasn't run.
export function createEraserSweep(
  preview: (pageId: string, strokes: Stroke[]) => void,
  commit: (pageId: string, before: Stroke[], after: Stroke[]) => void,
  newId: () => string,
) {
  let sweep: {
    pageId: string;
    before: Stroke[];
    current: Stroke[];
    last: Point2D;
    options: EraserOptions;
    precision: boolean;
    published: boolean;
  } | null = null;
  let pending: number | null = null;

  function move(point: Point2D) {
    const s = sweep;
    if (!s) return;
    const from = s.last;
    s.last = point;
    const result = s.precision
      ? applyPrecisionEraser(s.current, from, point, s.options, newId)
      : applyStrokeEraser(s.current, from, point, s.options);
    if (!result.changed) return;
    s.current = 'remaining' in result ? result.remaining : result.nextStrokes;
    if (pending !== null) return;
    pending = requestAnimationFrame(() => {
      pending = null;
      if (sweep !== s) return;
      s.published = true;
      preview(s.pageId, s.current);
    });
  }

  function finish(cancel = false) {
    if (pending !== null) cancelAnimationFrame(pending);
    pending = null;
    const s = sweep;
    sweep = null;
    if (!s || s.before === s.current) return;
    if (cancel) {
      if (s.published) preview(s.pageId, s.before);
    } else commit(s.pageId, s.before, s.current);
  }

  return {
    begin(
      pageId: string,
      before: Stroke[],
      point: Point2D,
      options: EraserOptions,
      precision: boolean,
    ) {
      finish(true);
      sweep = {
        pageId,
        before,
        current: before,
        last: point,
        options,
        precision,
        published: false,
      };
      move(point);
    },
    move,
    finish,
  };
}
