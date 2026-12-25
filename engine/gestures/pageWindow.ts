import type { ViewMode } from '../../data/models/types';
import type { PageWorldRect } from './cameraMath';

export const PAGES_AHEAD = 3;
export const PAGES_BEHIND = 2;

export function pageEnds(rects: PageWorldRect[], mode: ViewMode): number[] {
  return rects.map(r => mode === 'horizontal' ? r.x + r.width : r.y + r.height);
}

// Pages can have different sizes. Search the ordered trailing edges in world
// coordinates instead of assuming a fixed height or scanning every page per frame.
function pageAt(ends: number[], position: number): number {
  'worklet';
  let lo = 0;
  let hi = ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ends[mid]! < position) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function visiblePageRange(ends: number[], pan: number, span: number, scale: number) {
  'worklet';
  const size = Math.max(0.001, scale);
  return {
    first: pageAt(ends, -pan / size),
    last: pageAt(ends, (span - pan) / size),
  };
}

export function bufferedPages<T>(pages: T[], first: number, last: number): T[] {
  return pages.slice(Math.max(0, first - PAGES_BEHIND), last + PAGES_AHEAD + 1);
}

export function prefetchOrder(first: number, last: number, count: number): number[] {
  const indices: number[] = [];
  for (let i = first; i <= last && i < count; i++) indices.push(i);
  for (let d = 1; d <= Math.max(PAGES_AHEAD, PAGES_BEHIND); d++) {
    if (d <= PAGES_AHEAD && last + d < count) indices.push(last + d);
    if (d <= PAGES_BEHIND && first - d >= 0) indices.push(first - d);
  }
  return indices;
}
