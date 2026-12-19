/**
 * Freeform Lasso selection & transform geometry for "I Love Notes".
 * Supports ray-casting point-in-polygon selection, bounding box computation,
 * moving, scaling, recoloring, duplicating, and clipboard copy/paste across pages.
 */

import type { BoundingBox, CanvasObject, Stroke } from '../../data/models/types';
import { computeStrokeBBox, type Point2D } from './smoothing';

export interface LassoSelection {
  strokeIds: string[];
  objectIds: string[];
  bbox: BoundingBox | null;
}

/** Standard ray-casting point-in-polygon check */
export function isPointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.x;
    const yi = polygon[i]!.y;
    const xj = polygon[j]!.x;
    const yj = polygon[j]!.y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findLassoSelection(
  polygon: Point2D[],
  strokes: Stroke[],
  objects: CanvasObject[],
): LassoSelection {
  if (polygon.length < 3) {
    return { strokeIds: [], objectIds: [], bbox: null };
  }

  // Fast polygon bbox
  let pMinX = Infinity;
  let pMinY = Infinity;
  let pMaxX = -Infinity;
  let pMaxY = -Infinity;
  for (const p of polygon) {
    if (p.x < pMinX) pMinX = p.x;
    if (p.y < pMinY) pMinY = p.y;
    if (p.x > pMaxX) pMaxX = p.x;
    if (p.y > pMaxY) pMaxY = p.y;
  }

  const strokeIds: string[] = [];
  for (const stroke of strokes) {
    if (
      stroke.bbox.maxX < pMinX ||
      stroke.bbox.minX > pMaxX ||
      stroke.bbox.maxY < pMinY ||
      stroke.bbox.minY > pMaxY
    ) {
      continue;
    }

    let insideCount = 0;
    for (const pt of stroke.points) {
      if (isPointInPolygon(pt, polygon)) {
        insideCount += 1;
      }
    }
    const threshold = Math.max(1, Math.ceil(stroke.points.length * 0.35));
    if (insideCount >= threshold) {
      strokeIds.push(stroke.id);
    }
  }

  const objectIds: string[] = [];
  for (const obj of objects) {
    const t = obj.transform;
    const center = { x: t.x + t.width * 0.5, y: t.y + t.height * 0.5 };
    const corners: Point2D[] = [
      center,
      { x: t.x, y: t.y },
      { x: t.x + t.width, y: t.y },
      { x: t.x + t.width, y: t.y + t.height },
      { x: t.x, y: t.y + t.height },
    ];
    if (corners.some((c) => isPointInPolygon(c, polygon))) {
      objectIds.push(obj.id);
    }
  }

  const bbox = computeSelectionBBox(strokes, objects, strokeIds, objectIds);
  return { strokeIds, objectIds, bbox };
}

export function computeSelectionBBox(
  strokes: Stroke[],
  objects: CanvasObject[],
  strokeIds: string[],
  objectIds: string[],
): BoundingBox | null {
  if (strokeIds.length === 0 && objectIds.length === 0) return null;

  const sSet = new Set(strokeIds);
  const oSet = new Set(objectIds);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const st of strokes) {
    if (!sSet.has(st.id)) continue;
    if (st.bbox.minX < minX) minX = st.bbox.minX;
    if (st.bbox.minY < minY) minY = st.bbox.minY;
    if (st.bbox.maxX > maxX) maxX = st.bbox.maxX;
    if (st.bbox.maxY > maxY) maxY = st.bbox.maxY;
  }

  for (const obj of objects) {
    if (!oSet.has(obj.id)) continue;
    const t = obj.transform;
    if (t.x < minX) minX = t.x;
    if (t.y < minY) minY = t.y;
    if (t.x + t.width > maxX) maxX = t.x + t.width;
    if (t.y + t.height > maxY) maxY = t.y + t.height;
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX: minX - 6,
    minY: minY - 6,
    maxX: maxX + 6,
    maxY: maxY + 6,
  };
}

export function translateSelection(
  strokes: Stroke[],
  objects: CanvasObject[],
  strokeIds: string[],
  objectIds: string[],
  dx: number,
  dy: number,
): { strokes: Stroke[]; objects: CanvasObject[] } {
  const sSet = new Set(strokeIds);
  const oSet = new Set(objectIds);

  const nextStrokes = strokes.map((st) => {
    if (!sSet.has(st.id)) return st;
    const movedPoints = st.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
    return {
      ...st,
      points: movedPoints,
      bbox: computeStrokeBBox(movedPoints, st.width * 1.5),
    };
  });

  const nextObjects = objects.map((obj) => {
    if (!oSet.has(obj.id)) return obj;
    return {
      ...obj,
      transform: {
        ...obj.transform,
        x: obj.transform.x + dx,
        y: obj.transform.y + dy,
      },
    };
  });

  return { strokes: nextStrokes, objects: nextObjects };
}

export function scaleSelection(
  strokes: Stroke[],
  objects: CanvasObject[],
  strokeIds: string[],
  objectIds: string[],
  originX: number,
  originY: number,
  scaleFactor: number,
): { strokes: Stroke[]; objects: CanvasObject[] } {
  const safeScale = Math.max(0.25, Math.min(4.0, scaleFactor));
  const sSet = new Set(strokeIds);
  const oSet = new Set(objectIds);

  const nextStrokes = strokes.map((st) => {
    if (!sSet.has(st.id)) return st;
    const scaledPts = st.points.map((p) => ({
      ...p,
      x: originX + (p.x - originX) * safeScale,
      y: originY + (p.y - originY) * safeScale,
    }));
    const nextWidth = Math.max(0.8, st.width * safeScale);
    return {
      ...st,
      width: nextWidth,
      points: scaledPts,
      bbox: computeStrokeBBox(scaledPts, nextWidth * 1.5),
    };
  });

  const nextObjects = objects.map((obj) => {
    if (!oSet.has(obj.id)) return obj;
    const t = obj.transform;
    return {
      ...obj,
      transform: {
        ...t,
        x: originX + (t.x - originX) * safeScale,
        y: originY + (t.y - originY) * safeScale,
        width: Math.max(36, t.width * safeScale),
        height: Math.max(36, t.height * safeScale),
      },
    };
  });

  return { strokes: nextStrokes, objects: nextObjects };
}

export function recolorSelectedStrokes(
  strokes: Stroke[],
  strokeIds: string[],
  color: string,
): Stroke[] {
  const sSet = new Set(strokeIds);
  return strokes.map((st) => (sSet.has(st.id) ? { ...st, color } : st));
}

export function cloneSelectionWithOffset(
  strokes: Stroke[],
  objects: CanvasObject[],
  strokeIds: string[],
  objectIds: string[],
  offsetX: number,
  offsetY: number,
  idGen: (prefix: string) => string,
): { clonedStrokes: Stroke[]; clonedObjects: CanvasObject[] } {
  const sSet = new Set(strokeIds);
  const oSet = new Set(objectIds);

  const clonedStrokes: Stroke[] = strokes
    .filter((s) => sSet.has(s.id))
    .map((st) => {
      const pts = st.points.map((p) => ({ ...p, x: p.x + offsetX, y: p.y + offsetY }));
      return {
        ...st,
        id: idGen('stk'),
        points: pts,
        bbox: computeStrokeBBox(pts, st.width * 1.5),
        createdAt: Date.now(),
      };
    });

  const clonedObjects: CanvasObject[] = objects
    .filter((o) => oSet.has(o.id))
    .map((obj) => ({
      ...obj,
      id: idGen('obj'),
      transform: {
        ...obj.transform,
        x: obj.transform.x + offsetX,
        y: obj.transform.y + offsetY,
      },
      payload: JSON.parse(JSON.stringify(obj.payload)) as Record<string, unknown>,
    }));

  return { clonedStrokes, clonedObjects };
}
