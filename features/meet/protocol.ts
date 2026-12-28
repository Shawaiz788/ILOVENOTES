import type { Stroke, PageMetadata, CanvasObject } from '../../data/models/types';
import { computeStrokeBBox } from '../../engine/ink/smoothing';
import { createId } from '../../data/models/id';

export interface Board {
  page: PageMetadata;
  number: number;
  strokes: Stroke[];
  objects: CanvasObject[];
  missing: boolean;
}
export type Update =
  | { type: 'page'; board: Board | null }
  | { type: 'ink'; page: string; add: Stroke[]; remove: string[]; order?: string[] };

export function update(before: Board | null, after: Board | null): Update | null {
  if (
    !before ||
    !after ||
    before.page !== after.page ||
    before.objects !== after.objects ||
    before.number !== after.number
  )
    return { type: 'page', board: after };
  if (before.strokes === after.strokes) return null;
  const known = new Map(before.strokes.map((s) => [s.id, s]));
  const ids = new Set(after.strokes.map((s) => s.id));
  const remove = before.strokes.filter((s) => !ids.has(s.id)).map((s) => s.id);
  const add = after.strokes.filter((s) => known.get(s.id) !== s);
  const natural = before.strokes
    .filter((s) => ids.has(s.id))
    .concat(add.filter((s) => !known.has(s.id)));
  const order = natural.some((s, i) => s.id !== after.strokes[i]?.id)
    ? after.strokes.map((s) => s.id)
    : undefined;
  return { type: 'ink', page: after.page.id, add, remove, order };
}

export function applyUpdate(board: Board | null, change: Update): Board | null {
  if (change.type === 'page') {
    const next = change.board;
    if (!next) return null;
    const p = next.page;
    if (typeof p.id !== 'string' || !p.id || p.id.length > 150) throw Error('Invalid page ID');
    if (
      !Number.isFinite(p.width) ||
      !Number.isFinite(p.height) ||
      p.width < 1 ||
      p.height < 1 ||
      p.width > 12000 ||
      p.height > 12000 ||
      !(p.lineSpacing >= 1) ||
      !Array.isArray(next.objects) ||
      !Array.isArray(next.strokes)
    )
      throw Error('Invalid page');
    const safe = (uri: unknown) =>
      typeof uri === 'string' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(uri);
    if (p.pdfImagePath && !safe(p.pdfImagePath)) throw Error('Invalid backdrop');
    for (const object of next.objects) {
      if (object.type === 'image' && !safe(object.payload.uri)) throw Error('Invalid image');
      if (
        object.type === 'table' &&
        !(Number(object.payload.rows) <= 100 && Number(object.payload.cols) <= 100)
      )
        throw Error('Invalid table');
    }
    return next;
  }
  if (!board || board.page.id !== change.page || change.type !== 'ink') return board;
  const items = new Map(board.strokes.map((s) => [s.id, s]));
  for (const id of change.remove) items.delete(id);
  for (const s of change.add) items.set(s.id, s);
  return {
    ...board,
    strokes: change.order
      ? change.order.map((id) => items.get(id)!).filter(Boolean)
      : [...items.values()],
  };
}

// Guests may append pen strokes to a published page only. Never accept
// a guest's history state, filesystem paths, IDs or cached bounds.
export function guestStroke(value: unknown, page: PageMetadata, mode: string): Stroke | null {
  if (mode !== 'notes' || !value || typeof value !== 'object') return null;
  const msg = value as { type: string; page: string; stroke?: Stroke };
  const s = msg.stroke;
  if (
    msg.type !== 'draw' ||
    msg.page !== page.id ||
    !s ||
    !Array.isArray(s.points) ||
    !s.points.length ||
    s.points.length > 10000 ||
    !['ballpoint', 'highlighter'].includes(s.tool) ||
    typeof s.color !== 'string' ||
    !/^#[\da-f]{6}$/i.test(s.color) ||
    !Number.isFinite(s.width) ||
    s.width < 0.25 ||
    s.width > 30
  )
    return null;
  const points = [];
  for (const p of s.points) {
    if (
      !p ||
      ![p.x, p.y, p.t, p.pressure, p.tilt].every(Number.isFinite) ||
      p.x < -100 ||
      p.y < -100 ||
      p.x > page.width + 100 ||
      p.y > page.height + 100
    )
      return null;
    points.push({
      x: p.x,
      y: p.y,
      t: p.t,
      pressure: Math.max(0, Math.min(1, p.pressure)),
      tilt: p.tilt,
    });
  }
  const highlight = s.tool === 'highlighter';
  return {
    id: createId('stk'),
    createdAt: Date.now(),
    points,
    color: s.color,
    tool: s.tool,
    width: s.width,
    opacity: highlight ? 0.35 : 1,
    blendMode: highlight ? 'multiply' : 'srcOver',
    bbox: computeStrokeBBox(points, s.width),
    nibVersion: 2,
  };
}
