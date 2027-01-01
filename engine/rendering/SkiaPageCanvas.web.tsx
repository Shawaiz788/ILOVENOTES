/**
 * Web preview fallback multi-page canvas matching SkiaPageCanvasProps 1:1.
 * Native iOS and Android builds always use `SkiaPageCanvas.tsx` (GPU Skia).
 */

import { createPreviewFrame } from '../ink/previewFrame';
import { useWebCamera } from './useWebCamera';
import { WebPaper } from './WebPaper';
import { pageHintInset, pageHintLayout, pageHintOffset } from '../../ui/responsive/pageHint';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddPageFooter } from '../../ui/components/AddPageFooter';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Image as SvgImage, Line, Path, Rect } from 'react-native-svg';
import { bufferedPages, pageEnds, visiblePageRange } from '../gestures/pageWindow';
import { createId } from '../../data/models/id';
import type {
  ImageObjectPayload,
  PaperBackgroundId,
  Stroke,
  ShapeObjectPayload,
  StickerObjectPayload,
  StrokePoint,
  TableObjectPayload,
} from '../../data/models/types';
import { getStickerById } from '../ink/stickers';
import { StickerSvg } from '../../ui/components/StickerSvg';
import { buildShapeSvgPath } from '../ink/shapes';
import {
  computeMultiPageLayout,
  type CameraTransformResult,
  shouldTriggerPullAddPage,
  findPageAtWorldPoint,
  type PageWorldRect,
} from '../gestures/cameraMath';
import { objectAtPoint } from '../gestures/objectTap';
import { decidePointerAction, isPenTool, type PointerKind } from '../gestures/palmRejection';
import { createEraserSweep } from '../ink/eraserSweep';
import { computeSelectionBBox, findLassoSelection, scaleSelection, translateSelection } from '../ink/lasso';
import { lassoTransform, type LassoDrag } from '../gestures/lassoDrag';
import { useLaserTrails } from './useLaserTrails';
import { boxLasso, resizeHeldShape, type HeldShape } from '../ink/toolOptions';
import { detectScribbleToErase } from '../ink/scribbleDetector';
import {
  buildCenterlineSvgPath,
  buildVariableWidthOutline,
  usesPenOutline,
  computeStrokeBBox,
  outlineToSvgPath,
  simulatePressureFromVelocity,
  appendInkPoint,
  smoothOrSnapHeldStroke,
  snapToStraightLine,
  TOOL_DEFAULTS,
  type Point2D,
} from '../ink/smoothing';
import type { SkiaPageCanvasHandle, SkiaPageCanvasProps } from './SkiaPageCanvas';
import { adaptStrokeColorForSmartDark, getEffectivePaperPalette } from './smartDarkMode';

import { dashIntervals, RAINBOW_SPECTRUM_HEX, gradientEndpoints } from '../ink/inkStyles';

// The same SVG geometry and paint are used on both sides of pointer-up.
const WebInk = React.memo(function WebInk({ ink, color }: { ink: Stroke; color: string }) {
  const id = React.useId();
  const { points, tool, width, raw, opacity, inkEffect } = ink;
  const dashed = inkEffect === 'dotted' || inkEffect === 'dashed';
  const outline = !dashed && usesPenOutline(ink);
  const d = outline
    ? outlineToSvgPath(buildVariableWidthOutline(points, width, tool, raw, ink.nibVersion === 2), !raw)
    : buildCenterlineSvgPath(points, raw);
  const gradient = inkEffect === 'rainbow'
    ? gradientEndpoints(ink.bbox, true)
    : null;
  const paint = gradient ? 'url(#' + id + ')' : color;
  return (
    <>
      {gradient && (
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse"
            x1={gradient.start.x} y1={gradient.start.y} x2={gradient.end.x} y2={gradient.end.y}>
            {RAINBOW_SPECTRUM_HEX.map((value, i) => (
              <stop key={value} offset={i / (RAINBOW_SPECTRUM_HEX.length - 1)} stopColor={value} />
            ))}
          </linearGradient>
        </defs>
      )}
      <path
        data-ink={inkEffect ?? 'solid'}
        d={d}
        opacity={opacity}
        fill={outline ? paint : 'none'}
        stroke={outline ? 'none' : paint}
        strokeWidth={width}
        strokeDasharray={dashed ? dashIntervals(inkEffect, width).join(' ') : undefined}
        strokeLinecap={tool === 'highlighter' ? 'square' : 'round'}
        strokeLinejoin="round"
      />
    </>
  );
});

// A camera move only changes the parent SVG transform. Reuse the saved
// elements while drawing, and keep the live key in the same list on pen-up.
const WebInkLayer = React.memo(function WebInkLayer({
  saved, live, background, dark,
}: {
  saved: Stroke[];
  live: Stroke | null;
  background: PaperBackgroundId;
  dark: boolean;
}) {
  const render = useCallback((ink: Stroke) => (
    <WebInk key={ink.id} ink={ink} color={adaptStrokeColorForSmartDark(ink.color, background, dark)} />
  ), [background, dark]);
  const elements = useMemo(() => saved.map(render), [saved, render]);
  return live && saved[saved.length - 1] !== live ? [...elements, render(live)] : elements;
});

export const SkiaPageCanvas = React.forwardRef<SkiaPageCanvasHandle, SkiaPageCanvasProps>(
  function SkiaPageCanvasWeb(props, ref) {
    const {
      pages,
      currentPageIndex,
      viewMode,
      strokesByPageId,
      objectsByPageId,
      tool,
      color,
      strokeWidth,
      inkEffect,
      eraserRadius,
      eraserHighlighterOnly,
      strokeSmoothingEnabled,
      stabilizerLevel,
      scribbleMode,
      scribbleRadius,
      lassoMode,
      laserColor,
      laserDurationMs,
      holdToSmoothEnabled,
      holdToSnapDelayMs,
      onHoldSnapFeedback,
      laserWidth,
      laserFadeAfterLift,
      scribbleToEraseEnabled,
      highlighterStraightAssist,
      stylusOnlyMode,
      autoDetectStylus,
      lassoSelection,
      onSelectLasso,
      onCommitPageState,
      onSelectObject,
      onPrefetchPages,
      onPullAddPage,
      onCommitStroke,
      onLiveErasePreview,
      onCommitEraseBatch,
      onScribbleErase,
      onCanvasTapOutside,
      onStylusDetected,

      canvasBgColor,
      controlsBottom = 12,
      hintColor = '#ff8098',
      hintBackground = '#3b222a',
      smartDarkMode = false,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const level = strokeSmoothingEnabled ? stabilizerLevel : 0;
    const {
      controls: laser,
      trails: laserTrails,
      now: laserFrameNow,
    } = useLaserTrails(laserDurationMs);
    const [liveStroke, setLiveStroke] = useState<Stroke | null>(null);
    const [liveLasso, setLiveLasso] = useState<Point2D[]>([]);
    const [eraserPos, setEraserPos] = useState<Point2D | null>(null);
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);

    const layoutIndex = viewMode === 'single' ? currentPageIndex : 0;
    const worldLayout = useMemo(
      () => computeMultiPageLayout(pages, viewMode, layoutIndex),
      [pages, viewMode, layoutIndex],
    );

    const selectedLayer = useRef<SVGGElement>(null);
    const drag = useRef<(LassoDrag & { selection: NonNullable<typeof lassoSelection> }) | null>(null);
    const activeRectRef = useRef<PageWorldRect | null>(null);
    const activeModeRef = useRef<'draw' | 'laser' | 'erase' | 'lasso' | 'transform' | 'pan' | 'ignore'>('ignore');
    const panOriginRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
    const held = useRef<HeldShape | null>(null);
    const rawRef = useRef<StrokePoint[]>([]);
    const [inkFrame] = useState(createPreviewFrame);
    useEffect(() => inkFrame.cancel, [inkFrame]);
    const inkRef = useRef<Stroke | null>(null);
    function displayPoints(points: StrokePoint[]) {
      if (!points.length || !isPenTool(tool)) {
        inkFrame.cancel();
        inkRef.current = null;
        setLiveStroke(null);
        return;
      }
      const profile = TOOL_DEFAULTS[tool];
      const isStraight = held.current?.kind === 'line' ||
        (tool === 'highlighter' && highlighterStraightAssist && points.length >= 2);
      const ink: Stroke = {
        id: inkRef.current?.id ?? createId('stk'),
        createdAt: inkRef.current?.createdAt ?? Date.now(),
        tool,
        color,
        width: strokeWidth,
        opacity: profile.opacity,
        blendMode: profile.blendMode,
        points,
        bbox: computeStrokeBBox(points, strokeWidth * 1.5),
        isStraight,
        nibVersion: tool === 'highlighter' ? undefined : 2,
        raw: !held.current && !isStraight && level <= 0 ? true : undefined,
        inkEffect: tool === 'highlighter' ? 'solid' : inkEffect,
      };
      inkRef.current = ink;
      inkFrame.draw(() => setLiveStroke(ink));
    }
    const { onInkPreview } = props;
    useEffect(() => {
      if (!onInkPreview) return;
      if (liveStroke && activeRectRef.current)
        onInkPreview(activeRectRef.current.pageId, liveStroke.points, liveStroke.tool, liveStroke.color, liveStroke.width);
      else onInkPreview();
    }, [liveStroke, onInkPreview]);
    const holdAnchor = useRef<Point2D | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearTimer = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
    useEffect(() => clearTimer, []);
    const firstSampleTime = useRef(0);
    const eraser = useMemo(
      () => createEraserSweep(onLiveErasePreview, onCommitEraseBatch, () => createId('stk')),
      [onLiveErasePreview, onCommitEraseBatch],
    );
    useEffect(() => () => eraser.finish(true), [eraser]);

    const insets = useSafeAreaInsets();
    const required = pageHintLayout(
      viewport.width - insets.left - insets.right,
      controlsBottom,
    ).height;
    const thumbDrag = useRef<{ id: number; y: number; offset: number } | null>(null);
    const { surface, current, apply, pinch, thumb, moveThumb, beginScroll, sampleScroll,
      coast, baseScale, zoom, originX, originY } =
      useWebCamera(ref, props, worldLayout, viewport, props.hideAddPage ? 0 : required);
    const contacts = useRef(new Map<number, Point2D>());
    const gesture = useRef<{
      start: CameraTransformResult;
      center: Point2D;
      distance: number;
      zoomed: boolean;
    } | null>(null);
    const tap = useRef<{
      x: number; y: number; time: number; pageId: string; objectId?: string;
    } | null>(null);
    const primary = useRef<number | null>(null);
    function fingers() {
      const [a, b] = Array.from(contacts.current.values());
      if (!a || !b) return null;
      return {
        center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      };
    }
    function resetDrag() {
      drag.current = null;
      selectedLayer.current?.removeAttribute('transform');
      if (surface.current) surface.current.style.cursor = '';
    }
    function cancelTool() {
      resetDrag();
      tap.current = null;
      clearTimer();
      if (activeModeRef.current === 'erase') eraser.finish(true);
      if (activeModeRef.current === 'laser') laser.end(true);
      displayPoints([]);
      setLiveLasso([]);
      setEraserPos(null);
      activeModeRef.current = 'ignore';
      rawRef.current = [];
      panOriginRef.current = null;
      activeRectRef.current = null;
      held.current = null;
      primary.current = null;
    }
    const screenToWorld = useCallback(
      (sx: number, sy: number): Point2D => {
        const s = baseScale * zoom;
        return { x: (sx - originX) / (s || 1), y: (sy - originY) / (s || 1) };
      },
      [baseScale, zoom, originX, originY],
    );

    const onLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setViewport({ width, height });

    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      beginScroll(e.timeStamp);
      onCanvasTapOutside?.();
      const rectEl = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rectEl.left;
      const sy = e.clientY - rectEl.top;
      const kind: PointerKind =
        e.pointerType === 'pen' ? 'stylus' : e.pointerType === 'mouse' ? 'mouse' : 'touch';

      if (kind === 'touch') {
        if (primary.current !== null && !contacts.current.has(primary.current)) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        contacts.current.set(e.pointerId, { x: sx, y: sy });
        const pair = fingers();
        if (pair) {
          cancelTool();
          gesture.current = { ...pair, start: current.current, zoomed: false };
          return;
        }
      }
      if (primary.current !== null) return;
      primary.current = e.pointerId;
      if (kind === 'stylus' && !hasDetectedStylus) {
        setHasDetectedStylus(true);
        onStylusDetected?.();
      }
      const action = decidePointerAction({
        pointerKind: kind,
        tool,
        stylusOnlyMode,
        autoDetectStylus,
        hasDetectedStylus: hasDetectedStylus || kind === 'stylus',
      });
      e.currentTarget.setPointerCapture?.(e.pointerId);

      // Hit-test the actual SVG controls before object taps or starting a new lasso.
      const handle = e.target instanceof SVGElement ? e.target.dataset.lasso : undefined;
      if (
        action === 'lasso' && e.button === 0 && lassoSelection && selectionBox &&
        (handle === 'move' || handle === 'resize')
      ) {
        const page = worldLayout.rects.find((r) => r.pageId === lassoSelection.pageId);
        if (page) {
          tap.current = null;
          activeModeRef.current = 'transform';
          drag.current = {
            mode: handle,
            selection: lassoSelection,
            page,
            box: selectionBox,
            screenScale: totalScale,
            start: { x: e.clientX, y: e.clientY },
          };
          e.currentTarget.style.cursor = handle === 'move' ? 'grabbing' : 'nwse-resize';
          return;
        }
      }
      const worldPt = screenToWorld(sx, sy);
      const hit = findPageAtWorldPoint(worldPt.x, worldPt.y, worldLayout.rects, 24);
      if (hit && e.button === 0 && (props.selectedObject || action === 'pan' || action === 'lasso' || isPenTool(tool))) {
        const pageId = hit.rect.pageId;
        const obj = objectAtPoint(objectsByPageId[pageId] ?? [], hit.localX, hit.localY);
        if (obj || props.selectedObject) {
          tap.current = { x: sx, y: sy, time: Date.now(), pageId, objectId: obj?.id };
        }
      }
      if (props.selectedObject || action === 'pan' || e.button === 1) {
        if (e.button === 1) e.preventDefault();
        activeModeRef.current = 'pan';
        panOriginRef.current = { x: sx, y: sy, px: originX, py: originY };
        return;
      }
      if (!hit || action === 'ignore') {
        activeModeRef.current = 'ignore';
        return;
      }
      activeRectRef.current = hit.rect;
      const local = { x: hit.localX, y: hit.localY };

      if (action === 'laser') {
        activeModeRef.current = 'laser';
        laser.begin(worldPt.x, worldPt.y, laserColor, laserWidth, laserFadeAfterLift);
        return;
      }
      if (action === 'lasso') {
        if (lassoSelection) onSelectLasso(null);
        activeModeRef.current = 'lasso';
        setLiveLasso([local]);
        return;
      }
      if (action === 'erase') {
        activeModeRef.current = 'erase';
        const curr = strokesByPageId[hit.rect.pageId] ?? [];
        eraser.begin(
          hit.rect.pageId,
          curr,
          local,
          { radius: eraserRadius, highlighterOnly: eraserHighlighterOnly },
          tool === 'eraser_pixel',
        );
        setEraserPos({ x: hit.rect.x + local.x, y: hit.rect.y + local.y });
        return;
      }
      activeModeRef.current = 'draw';
      inkRef.current = null;
      firstSampleTime.current = e.timeStamp;
      clearTimer();
      held.current = null;
      holdAnchor.current = local;
      rawRef.current = [{ x: local.x, y: local.y, pressure: 0.55, tilt: 0, t: 0 }];
      displayPoints(rawRef.current);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const rectEl = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rectEl.left,
        sy = e.clientY - rectEl.top;
      if (contacts.current.has(e.pointerId)) {
        contacts.current.set(e.pointerId, { x: sx, y: sy });
        const pair = fingers(),
          g = gesture.current;
        if (g && pair) {
          const before = current.current;
          const factor = pair.distance / g.distance;
          if (Math.abs(factor - 1) > 0.035) g.zoomed = true;
          pinch(g.start, g.center, pair.center, g.zoomed ? factor : 1);
          sampleScroll(before, e.timeStamp);
          return;
        }
      }
      if (primary.current === e.pointerId && drag.current) {
        if (drag.current.selection !== lassoSelection) {
          cancelTool();
          return;
        }
        // One SVG transform per sample. Don't rebuild ink paths or write history during preview.
        const t = lassoTransform(drag.current, { x: e.clientX, y: e.clientY });
        if (t) selectedLayer.current?.setAttribute('transform', `translate(${t.dx} ${t.dy}) scale(${t.scale})`);
        else selectedLayer.current?.removeAttribute('transform');
        return;
      }
      const mode = activeModeRef.current;
      if (primary.current !== e.pointerId || mode === 'ignore') return;
      if (tap.current && Math.hypot(sx - tap.current.x, sy - tap.current.y) >= 6) {
        tap.current = null;
      }
      if (mode === 'pan' && panOriginRef.current) {
        const start = panOriginRef.current;
        const before = current.current;
        apply({ zoom, panX: start.px + sx - start.x, panY: start.py + sy - start.y });
        if (e.pointerType === 'touch') sampleScroll(before, e.timeStamp);
        return;
      }
      const r = activeRectRef.current;
      if (!r) return;
      const worldPt = screenToWorld(sx, sy);
      const local = {
        x: Math.max(0, Math.min(r.width, worldPt.x - r.x)),
        y: Math.max(0, Math.min(r.height, worldPt.y - r.y)),
      };

      if (mode === 'lasso') {
        setLiveLasso((prev) =>
          lassoMode !== 'freehand' && prev[0]
            ? boxLasso(prev[0], local, lassoMode === 'square')
            : [...prev, local],
        );
        return;
      }
      if (mode === 'erase') {
        setEraserPos({ x: r.x + local.x, y: r.y + local.y });
        eraser.move(local);
        return;
      }
      if (mode === 'laser') {
        laser.move(worldPt.x, worldPt.y);
        return;
      }
      if (held.current) {
        rawRef.current = resizeHeldShape(held.current, local, r);
        displayPoints(rawRef.current);
        return;
      }
      const dt = e.timeStamp - firstSampleTime.current;
      const prev = rawRef.current;
      const last = prev[prev.length - 1] ?? null;
      if (last && local.x === last.x && local.y === last.y) return;
      const pressure = simulatePressureFromVelocity(
        last,
        { ...local, t: dt },
        last?.pressure,
        totalScale,
      );
      const sample = { ...local, t: dt, tilt: 0, pressure };
      const raw = [...prev, sample];
      rawRef.current = raw;
      if (tool === 'highlighter' && highlighterStraightAssist) {
        displayPoints(snapToStraightLine(raw));
      } else if (level > 0) {
        const points = (inkRef.current?.points ?? prev).slice();
        appendInkPoint(points, sample, prev[prev.length - 2] ?? null, level);
        displayPoints(points);
      } else {
        displayPoints(raw);
      }
      if (
        holdToSmoothEnabled &&
        holdToSnapDelayMs > 0 &&
        !(tool === 'highlighter' && highlighterStraightAssist)
      ) {
        const anchor = holdAnchor.current;
        if (
          anchor &&
          timer.current !== null &&
          Math.hypot(local.x - anchor.x, local.y - anchor.y) < 4
        )
          return;
        clearTimer();
        holdAnchor.current = local;
        timer.current = setTimeout(() => {
          if (activeModeRef.current !== 'draw') return;
          const snap = smoothOrSnapHeldStroke(rawRef.current);
          if (!snap) return;
          held.current = { ...snap, pointer: rawRef.current[rawRef.current.length - 1]! };
          rawRef.current = snap.points;
          displayPoints(snap.points);
          onHoldSnapFeedback?.(snap.kind);
        }, holdToSnapDelayMs);
      }
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
      if (contacts.current.delete(event.pointerId) && gesture.current) {
        const pair = fingers();
        if (!pair && !gesture.current.zoomed && event.type === 'pointerup') coast(event.timeStamp);
        gesture.current = pair ? { ...pair, start: current.current, zoomed: false } : null;
        return;
      }
      if (primary.current !== event.pointerId) return;
      primary.current = null;
      if (event.type !== 'pointerup') {
        cancelTool();
        return;
      }
      if (drag.current) {
        const finished = drag.current;
        resetDrag();
        activeModeRef.current = 'ignore';
        if (finished.selection !== lassoSelection) return;
        const t = lassoTransform(finished, { x: event.clientX, y: event.clientY });
        if (!t) return;
        const { pageId, strokeIds, objectIds } = finished.selection;
        // Use the latest page so incoming ink during a drag is preserved.
        const strokes = strokesByPageId[pageId] ?? [];
        const objects = objectsByPageId[pageId] ?? [];
        const resize = finished.mode === 'resize';
        const after = resize
          ? scaleSelection(strokes, objects, strokeIds, objectIds, finished.box.minX, finished.box.minY, t.scale)
          : translateSelection(strokes, objects, strokeIds, objectIds, t.dx, t.dy);
        onCommitPageState(pageId, strokes, objects, after.strokes, after.objects,
          resize ? 'Resize Selection' : 'Move Selection');
        return;
      }
      const candidate = tap.current;
      tap.current = null;
      if (candidate && (props.selectedObject || Date.now() - candidate.time < 260)) {
        cancelTool();
        const { pageId, objectId } = candidate;
        onSelectObject(objectId ? { pageId, objectId } : null);
        return;
      }
      const mode = activeModeRef.current;
      activeModeRef.current = 'ignore';
      clearTimer();
      if (mode === 'laser') {
        laser.end(false);
        return;
      }
      const start = panOriginRef.current;
      panOriginRef.current = null;
      if (mode === 'pan' && start) {
        const box = event.currentTarget.getBoundingClientRect();
        const dragDeltaX = event.clientX - box.left - start.x;
        const dragDeltaY = event.clientY - box.top - start.y;
        const excess =
          viewMode === 'horizontal'
            ? current.current.panX - start.px - dragDeltaX
            : current.current.panY - start.py - dragDeltaY;
        if (
          !props.hideAddPage &&
          excess >= 64 &&
          shouldTriggerPullAddPage({
            viewMode,
            pageCount: pages.length,
            wasPinch: false,
            dragDeltaX,
            dragDeltaY,
            viewport,
            layout: worldLayout,
            scale: totalScale,
            panX: start.px + dragDeltaX,
            panY: start.py + dragDeltaY,
          })
        )
          onPullAddPage();
        else if (event.pointerType === 'touch') coast(event.timeStamp);
        return;
      }
      const r = activeRectRef.current;

      if (mode === 'lasso' && r) {
        const poly = liveLasso;
        setLiveLasso([]);
        const found = findLassoSelection(
          poly,
          strokesByPageId[r.pageId] ?? [],
          objectsByPageId[r.pageId] ?? [],
        );
        onSelectLasso(
          found.strokeIds.length > 0 || found.objectIds.length > 0
            ? { pageId: r.pageId, strokeIds: found.strokeIds, objectIds: found.objectIds }
            : null,
        );
        return;
      }
      if (mode === 'erase' && r) {
        setEraserPos(null);
        eraser.finish(false);
        return;
      }
      if (mode === 'draw' && r) {
        const raw = rawRef.current;
        const snapped = held.current;
        held.current = null;
        rawRef.current = [];
        const ink = inkRef.current;
        displayPoints([]);
        if (!ink || !isPenTool(tool)) return;
        if (!snapped && scribbleToEraseEnabled && tool !== 'highlighter') {
          const sc = detectScribbleToErase(raw, strokesByPageId[r.pageId] ?? [], {
            mode: scribbleMode,
            radius: scribbleRadius,
            width: strokeWidth,
            scale: totalScale,
          });
          if (sc.isScribble && sc.erasedStrokeIds.length > 0) {
            onScribbleErase(r.pageId, sc.erasedStrokeIds);
            return;
          }
        }
        onCommitStroke(r.pageId, ink);
      }
    };

    const totalScale = baseScale * zoom;
    const selectionBox = useMemo(() => lassoSelection && computeSelectionBBox(
      strokesByPageId[lassoSelection.pageId] ?? [],
      objectsByPageId[lassoSelection.pageId] ?? [],
      lassoSelection.strokeIds,
      lassoSelection.objectIds,
    ), [lassoSelection, strokesByPageId, objectsByPageId]);
    const ends = useMemo(
      () => pageEnds(worldLayout.rects, viewMode),
      [worldLayout.rects, viewMode],
    );
    const horizontal = viewMode === 'horizontal';
    const { first, last } =
      viewMode === 'single'
        ? { first: currentPageIndex, last: currentPageIndex }
        : visiblePageRange(
            ends,
            horizontal ? originX : originY,
            horizontal ? viewport.width : viewport.height,
            totalScale,
          );
    useEffect(() => {
      if (pages.length) onPrefetchPages(first, last);
    }, [first, last, pages.length, onPrefetchPages]);
    const visibleRects =
      viewMode === 'single' ? worldLayout.rects : bufferedPages(worldLayout.rects, first, last);

    const finalRect = worldLayout.rects[worldLayout.rects.length - 1];
    const lastBottom = finalRect ? finalRect.y + finalRect.height : 0;
    const offset = pageHintOffset(originY + lastBottom * totalScale, viewport.height, required);
    return (
      <View
        style={[styles.container, { backgroundColor: canvasBgColor }]}
        onLayout={onLayout}
        testID="editor-canvas"
      >
        <div
          ref={surface}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          style={{ width: '100%', height: '100%', touchAction: 'none', userSelect: 'none' }}
        >
          {viewport.width > 0 && viewport.height > 0 ? (
            <Svg width={viewport.width} height={viewport.height}>
              <G transform={`translate(${originX}, ${originY}) scale(${totalScale})`}>
                {visibleRects.map((rect) => {
                  const pageMeta = pages[rect.pageIndex];
                  if (!pageMeta) return null;
                  const paper = getEffectivePaperPalette(pageMeta.background, smartDarkMode);
                  const saved = strokesByPageId[rect.pageId] ?? [];
                  const live = activeRectRef.current?.pageId === rect.pageId ? liveStroke : null;
                  const objects = objectsByPageId[rect.pageId] ?? [];
                  const selection = lassoSelection?.pageId === rect.pageId ? lassoSelection : null;
                  const selBox = selection && selectionBox;
                  const selected: React.ReactNode[] = [];

                  // Keep selected objects and ink in a single movable layer, as on native.
                  function renderItems<T extends { id: string }>(
                    items: T[], ids: string[] | undefined, render: (item: T) => React.ReactNode,
                  ) {
                    if (!ids?.length) return items.map(render);
                    const picked = new Set(ids);
                    return items.map((item) => {
                      const element = render(item);
                      if (!picked.has(item.id)) return element;
                      selected.push(element);
                      return null;
                    });
                  }

                  return (
                    <G key={rect.pageId} transform={`translate(${rect.x}, ${rect.y})`}>
                      <Rect
                        x={0}
                        y={0}
                        width={rect.width}
                        height={rect.height}
                        rx={3}
                        fill={paper.fill}
                        stroke={rect.pageId===props.hostPageId?'#168C78':paper.borderColor}
                        strokeWidth={rect.pageId===props.hostPageId?6:0.9}
                      />
                      {pageMeta.pdfImagePath ? (
                        <SvgImage href={{uri:pageMeta.pdfImagePath}} x={0} y={0} width={rect.width} height={rect.height} />
                      ) : pageMeta.pdfSourcePath ? (
                        <text x={30} y={60} fontSize={16} fill={paper.defaultInk}>
                          {pageMeta.pdfSourcePath.startsWith('blob:')?'Original PDF unavailable. Import it again.':'Loading PDF page...'}
                        </text>
                      ) : <WebPaper page={pageMeta} dark={smartDarkMode}/>}
                      {renderItems(objects, selection?.objectIds, (obj) => {
                        if (obj.type === 'sticker') {
                          const payload = obj.payload as unknown as StickerObjectPayload;
                          const sticker = getStickerById(payload.stickerId);
                          if (!sticker) return null;
                          const { x, y, width, height, rotation } = obj.transform;
                          return (
                            <G
                              key={obj.id}
                              transform={`translate(${x} ${y}) rotate(${rotation ?? 0} ${width / 2} ${height / 2})`}
                            >
                              <StickerSvg
                                sticker={sticker}
                                width={width}
                                height={height}
                                flipX={payload.flipX}
                                opacity={payload.opacity}
                                tintColor={payload.tintColor}
                              />
                            </G>
                          );
                        }
                        if (obj.type === 'image') {
                          const p = obj.payload as unknown as ImageObjectPayload;
                          return (
                            <SvgImage
                              key={obj.id}
                              href={{ uri: p.uri }}
                              x={obj.transform.x}
                              y={obj.transform.y}
                              width={obj.transform.width}
                              height={obj.transform.height}
                            />
                          );
                        }
                        if (obj.type === 'table') {
                          const t = obj.payload as unknown as TableObjectPayload;
                          const cw = obj.transform.width / Math.max(t.cols, 1);
                          const ch = obj.transform.height / Math.max(t.rows, 1);
                          return (
                            <G key={obj.id}>
                              <Rect
                                x={obj.transform.x}
                                y={obj.transform.y}
                                width={obj.transform.width}
                                height={obj.transform.height}
                                fill={paper.fill}
                                stroke={t.borderColor}
                                strokeWidth={1.1}
                              />
                              {Array.from({ length: t.rows - 1 }).map((_, ri) => (
                                <Line
                                  key={`r_${ri}`}
                                  x1={obj.transform.x}
                                  y1={obj.transform.y + (ri + 1) * ch}
                                  x2={obj.transform.x + obj.transform.width}
                                  y2={obj.transform.y + (ri + 1) * ch}
                                  stroke={t.borderColor}
                                  strokeWidth={1}
                                />
                              ))}
                              {Array.from({ length: t.cols - 1 }).map((_, ci) => (
                                <Line
                                  key={`c_${ci}`}
                                  x1={obj.transform.x + (ci + 1) * cw}
                                  y1={obj.transform.y}
                                  x2={obj.transform.x + (ci + 1) * cw}
                                  y2={obj.transform.y + obj.transform.height}
                                  stroke={t.borderColor}
                                  strokeWidth={1}
                                />
                              ))}
                            </G>
                          );
                        }
                        if (obj.type === 'shape') {
                          const sh = obj.payload as unknown as ShapeObjectPayload;
                          const d = buildShapeSvgPath(
                            sh.kind,
                            obj.transform.x,
                            obj.transform.y,
                            obj.transform.width,
                            obj.transform.height,
                            sh.cornerRadius,
                          );
                          return (
                            <Path
                              key={obj.id}
                              d={d}
                              fill={sh.fillColor ?? 'none'}
                              fillOpacity={sh.fillColor ? sh.fillOpacity : 0}
                              stroke={sh.strokeColor}
                              strokeWidth={sh.strokeWidth}
                              strokeDasharray={
                                sh.strokeStyle === 'dashed'
                                  ? `${sh.strokeWidth * 3.5} ${sh.strokeWidth * 2.2}`
                                  : sh.strokeStyle === 'dotted'
                                    ? `1 ${sh.strokeWidth * 2.2}`
                                    : undefined
                              }
                            />
                          );
                        }
                        return null;
                      })}

                      {selection?.strokeIds.length ? (
                        renderItems(live ? [...saved, live] : saved, selection.strokeIds, (st) => (
                          <WebInk
                            key={st.id}
                            ink={st}
                            color={adaptStrokeColorForSmartDark(st.color, pageMeta.background, smartDarkMode)}
                          />
                        ))
                      ) : (
                        <WebInkLayer saved={saved} live={live} background={pageMeta.background} dark={smartDarkMode} />
                      )}

                      {selBox ? (
                        <g ref={selectedLayer}>
                          {selected}
                          <rect
                            data-lasso="move"
                            cursor="grab"
                            x={selBox.minX}
                            y={selBox.minY}
                            width={selBox.maxX - selBox.minX}
                            height={selBox.maxY - selBox.minY}
                            fill={hintColor}
                            fillOpacity={0.07}
                            stroke={hintColor}
                            strokeDasharray="5 4"
                            vectorEffect="non-scaling-stroke"
                          />
                          <circle
                            cx={selBox.maxX}
                            cy={selBox.maxY}
                            r={5 / totalScale}
                            fill={hintColor}
                            stroke="white"
                            strokeWidth={1.5 / totalScale}
                            pointerEvents="none"
                          />
                          <circle
                            data-lasso="resize"
                            cursor="nwse-resize"
                            cx={selBox.maxX}
                            cy={selBox.maxY}
                            r={Math.min(12 / totalScale, Math.hypot(
                              selBox.maxX - selBox.minX, selBox.maxY - selBox.minY,
                            ) / 3)}
                            fill="transparent"
                          />
                        </g>
                      ) : null}
                    </G>
                  );
                })}

                {liveLasso.length > 1 && activeRectRef.current && (
                  <Path
                    transform={`translate(${activeRectRef.current.x}, ${activeRectRef.current.y})`}
                    d={'M ' + liveLasso.map((p) => p.x + ' ' + p.y).join(' L ')}
                    stroke={hintColor}
                    fill={hintColor}
                    fillOpacity={0.05}
                    strokeDasharray="6 4"
                    strokeWidth={1 / totalScale}
                  />
                )}
                {laserTrails.map((trail) => {
                  const head = trail.points[trail.points.length - 1]!;
                  const d = 'M ' + trail.points.map((p) => p.x + ' ' + p.y).join(' L ');
                  const opacity =
                    trail.liftedAt === null
                      ? 1
                      : Math.max(0, 1 - (laserFrameNow - trail.liftedAt) / laserDurationMs);
                  return (
                    <G key={trail.id} opacity={opacity}>
                      <Path
                        d={d}
                        stroke={trail.color}
                        strokeWidth={trail.width * 3.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Path
                        d={d}
                        stroke="#FFF"
                        strokeWidth={trail.width}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Circle cx={head.x} cy={head.y} r={trail.width * 1.6} fill={trail.color} />
                      <Circle cx={head.x} cy={head.y} r={trail.width} fill="#FFF" />
                    </G>
                  );
                })}


                {eraserPos ? (
                  <Circle
                    cx={eraserPos.x}
                    cy={eraserPos.y}
                    r={eraserRadius}
                    fill="none"
                    stroke="#E2556E"
                    strokeWidth={1.5}
                  />
                ) : null}
              </G>
            </Svg>
          ) : null}
        </div>
        {thumb.height > 0 && (
          <div
            data-testid="scroll-thumb"
            role="scrollbar"
            aria-label="Scroll pages"
            aria-orientation="vertical"
            aria-valuemin={1}
            aria-valuemax={pages.length}
            aria-valuenow={currentPageIndex + 1}
            tabIndex={0}
            onKeyDown={(e) => {
              const steps: Record<string, number> = {
                ArrowDown: 5, ArrowUp: -5, PageDown: thumb.height, PageUp: -thumb.height,
                Home: -viewport.height, End: viewport.height,
              };
              const step = steps[e.key];
              if (typeof step !== 'number') return;
              e.preventDefault();
              moveThumb(thumb.offset + step);
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || thumbDrag.current) return;
              beginScroll(e.timeStamp);
              e.currentTarget.setPointerCapture(e.pointerId);
              thumbDrag.current = { id: e.pointerId, y: e.clientY, offset: thumb.offset };
            }}
            onPointerMove={(e) => {
              const drag = thumbDrag.current;
              if (drag?.id === e.pointerId) moveThumb(drag.offset + e.clientY - drag.y);
            }}
            onLostPointerCapture={() => { thumbDrag.current = null; }}
            style={{
              position: 'absolute', right: insets.right, top: 12 + thumb.offset,
              width: 36, height: thumb.height, display: 'flex', justifyContent: 'flex-end',
              touchAction: 'none', userSelect: 'none', cursor: 'grab',
            }}
          >
            <div style={{ width: 7, marginRight: 5, background: hintColor, opacity: 0.8, borderRadius: 4 }} />
          </div>
        )}
        {!props.hideAddPage && finalRect && (viewMode === 'vertical' || currentPageIndex === pages.length - 1) ? (
          <View pointerEvents="box-none" style={[
            styles.hintAnchor,
            { top: offset, paddingHorizontal: pageHintInset(viewport.width, finalRect.width * totalScale) },
          ]}>
            <AddPageFooter
              width={viewport.width}
              controlsBottom={controlsBottom}
              color={hintColor}
              background={hintBackground}
              nextPage={pages.length + 1}
              horizontal={viewMode === 'horizontal'}
              onAdd={onPullAddPage}
            />
          </View>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  hintAnchor: { position: 'absolute', top: 0, left: 0, right: 0 },
  container: { flex: 1, overflow: 'hidden' },
});
