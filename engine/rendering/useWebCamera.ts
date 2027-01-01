import {
  useRef,
  useMemo,
  useLayoutEffect,
  useState,
  useCallback,
  useEffect,
  useImperativeHandle,
  type ForwardedRef,
} from 'react';
import {
  clampPanToBounds,
  computePinchCameraUpdate,
  type MultiPageWorldLayout,
  type CameraTransformResult,
} from '../gestures/cameraMath';
import { webBounds, scrollThumb, panFromThumb } from '../gestures/scrollGeometry';
import { pageEnds, visiblePageRange } from '../gestures/pageWindow';
import type { SkiaPageCanvasHandle, SkiaPageCanvasProps } from './SkiaPageCanvas';

type Point = { x: number; y: number };
export function useWebCamera(
  ref: ForwardedRef<SkiaPageCanvasHandle>,
  props: SkiaPageCanvasProps,
  layout: MultiPageWorldLayout,
  viewport: { width: number; height: number },
  footer: number,
) {
  const { width, height } = viewport;
  const {
    viewMode: mode,
    currentPageIndex: index,
    onZoomChange,
    onCameraChange,
    onActivePageChange,
  } = props;
  const ends = useMemo(() => pageEnds(layout.rects, mode), [layout, mode]);
  const horizontal = mode === 'horizontal';
  const surface = useRef<HTMLDivElement>(null);
  // Keep a common scale when the viewport crosses between different PDF sizes.
  const first = layout.rects[0];
  const baseScale =
    first && width && height
      ? Math.min(Math.max(width - 48, 120) / first.width, Math.max(height - 80, 120) / first.height)
      : 1;
  const [camera, setCamera] = useState({ zoom: 1, panX: 0, panY: 0 });
  const current = useRef(camera);
  const { zoom, panX: originX, panY: originY } = camera;
  const scale = baseScale * zoom;
  const bounds = webBounds(layout, mode, width, height, scale, footer);
  const momentum = useRef<number | null>(null);
  const stopMomentum = useCallback(() => {
    if (momentum.current !== null) cancelAnimationFrame(momentum.current);
    momentum.current = null;
  }, []);
  useEffect(() => stopMomentum, [stopMomentum]);
  const activeIndex = useRef(index);
  useLayoutEffect(() => {
    activeIndex.current = index;
  }, [index]);
  const apply = useCallback(
    (next: CameraTransformResult, follow = true) => {
      const limits = webBounds(layout, mode, width, height, baseScale * next.zoom, footer);
      const { panX, panY } = clampPanToBounds(next.panX, next.panY, limits);
      const result = { panX, panY, zoom: next.zoom };
      const old = current.current;
      if (old.panX === panX && old.panY === panY && old.zoom === result.zoom) return;
      current.current = result;
      setCamera(result);
      if (follow && layout.rects.length > 1) {
        const center = horizontal ? width / 2 - panX : height / 2 - panY;
        const nextIndex = visiblePageRange(ends, -center, 0, baseScale * next.zoom).first;
        if (nextIndex !== activeIndex.current) {
          activeIndex.current = nextIndex;
          onActivePageChange(nextIndex);
        }
      }
    },
    [baseScale, layout, mode, width, height, footer, horizontal, ends, onActivePageChange],
  );
  const velocity = useRef({ x: 0, y: 0, time: 0 });
  function beginScroll(time: number) {
    stopMomentum();
    velocity.current = { x: 0, y: 0, time };
  }
  function sampleScroll(previous: CameraTransformResult, time: number) {
    const c = current.current,
      v = velocity.current;
    const dt = time - v.time;
    if (dt <= 0) return;
    const blend = Math.min(1, dt / 32);
    velocity.current = {
      x: v.x * (1 - blend) + ((c.panX - previous.panX) / dt) * blend,
      y: v.y * (1 - blend) + ((c.panY - previous.panY) / dt) * blend,
      time,
    };
  }
  function coast(time: number) {
    let { x, y } = velocity.current;
    if (time - velocity.current.time > 80 || Math.hypot(x, y) < 0.12) return;
    stopMomentum();
    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(64, Math.max(0, now - last));
      last = now;
      const decay = Math.exp(-dt / 320);
      const c = current.current;
      const step = 320 * (1 - decay);
      apply({ zoom: c.zoom, panX: c.panX + x * step, panY: c.panY + y * step });
      x *= decay;
      y *= decay;
      momentum.current =
        (dt === 0 || current.current !== c) && Math.hypot(x, y) > 0.02
          ? requestAnimationFrame(frame)
          : null;
    }
    momentum.current = requestAnimationFrame(frame);
  }
  const go = useCallback(
    (i: number, z = 1) => {
      stopMomentum();
      const page = layout.rects.find((r) => r.pageIndex === i) ?? layout.rects[0];
      if (!page) return;
      const s = z * baseScale;
      apply(
        {
          zoom: z,
          panX: width / 2 - (page.x + page.width / 2) * s,
          panY:
            (mode === 'vertical'
              ? Math.min(32, Math.max(0, (height - page.height * s) / 2))
              : (height - page.height * s) / 2) -
            page.y * s,
        },
        false,
      );
    },
    [layout, baseScale, width, height, mode, apply, stopMomentum],
  );
  const sequence = useMemo(() => layout.rects.map((p) => p.pageId).join('|'), [layout]);
  const previous = useRef('');
  useLayoutEffect(() => {
    if (!width || !height || !sequence) return;
    const key = [width, height, mode, sequence].join(':');
    if (previous.current !== key) {
      previous.current = key;
      go(index, current.current.zoom);
    } else apply(current.current, false);
  }, [width, height, mode, sequence, index, go, apply]);
  useEffect(() => {
    onZoomChange?.(Math.round(zoom * 100));
  }, [zoom, onZoomChange]);
  // Only the direct object overlay needs live coordinates. Keep the editor
  // toolbar and dialogs out of the render loop during ordinary scrolling.
  const overlayCamera = props.selectedObject ? camera : null;
  useLayoutEffect(() => {
    if (width && height) {
      onCameraChange?.(
        { ...(overlayCamera ?? current.current), fitScale: baseScale },
        layout,
        viewport,
      );
    }
  }, [overlayCamera, layout, baseScale, viewport, width, height, onCameraChange]);
  const pinch = useCallback(
    (start: CameraTransformResult, from: Point, to: Point, factor: number) => {
      stopMomentum();
      apply(
        computePinchCameraUpdate({
          startZoom: start.zoom,
          startPanX: start.panX,
          startPanY: start.panY,
          startFocalX: from.x,
          startFocalY: from.y,
          currFocalX: to.x,
          currFocalY: to.y,
          pinchScale: factor,
          fitScale: baseScale,
        }),
      );
    },
    [apply, baseScale, stopMomentum],
  );
  const zoomBy = useCallback(
    (factor: number, at = { x: width / 2, y: height / 2 }) =>
      pinch(current.current, at, at, factor),
    [width, height, pinch],
  );
  useImperativeHandle(
    ref,
    () => ({
      zoomBy,
      setZoom: (z) => zoomBy(z / current.current.zoom),
      resetZoom: () => go(index),
      scrollToPage: (i) => go(i),
    }),
    [zoomBy, index, go],
  );
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      stopMomentum();
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? height : 1;
      const dy = event.deltaY * unit,
        dx = event.deltaX * unit;
      if (event.ctrlKey || event.metaKey) {
        const box = node!.getBoundingClientRect();
        zoomBy(Math.exp(-dy * 0.006), { x: event.clientX - box.left, y: event.clientY - box.top });
        return;
      }
      const c = current.current;
      const across =
        event.shiftKey || (horizontal && !dx && layout.totalHeight * baseScale * c.zoom <= height);
      // Preserve fine trackpad motion and give large wheel ticks more travel.
      const gain = event.deltaMode === 0 && Math.max(Math.abs(dx), Math.abs(dy)) >= 80 ? 1.5 : 1;
      apply({
        zoom: c.zoom,
        panX: c.panX - (across ? dx || dy : dx) * gain,
        panY: c.panY - (across ? 0 : dy) * gain,
      });
    }
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [height, horizontal, layout, baseScale, apply, zoomBy, stopMomentum]);
  const track = Math.max(0, height - (props.controlsBottom ?? 12) - 74);
  const start = horizontal ? bounds.maxPanX : bounds.maxPanY;
  const end = horizontal ? bounds.minPanX : bounds.minPanY;
  const thumb = scrollThumb(
    track,
    horizontal ? width : height,
    horizontal ? width + bounds.maxPanX - bounds.minPanX : layout.totalHeight * scale,
    horizontal ? originX : originY,
    start,
    end,
  );
  function moveThumb(offset: number) {
    stopMomentum();
    const pan = panFromThumb(offset, track, thumb.height, start, end);
    apply({ ...current.current, [horizontal ? 'panX' : 'panY']: pan });
  }
  return {
    surface,
    current,
    apply,
    pinch,
    thumb,
    moveThumb,
    beginScroll,
    sampleScroll,
    coast,
    baseScale,
    zoom,
    originX,
    originY,
  };
}
