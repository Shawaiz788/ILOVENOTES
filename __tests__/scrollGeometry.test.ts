import { webBounds, scrollThumb, panFromThumb } from '../engine/gestures/scrollGeometry';
import {
  clampPanToBounds,
  computeMultiPageLayout,
  computePinchCameraUpdate,
  pageFitScale,
} from '../engine/gestures/cameraMath';
import type { PageMetadata } from '../data/models/types';
const pages = [0, 1, 2].map(
  (i) => ({ width: 550, height: 800, id: String(i), pageIndex: i }) as PageMetadata,
);

test('vertical navigation keeps the first and last sheet on screen even after extreme wheel travel', () => {
  const layout = computeMultiPageLayout(pages, 'vertical', 0);
  const b = webBounds(layout, 'vertical', 800, 640, 1, 64);
  expect(clampPanToBounds(10000, 10000, b)).toMatchObject({ panX: 125, panY: 16 });
  expect(clampPanToBounds(-10000, -10000, b).panY + layout.totalHeight).toBe(572);
});
test('horizontal navigation centers the end pages and never pans out of the strip', () => {
  const layout = computeMultiPageLayout(pages, 'horizontal', 0);
  const b = webBounds(layout, 'horizontal', 900, 700, 0.6, 0);
  expect(b.maxPanX).toBe(285);
  expect(b.minPanX + layout.totalWidth * 0.6).toBeCloseTo(615);
  expect(b.maxPanY).toBe(b.minPanY);
});
test('scroll thumb shows the visible fraction, clamps overshoot and hides for short pages', () => {
  expect(scrollThumb(400, 500, 2000, -750, 0, -1500)).toEqual({ height: 100, offset: 150 });
  expect(scrollThumb(400, 500, 2000, -2000, 0, -1500).offset).toBe(300);
  expect(scrollThumb(400, 500, 400, 0, 0, 0).height).toBe(0);
});
test('zoom keeps the cursor over the same ink point', () => {
  const result = computePinchCameraUpdate({
    startZoom: 1,
    startPanX: 40,
    startPanY: -800,
    startFocalX: 245,
    startFocalY: 300,
    currFocalX: 245,
    currFocalY: 300,
    pinchScale: 2,
    fitScale: 0.5,
  });
  expect((300 - result.panY) / (result.zoom * 0.5)).toBe(2200);
  expect((245 - result.panX) / (result.zoom * 0.5)).toBe(410);
});

test.each([2000, 200000])('thumb drags invert the camera bounds for extent %i', (extent) => {
  const start = 160,
    end = 500 - extent - 180;
  const mid = (start + end) / 2;
  const { offset, height } = scrollThumb(400, 500, extent, mid, start, end);
  expect(height).toBeGreaterThanOrEqual(44);
  expect(panFromThumb(offset, 400, height, start, end)).toBeCloseTo(mid);
  expect(panFromThumb(-200, 400, height, start, end)).toBe(start);
  expect(panFromThumb(500, 400, height, start, end)).toBe(end);
  expect(panFromThumb(offset + 1, 400, height, start, end)).toBeLessThan(mid);
});
test('mixed-size sheets preserve scroll scale while single-page mode fits each sheet', () => {
  const mixed = [pages[0]!, { ...pages[1]!, height: 1600 }];
  const viewport = { width: 960, height: 750 };
  expect(pageFitScale(mixed, 1, 'vertical', viewport)).toBe(
    pageFitScale(mixed, 0, 'vertical', viewport),
  );
  expect(pageFitScale(mixed, 1, 'single', viewport)).toBeLessThan(
    pageFitScale(mixed, 0, 'single', viewport),
  );
});
