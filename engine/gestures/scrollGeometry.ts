import type { MultiPageWorldLayout } from './cameraMath';
import type { ViewMode } from '../../data/models/types';

export function webBounds(
  layout: MultiPageWorldLayout,
  mode: ViewMode,
  width: number,
  height: number,
  scale: number,
  footer: number,
) {
  const first = layout.rects[0],
    last = layout.rects[layout.rects.length - 1];
  const w = layout.totalWidth * scale,
    h = layout.totalHeight * scale;
  const center = (width - w) / 2;
  const strip = mode === 'horizontal' && layout.rects.length > 1;
  // Center the first and last sheets of a horizontal strip when they fit.
  const maxPanX = strip
    ? Math.max(12, (width - first!.width * scale) / 2)
    : w <= width
      ? center
      : 12;
  const minPanX = strip
    ? width - w - Math.max(12, (width - last!.width * scale) / 2)
    : w <= width
      ? center
      : width - w - 12;
  const top =
    mode === 'vertical'
      ? Math.min(32, Math.max(0, (height - h) / 2))
      : Math.max(0, (height - h) / 2);
  const maxPanY = h <= height ? top : 16;
  const tail = Math.max(16, Math.min(footer + 4, height * 0.35));
  const minPanY = Math.min(maxPanY, height - h - tail);
  return { maxPanX, minPanX, maxPanY, minPanY };
}

// Track position uses the actual camera limits, including any space for the
// add-page action. No indicator is needed when the whole document fits.
export function scrollThumb(
  track: number,
  viewport: number,
  extent: number,
  pan: number,
  start: number,
  end: number,
) {
  'worklet';
  const travel = start - end;
  if (track <= 44 || viewport <= 0 || extent <= viewport || travel <= 0)
    return { height: 0, offset: 0 };
  const height = Math.min(track - 1, Math.max(44, (track * viewport) / extent));
  const progress = Math.max(0, Math.min(1, (start - pan) / travel));
  return { height, offset: (track - height) * progress };
}

// The finger can grab anywhere along the thumb. Anchor to its initial offset
// so the first movement never jumps the document to the finger's center.
export function panFromThumb(
  offset: number,
  track: number,
  height: number,
  start: number,
  end: number,
) {
  'worklet';
  if (track <= height || height <= 0) return start;
  const fraction = Math.max(0, Math.min(1, offset / (track - height)));
  return start + (end - start) * fraction;
}
