import {
  bufferedPages, pageEnds, prefetchOrder, visiblePageRange,
} from '../engine/gestures/pageWindow';
import { createPagePrefetcher } from '../features/editor/pagePrefetch';

const pages = Array.from({ length: 100 }, (_, i) => i);
const ends = pages.map(i => 1000 * (i + 1));

test('a fling moves the mounted window before the scroll settles', () => {
  for (const i of [0, 1, 4, 18, 79, 97, 99, 21, 0]) {
    const { first, last } = visiblePageRange(ends, -i * 1000 - 50, 800, 1);
    expect([first, last]).toEqual([i, i]);
    const mounted = bufferedPages(pages, first, last);
    expect(mounted).toEqual(pages.slice(Math.max(0, i - 2), i + 4));
    expect(mounted.length).toBeLessThanOrEqual(6);
    expect(prefetchOrder(first, last, pages.length).sort((a, b) => a - b)).toEqual(mounted);
  }
});

test('zoomed out view loads every visible sheet first, then neighbors', () => {
  const { first, last } = visiblePageRange(ends, -2100, 1250, 0.5);
  expect(prefetchOrder(first, last, 100)).toEqual([4, 5, 6, 7, 3, 8, 2, 9]);
  expect(visiblePageRange(ends, -101000, 800, 1)).toEqual({ first: 99, last: 99 });
  expect(prefetchOrder(0, 0, 0)).toEqual([]);
});

test('uses actual trailing edges for horizontal and vertical mixed-size PDFs', () => {
  const rects = [
    { pageId: 'a', pageIndex: 0, x: 0, y: 0, width: 400, height: 720 },
    { pageId: 'b', pageIndex: 1, x: 428, y: 748, width: 820, height: 310 },
  ];
  expect(visiblePageRange(pageEnds(rects, 'horizontal'), -450, 150, 1).first).toBe(1);
  expect(visiblePageRange(pageEnds(rects, 'vertical'), -450, 150, 1).first).toBe(0);
});

test('only two background jobs run and a fling replaces stale work', async () => {
  const started: string[] = [];
  const jobs = new Map<string, () => void>();
  const prefetch = createPagePrefetcher(id => {
    started.push(id);
    return new Promise<void>(resolve => jobs.set(id, resolve));
  });
  prefetch(['a', 'b', 'c', 'd']);
  prefetch(['b', 'x', 'y', 'z']);
  expect(started).toEqual(['a', 'b']);
  jobs.get('b')!();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(started).toEqual(['a', 'b', 'x']);
  prefetch([]);
  jobs.get('a')!();
  jobs.get('x')!();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(started).toEqual(['a', 'b', 'x']);
});
