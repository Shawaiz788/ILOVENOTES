/**
 * Multi-page GPU Skia drawing viewport for "I Love Notes" (iOS & Android).
 *
 * Key architecture upgrades:
 * - True focal-point pinch-to-zoom (`computePinchCameraUpdate`) so zooming stays
 *   locked directly under the user's fingers instead of drifting to top-left!
 * - Multi-page Vertical, Horizontal, and Single-Page view modes rendered in one
 *   unified Skia `<Canvas>` with virtualized visible-page caching.
 * - Slide/scroll between pages AND pull past the last page to automatically add a new page!
 * - Ink fidelity: toggleable corner-preserving smoothing, Hold-to-Smooth / Snap shapes,
 *   and Scribble-to-Erase ("scratch back-and-forth over ink to delete it").
 * - Full Lasso tool: draw loop, drag to move, drag corner handle to resize, copy/paste,
 *   duplicate, recolor, delete.
 * - Renders Images (Skia `useImage`) & Tables (vector Skia grid + cell text overlay) under ink.
 */

import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Image as SkiaImage,
  Path,
  Picture,
  Rect,
  RoundedRect,
  Shadow,
  Skia,
  useImage,
} from '@shopify/react-native-skia';
import { Directions, Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useDerivedValue, useSharedValue, withSpring } from 'react-native-reanimated';
import { Plus } from 'lucide-react-native';
import { createId } from '../../data/models/id';
import type {
  BoundingBox,
  CanvasObject,
  ImageObjectPayload,
  PageMetadata,
  PenToolType,
  Stroke,
  StrokePoint,
  TableObjectPayload,
  ToolType,
  ViewMode,
} from '../../data/models/types';
import type { ActiveLassoState } from '../../features/editor/editorStore';
import { PAPER_PALETTES, radii, spacing, typography } from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';
import {
  computeMultiPageLayout,
  computePinchCameraUpdate,
  findPageAtWorldPoint,
  type PageWorldRect,
} from '../gestures/cameraMath';
import {
  classifyPointerType,
  decidePointerAction,
  isPenTool,
} from '../gestures/palmRejection';
import { applyPrecisionEraser, applyStrokeEraser } from '../ink/eraser';
import {
  computeSelectionBBox,
  findLassoSelection,
  scaleSelection,
  translateSelection,
} from '../ink/lasso';
import { detectScribbleToErase } from '../ink/scribbleDetector';
import {
  buildSmoothCenterlineSvgPath,
  computeStrokeBBox,
  simplifyPoints,
  simulatePressureFromVelocity,
  smoothOrSnapHeldStroke,
  smoothStrokePoints,
  snapToStraightLine,
  TOOL_DEFAULTS,
  type Point2D,
} from '../ink/smoothing';
import { buildPaperPicture, buildStrokesPicture } from './skiaDrawing';

export interface SkiaPageCanvasHandle {
  resetZoom: () => void;
  zoomBy: (factor: number) => void;
  scrollToPage: (index: number) => void;
}

export interface SkiaPageCanvasProps {
  pages: PageMetadata[];
  currentPageIndex: number;
  viewMode: ViewMode;
  strokesByPageId: Record<string, Stroke[]>;
  objectsByPageId: Record<string, CanvasObject[]>;
  tool: ToolType;
  color: string;
  strokeWidth: number;
  eraserRadius: number;
  eraserHighlighterOnly: boolean;
  strokeSmoothingEnabled: boolean;
  holdToSmoothEnabled: boolean;
  scribbleToEraseEnabled: boolean;
  highlighterStraightAssist: boolean;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  lassoSelection: ActiveLassoState | null;
  onSelectLasso: (sel: ActiveLassoState | null) => void;
  onCommitStroke: (pageId: string, stroke: Stroke) => void;
  onLiveErasePreview: (pageId: string, nextStrokes: Stroke[]) => void;
  onCommitEraseBatch: (pageId: string, beforeStrokes: Stroke[], afterStrokes: Stroke[]) => void;
  onScribbleErase: (pageId: string, erasedIds: string[]) => void;
  onPreviewPageState: (pageId: string, strokes: Stroke[], objects: CanvasObject[]) => void;
  onCommitPageState: (
    pageId: string,
    beforeStrokes: Stroke[],
    beforeObjects: CanvasObject[],
    afterStrokes: Stroke[],
    afterObjects: CanvasObject[],
    label?: string,
  ) => void;
  onActivePageChange: (index: number) => void;
  onPullAddPage: () => void;
  onCanvasTapOutside?: () => void;
  onUndoShortcut: () => void;
  onRedoShortcut: () => void;
  onStylusDetected?: () => void;
  onHoldSnapFeedback?: (kind: string) => void;
  onZoomChange?: (zoomPercent: number) => void;
  canvasBgColor: string;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.5;
const PULL_ADD_THRESHOLD = 78;

function SkiaPageImageItem({ obj, rect }: { obj: CanvasObject; rect: PageWorldRect }) {
  const payload = obj.payload as unknown as ImageObjectPayload;
  const img = useImage(payload?.uri ?? null);
  if (!img) return null;
  return (
    <SkiaImage
      image={img}
      x={rect.x + obj.transform.x}
      y={rect.y + obj.transform.y}
      width={obj.transform.width}
      height={obj.transform.height}
      fit="fill"
    />
  );
}

const SkiaSinglePageLayer = React.memo(function SkiaSinglePageLayer({
  page,
  rect,
  strokes,
  objects,
}: {
  page: PageMetadata;
  rect: PageWorldRect;
  strokes: Stroke[];
  objects: CanvasObject[];
}) {
  const paperPicture = useMemo(() => buildPaperPicture(page, objects), [page, objects]);
  const strokesPicture = useMemo(() => buildStrokesPicture(page, strokes), [page, strokes]);
  const imageObjects = useMemo(
    () => objects.filter((o) => o.type === 'image'),
    [objects],
  );

  return (
    <Group>
      {/* Realistic soft stationery elevation shadow */}
      <RoundedRect x={rect.x} y={rect.y} width={rect.width} height={rect.height} r={3} color="#FFFFFF">
        <Shadow dx={0} dy={6} blur={18} color="rgba(26, 27, 32, 0.14)" />
        <Shadow dx={0} dy={1} blur={3} color="rgba(26, 27, 32, 0.08)" />
      </RoundedRect>

      <Group transform={[{ translateX: rect.x }, { translateY: rect.y }]}>
        <Picture picture={paperPicture} />
      </Group>

      {/* Inserted images layered cleanly under ink so you can annotate on top */}
      {imageObjects.map((obj) => (
        <SkiaPageImageItem key={obj.id} obj={obj} rect={rect} />
      ))}

      <Group transform={[{ translateX: rect.x }, { translateY: rect.y }]}>
        <Picture picture={strokesPicture} />
      </Group>
    </Group>
  );
});

export const SkiaPageCanvas = React.forwardRef<SkiaPageCanvasHandle, SkiaPageCanvasProps>(
  function SkiaPageCanvas(props, ref) {
    const {
      pages,
      currentPageIndex,
      viewMode,
      strokesByPageId,
      objectsByPageId,
      tool,
      color,
      strokeWidth,
      eraserRadius,
      eraserHighlighterOnly,
      strokeSmoothingEnabled,
      holdToSmoothEnabled,
      scribbleToEraseEnabled,
      highlighterStraightAssist,
      stylusOnlyMode,
      autoDetectStylus,
      lassoSelection,
      onSelectLasso,
      onCommitStroke,
      onLiveErasePreview,
      onCommitEraseBatch,
      onScribbleErase,
      onPreviewPageState,
      onCommitPageState,
      onActivePageChange,
      onPullAddPage,
      onCanvasTapOutside,
      onUndoShortcut,
      onRedoShortcut,
      onStylusDetected,
      onHoldSnapFeedback,
      onZoomChange,
      canvasBgColor,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);
    const [pullAddReady, setPullAddReady] = useState(false);
    const [cameraSnapshot, setCameraSnapshot] = useState({ zoom: 1, panX: 0, panY: 0 });

    const worldLayout = useMemo(
      () => computeMultiPageLayout(pages, viewMode, currentPageIndex),
      [pages, viewMode, currentPageIndex],
    );

    const activePage = pages[currentPageIndex] ?? pages[0] ?? null;

    // Fit scale so one page fills the viewport comfortably with breathing margins
    const baseFit = useMemo(() => {
      if (viewport.width <= 0 || viewport.height <= 0 || !activePage) {
        return { scale: 1, padX: 20, padY: 20 };
      }
      const padX = viewport.width < 600 ? 14 : 32;
      const padY = viewport.width < 600 ? 20 : 72;
      const availW = Math.max(viewport.width - padX * 2, 120);
      const availH = Math.max(viewport.height - padY * 2, 120);
      const scale =
        viewMode === 'vertical'
          ? Math.min(availW / activePage.width, availH / activePage.height)
          : Math.min(availW / activePage.width, availH / activePage.height);
      return { scale, padX, padY };
    }, [viewport.width, viewport.height, activePage, viewMode]);

    // Camera SharedValues: screen = pan + world * (fitScale * userZoom)
    const userZoom = useSharedValue(1);
    const panX = useSharedValue(0);
    const panY = useSharedValue(0);
    const fitScaleSV = useSharedValue(1);

    // Pinch gesture start anchors (exact focal-point math!)
    const pinchStartZoom = useSharedValue(1);
    const pinchStartPanX = useSharedValue(0);
    const pinchStartPanY = useSharedValue(0);
    const pinchStartFocalX = useSharedValue(0);
    const pinchStartFocalY = useSharedValue(0);
    const panStartX = useSharedValue(0);
    const panStartY = useSharedValue(0);

    const hasInitializedCameraRef = useRef(false);

    const computeCenteredPanForRect = useCallback(
      (rect: PageWorldRect, zoomVal = 1) => {
        const totalScale = baseFit.scale * zoomVal;
        const cx = (viewport.width - rect.width * totalScale) * 0.5 - rect.x * totalScale;
        const cy =
          viewMode === 'vertical'
            ? Math.max(20, (viewport.height - rect.height * totalScale) * 0.5) - rect.y * totalScale
            : (viewport.height - rect.height * totalScale) * 0.5 - rect.y * totalScale;
        return { x: cx, y: cy };
      },
      [baseFit.scale, viewport.width, viewport.height, viewMode],
    );

    useEffect(() => {
      fitScaleSV.value = baseFit.scale;
    }, [baseFit.scale, fitScaleSV]);

    // Frame active page when viewport measures or viewMode changes
    useEffect(() => {
      if (viewport.width <= 0 || viewport.height <= 0) return;
      const targetRect =
        worldLayout.rects.find((r) => r.pageIndex === currentPageIndex) ?? worldLayout.rects[0];
      if (!targetRect) return;
      if (!hasInitializedCameraRef.current || viewMode === 'single') {
        hasInitializedCameraRef.current = true;
        const target = computeCenteredPanForRect(targetRect, 1);
        userZoom.value = 1;
        panX.value = target.x;
        panY.value = target.y;
        const id = requestAnimationFrame(() => {
          setCameraSnapshot({ zoom: 1, panX: target.x, panY: target.y });
          onZoomChange?.(100);
        });
        return () => cancelAnimationFrame(id);
      }
    }, [
      viewport.width,
      viewport.height,
      viewMode,
      currentPageIndex,
      worldLayout.rects,
      computeCenteredPanForRect,
      userZoom,
      panX,
      panY,
      onZoomChange,
    ]);

    // Re-center cleanly when user switches viewMode
    const prevViewModeRef = useRef(viewMode);
    useEffect(() => {
      if (prevViewModeRef.current !== viewMode) {
        prevViewModeRef.current = viewMode;
        const targetRect =
          worldLayout.rects.find((r) => r.pageIndex === currentPageIndex) ?? worldLayout.rects[0];
        if (targetRect && viewport.width > 0) {
          const target = computeCenteredPanForRect(targetRect, 1);
          userZoom.value = withSpring(1, { damping: 22, stiffness: 240 });
          panX.value = withSpring(target.x, { damping: 22, stiffness: 240 });
          panY.value = withSpring(target.y, { damping: 22, stiffness: 240 });
          const id = requestAnimationFrame(() => {
            setCameraSnapshot({ zoom: 1, panX: target.x, panY: target.y });
            onZoomChange?.(100);
          });
          return () => cancelAnimationFrame(id);
        }
      }
    }, [
      viewMode,
      worldLayout.rects,
      currentPageIndex,
      viewport.width,
      computeCenteredPanForRect,
      userZoom,
      panX,
      panY,
      onZoomChange,
    ]);

    // Live UI-thread stroke / lasso / eraser SharedValues
    const liveSvgPath = useSharedValue('');
    const liveLassoSvg = useSharedValue('');
    const eraserVisible = useSharedValue(false);
    const eraserWorldX = useSharedValue(0);
    const eraserWorldY = useSharedValue(0);

    // JS-side active gesture refs
    const activePointsRef = useRef<StrokePoint[]>([]);
    const activePageRectRef = useRef<PageWorldRect | null>(null);
    const strokeStartTimeRef = useRef<number>(0);
    const lastPressureRef = useRef<number>(0.55);
    const activeModeRef = useRef<
      'draw' | 'erase' | 'lasso_draw' | 'lasso_move' | 'lasso_resize' | 'pan' | 'ignore'
    >('ignore');
    const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const holdAnchorPtRef = useRef<Point2D | null>(null);
    const wasHeldSnappedRef = useRef<boolean>(false);

    // Eraser / Lasso mutation buffers
    const eraseBeforeRef = useRef<Stroke[] | null>(null);
    const eraseCurrentRef = useRef<Stroke[]>([]);
    const lastEraseLocalRef = useRef<Point2D | null>(null);
    const lassoPointsRef = useRef<Point2D[]>([]);
    const lassoDragStartRef = useRef<{
      localX: number;
      localY: number;
      beforeStrokes: Stroke[];
      beforeObjects: CanvasObject[];
      originX: number;
      originY: number;
      startDiag: number;
    } | null>(null);

    const strokesMapRef = useRef(strokesByPageId);
    strokesMapRef.current = strokesByPageId;
    const objectsMapRef = useRef(objectsByPageId);
    objectsMapRef.current = objectsByPageId;
    const worldLayoutRef = useRef(worldLayout);
    worldLayoutRef.current = worldLayout;
    const lassoSelRef = useRef(lassoSelection);
    lassoSelRef.current = lassoSelection;

    // Camera matrix applied directly to Skia <Group>
    const cameraTransform = useDerivedValue(() => {
      const totalScale = fitScaleSV.value * userZoom.value;
      return [{ translateX: panX.value }, { translateY: panY.value }, { scale: totalScale }];
    });

    const activeSkPath = useDerivedValue(() => {
      const svg = liveSvgPath.value;
      if (!svg) return Skia.Path.Make();
      return Skia.Path.MakeFromSVGString(svg) ?? Skia.Path.Make();
    });

    const activeLassoSkPath = useDerivedValue(() => {
      const svg = liveLassoSvg.value;
      if (!svg) return Skia.Path.Make();
      return Skia.Path.MakeFromSVGString(svg) ?? Skia.Path.Make();
    });

    const syncCameraSnapshotJS = useCallback(
      (z: number, px: number, py: number) => {
        setCameraSnapshot({ zoom: z, panX: px, panY: py });
        onZoomChange?.(Math.round(z * 100));

        // Update active page index based on which page sits closest to viewport center
        const rects = worldLayoutRef.current.rects;
        if (rects.length > 1 && viewport.width > 0 && viewport.height > 0) {
          const totalScale = baseFit.scale * z;
          const centerWorldX = (viewport.width * 0.5 - px) / (totalScale || 1);
          const centerWorldY = (viewport.height * 0.5 - py) / (totalScale || 1);
          let bestIdx = currentPageIndex;
          let bestDist = Infinity;
          for (const r of rects) {
            const rcx = r.x + r.width * 0.5;
            const rcy = r.y + r.height * 0.5;
            const dist = Math.hypot(centerWorldX - rcx, centerWorldY - rcy);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = r.pageIndex;
            }
          }
          if (bestIdx !== currentPageIndex) {
            onActivePageChange(bestIdx);
          }
        }
      },
      [baseFit.scale, viewport.width, viewport.height, currentPageIndex, onActivePageChange, onZoomChange],
    );

    const checkOverscrollPull = useCallback(
      (px: number, py: number, z: number, triggerIfReady: boolean) => {
        if (viewMode === 'single' || viewport.width <= 0 || viewport.height <= 0) {
          setPullAddReady(false);
          return;
        }
        const totalScale = baseFit.scale * z;
        const { totalWidth, totalHeight } = worldLayoutRef.current;

        let overscroll = 0;
        if (viewMode === 'vertical') {
          const bottomScreenY = py + totalHeight * totalScale;
          // User dragged content upward so the bottom of the last page sits well above viewport bottom
          overscroll = viewport.height - 90 - bottomScreenY;
        } else if (viewMode === 'horizontal') {
          const rightScreenX = px + totalWidth * totalScale;
          overscroll = viewport.width - 60 - rightScreenX;
        }

        const isReady = z <= 1.25 && overscroll >= PULL_ADD_THRESHOLD;
        setPullAddReady(isReady && !triggerIfReady);

        if (triggerIfReady && isReady) {
          void hapticImpact('medium');
          onPullAddPage();
        }
      },
      [viewMode, viewport.width, viewport.height, baseFit.scale, onPullAddPage],
    );

    const scrollToPageInternal = useCallback(
      (index: number) => {
        const rect = worldLayoutRef.current.rects.find((r) => r.pageIndex === index);
        if (!rect || viewport.width <= 0) return;
        const target = computeCenteredPanForRect(rect, 1);
        userZoom.value = withSpring(1, { damping: 22, stiffness: 240 });
        panX.value = withSpring(target.x, { damping: 22, stiffness: 240 });
        panY.value = withSpring(target.y, { damping: 22, stiffness: 240 });
        setCameraSnapshot({ zoom: 1, panX: target.x, panY: target.y });
        onZoomChange?.(100);
      },
      [viewport.width, computeCenteredPanForRect, userZoom, panX, panY, onZoomChange],
    );

    useImperativeHandle(
      ref,
      () => ({
        resetZoom: () => {
          scrollToPageInternal(currentPageIndex);
        },
        zoomBy: (factor: number) => {
          const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, userZoom.value * factor));
          const updated = computePinchCameraUpdate({
            startZoom: userZoom.value,
            startPanX: panX.value,
            startPanY: panY.value,
            startFocalX: viewport.width * 0.5,
            startFocalY: viewport.height * 0.5,
            currFocalX: viewport.width * 0.5,
            currFocalY: viewport.height * 0.5,
            pinchScale: next / Math.max(userZoom.value, 0.01),
            fitScale: baseFit.scale,
            minZoom: MIN_ZOOM,
            maxZoom: MAX_ZOOM,
          });
          userZoom.value = withSpring(updated.zoom, { damping: 22, stiffness: 240 });
          panX.value = withSpring(updated.panX, { damping: 22, stiffness: 240 });
          panY.value = withSpring(updated.panY, { damping: 22, stiffness: 240 });
          syncCameraSnapshotJS(updated.zoom, updated.panX, updated.panY);
        },
        scrollToPage: scrollToPageInternal,
      }),
      [
        scrollToPageInternal,
        currentPageIndex,
        userZoom,
        panX,
        panY,
        viewport.width,
        viewport.height,
        baseFit.scale,
        syncCameraSnapshotJS,
      ],
    );

    const screenToWorld = useCallback(
      (sx: number, sy: number): Point2D => {
        const totalScale = baseFit.scale * userZoom.value;
        return {
          x: (sx - panX.value) / (totalScale || 1),
          y: (sy - panY.value) / (totalScale || 1),
        };
      },
      [baseFit.scale, userZoom, panX, panY],
    );

    const clearHoldTimer = useCallback(() => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    }, []);

    const updateLivePathWorld = useCallback(
      (localPts: StrokePoint[], rect: PageWorldRect) => {
        if (localPts.length === 0) {
          liveSvgPath.value = '';
          return;
        }
        const ox = rect.x;
        const oy = rect.y;

        if (tool === 'highlighter' && highlighterStraightAssist && localPts.length >= 2) {
          const snapped = snapToStraightLine(localPts);
          const a = snapped[0]!;
          const b = snapped[snapped.length - 1]!;
          liveSvgPath.value = `M ${(a.x + ox).toFixed(1)} ${(a.y + oy).toFixed(1)} L ${(b.x + ox).toFixed(1)} ${(b.y + oy).toFixed(1)}`;
          return;
        }

        const worldPts = localPts.map((p) => ({ ...p, x: p.x + ox, y: p.y + oy }));
        liveSvgPath.value = buildSmoothCenterlineSvgPath(worldPts);
      },
      [liveSvgPath, tool, highlighterStraightAssist],
    );

    const scheduleHoldToSnap = useCallback(() => {
      clearHoldTimer();
      if (!holdToSmoothEnabled || wasHeldSnappedRef.current) return;
      if (tool === 'highlighter' && highlighterStraightAssist) return;

      holdTimerRef.current = setTimeout(() => {
        const pts = activePointsRef.current;
        const rect = activePageRectRef.current;
        if (activeModeRef.current !== 'draw' || !rect || pts.length < 4) return;

        // Require meaningful stroke length before snapping
        const bbox = computeStrokeBBox(pts, 0);
        if (Math.hypot(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY) < 18) return;

        const snapped = smoothOrSnapHeldStroke(pts);
        activePointsRef.current = snapped.points;
        wasHeldSnappedRef.current = true;
        updateLivePathWorld(snapped.points, rect);
        void hapticImpact('medium');
        onHoldSnapFeedback?.(snapped.kind);
      }, 480);
    }, [
      clearHoldTimer,
      holdToSmoothEnabled,
      tool,
      highlighterStraightAssist,
      updateLivePathWorld,
      onHoldSnapFeedback,
    ]);

    // Selection bounding box in world coordinates for the active lasso selection
    const selectionWorldInfo = useMemo(() => {
      if (!lassoSelection) return null;
      const rect = worldLayout.rects.find((r) => r.pageId === lassoSelection.pageId);
      if (!rect) return null;
      const strokes = strokesByPageId[lassoSelection.pageId] ?? [];
      const objects = objectsByPageId[lassoSelection.pageId] ?? [];
      const localBBox = computeSelectionBBox(
        strokes,
        objects,
        lassoSelection.strokeIds,
        lassoSelection.objectIds,
      );
      if (!localBBox) return null;
      const worldBBox: BoundingBox = {
        minX: rect.x + localBBox.minX,
        minY: rect.y + localBBox.minY,
        maxX: rect.x + localBBox.maxX,
        maxY: rect.y + localBBox.maxY,
      };
      return { rect, localBBox, worldBBox };
    }, [lassoSelection, worldLayout.rects, strokesByPageId, objectsByPageId]);

    const handleSingleBegin = useCallback(
      (sx: number, sy: number, pointerType?: number) => {
        onCanvasTapOutside?.();

        const pointerKind = classifyPointerType(pointerType);
        if (pointerKind === 'stylus' && !hasDetectedStylus) {
          setHasDetectedStylus(true);
          onStylusDetected?.();
        }

        const action = decidePointerAction({
          pointerKind,
          tool,
          stylusOnlyMode,
          autoDetectStylus,
          hasDetectedStylus: hasDetectedStylus || pointerKind === 'stylus',
        });

        if (action === 'pan') {
          activeModeRef.current = 'pan';
          panStartX.value = panX.value;
          panStartY.value = panY.value;
          return;
        }
        if (action === 'ignore') {
          activeModeRef.current = 'ignore';
          return;
        }

        const worldPt = screenToWorld(sx, sy);
        const hit = findPageAtWorldPoint(worldPt.x, worldPt.y, worldLayoutRef.current.rects, 28);
        if (!hit) {
          // Tapping empty desk area pans smoothly
          activeModeRef.current = 'pan';
          panStartX.value = panX.value;
          panStartY.value = panY.value;
          return;
        }

        activePageRectRef.current = hit.rect;
        if (hit.rect.pageIndex !== currentPageIndex) {
          onActivePageChange(hit.rect.pageIndex);
        }

        const pageId = hit.rect.pageId;
        const localPt = { x: hit.localX, y: hit.localY };

        // LASSO TOOL: check if grabbing resize handle or inside existing selection bbox
        if (action === 'lasso') {
          const curSel = lassoSelRef.current;
          if (curSel && curSel.pageId === pageId) {
            const pStrokes = strokesMapRef.current[pageId] ?? [];
            const pObjects = objectsMapRef.current[pageId] ?? [];
            const box = computeSelectionBBox(pStrokes, pObjects, curSel.strokeIds, curSel.objectIds);
            if (box) {
              // Bottom-right resize handle hit test (24pt radius)
              const distResize = Math.hypot(localPt.x - box.maxX, localPt.y - box.maxY);
              if (distResize <= 24) {
                activeModeRef.current = 'lasso_resize';
                lassoDragStartRef.current = {
                  localX: localPt.x,
                  localY: localPt.y,
                  beforeStrokes: pStrokes,
                  beforeObjects: pObjects,
                  originX: box.minX,
                  originY: box.minY,
                  startDiag: Math.max(Math.hypot(box.maxX - box.minX, box.maxY - box.minY), 20),
                };
                return;
              }
              // Inside selection box -> drag to move!
              if (
                localPt.x >= box.minX - 8 &&
                localPt.x <= box.maxX + 8 &&
                localPt.y >= box.minY - 8 &&
                localPt.y <= box.maxY + 8
              ) {
                activeModeRef.current = 'lasso_move';
                lassoDragStartRef.current = {
                  localX: localPt.x,
                  localY: localPt.y,
                  beforeStrokes: pStrokes,
                  beforeObjects: pObjects,
                  originX: box.minX,
                  originY: box.minY,
                  startDiag: 1,
                };
                return;
              }
            }
          }

          // Start a fresh freeform lasso loop
          onSelectLasso(null);
          activeModeRef.current = 'lasso_draw';
          lassoPointsRef.current = [localPt];
          liveLassoSvg.value = `M ${(hit.rect.x + localPt.x).toFixed(1)} ${(hit.rect.y + localPt.y).toFixed(1)}`;
          return;
        }

        // ERASER TOOL
        if (action === 'erase') {
          activeModeRef.current = 'erase';
          const curr = strokesMapRef.current[pageId] ?? [];
          eraseBeforeRef.current = curr;
          eraseCurrentRef.current = curr;
          lastEraseLocalRef.current = localPt;
          eraserWorldX.value = hit.rect.x + localPt.x;
          eraserWorldY.value = hit.rect.y + localPt.y;
          eraserVisible.value = true;
          return;
        }

        // INK DRAWING TOOL
        activeModeRef.current = 'draw';
        wasHeldSnappedRef.current = false;
        strokeStartTimeRef.current = Date.now();
        lastPressureRef.current = 0.55;
        holdAnchorPtRef.current = localPt;
        activePointsRef.current = [
          { x: localPt.x, y: localPt.y, pressure: 0.55, tilt: 0, t: 0 },
        ];
        updateLivePathWorld(activePointsRef.current, hit.rect);
      },
      [
        onCanvasTapOutside,
        hasDetectedStylus,
        onStylusDetected,
        tool,
        stylusOnlyMode,
        autoDetectStylus,
        panStartX,
        panStartY,
        panX,
        panY,
        screenToWorld,
        currentPageIndex,
        onActivePageChange,
        onSelectLasso,
        liveLassoSvg,
        eraserWorldX,
        eraserWorldY,
        eraserVisible,
        updateLivePathWorld,
      ],
    );

    const handleSingleUpdate = useCallback(
      (sx: number, sy: number, tx: number, ty: number) => {
        const mode = activeModeRef.current;
        if (mode === 'ignore') return;

        if (mode === 'pan') {
          const nextX = panStartX.value + tx;
          const nextY = panStartY.value + ty;
          panX.value = nextX;
          panY.value = nextY;
          checkOverscrollPull(nextX, nextY, userZoom.value, false);
          return;
        }

        const rect = activePageRectRef.current;
        if (!rect) return;
        const worldPt = screenToWorld(sx, sy);
        const localPt = {
          x: Math.max(0, Math.min(rect.width, worldPt.x - rect.x)),
          y: Math.max(0, Math.min(rect.height, worldPt.y - rect.y)),
        };

        if (mode === 'lasso_draw') {
          const pts = lassoPointsRef.current;
          const prev = pts[pts.length - 1];
          if (!prev || Math.hypot(localPt.x - prev.x, localPt.y - prev.y) >= 3) {
            pts.push(localPt);
            liveLassoSvg.value = `${liveLassoSvg.value} L ${(rect.x + localPt.x).toFixed(1)} ${(rect.y + localPt.y).toFixed(1)}`;
          }
          return;
        }

        if (mode === 'lasso_move' && lassoDragStartRef.current && lassoSelRef.current) {
          const drag = lassoDragStartRef.current;
          const dx = localPt.x - drag.localX;
          const dy = localPt.y - drag.localY;
          const { strokes: movedS, objects: movedO } = translateSelection(
            drag.beforeStrokes,
            drag.beforeObjects,
            lassoSelRef.current.strokeIds,
            lassoSelRef.current.objectIds,
            dx,
            dy,
          );
          onPreviewPageState(rect.pageId, movedS, movedO);
          return;
        }

        if (mode === 'lasso_resize' && lassoDragStartRef.current && lassoSelRef.current) {
          const drag = lassoDragStartRef.current;
          const currDiag = Math.hypot(localPt.x - drag.originX, localPt.y - drag.originY);
          const scaleFactor = currDiag / drag.startDiag;
          const { strokes: scaledS, objects: scaledO } = scaleSelection(
            drag.beforeStrokes,
            drag.beforeObjects,
            lassoSelRef.current.strokeIds,
            lassoSelRef.current.objectIds,
            drag.originX,
            drag.originY,
            scaleFactor,
          );
          onPreviewPageState(rect.pageId, scaledS, scaledO);
          return;
        }

        if (mode === 'erase') {
          eraserWorldX.value = rect.x + localPt.x;
          eraserWorldY.value = rect.y + localPt.y;
          const prev = lastEraseLocalRef.current ?? localPt;
          lastEraseLocalRef.current = localPt;

          if (tool === 'eraser_stroke') {
            const res = applyStrokeEraser(eraseCurrentRef.current, prev, localPt, {
              radius: eraserRadius,
              highlighterOnly: eraserHighlighterOnly,
            });
            if (res.changed) {
              eraseCurrentRef.current = res.remaining;
              onLiveErasePreview(rect.pageId, res.remaining);
            }
          } else {
            const res = applyPrecisionEraser(
              eraseCurrentRef.current,
              prev,
              localPt,
              { radius: eraserRadius, highlighterOnly: eraserHighlighterOnly },
              () => createId('stk'),
            );
            if (res.changed) {
              eraseCurrentRef.current = res.nextStrokes;
              onLiveErasePreview(rect.pageId, res.nextStrokes);
            }
          }
          return;
        }

        // INK DRAWING
        if (wasHeldSnappedRef.current) {
          // Once snapped into a line while still holding, allow adjusting endpoint cleanly!
          const pts = activePointsRef.current;
          if (pts.length >= 2) {
            const first = pts[0]!;
            const adjusted = snapToStraightLine([
              first,
              { x: localPt.x, y: localPt.y, pressure: first.pressure, tilt: 0, t: Date.now() - strokeStartTimeRef.current },
            ]);
            activePointsRef.current = adjusted;
            updateLivePathWorld(adjusted, rect);
          }
          return;
        }

        const pts = activePointsRef.current;
        const prev = pts[pts.length - 1] ?? null;
        // Fine 0.35pt capture resolution preserves small tight handwriting without trimming!
        if (prev && Math.hypot(localPt.x - prev.x, localPt.y - prev.y) < 0.35) {
          return;
        }

        const dt = Date.now() - strokeStartTimeRef.current;
        const pressure = simulatePressureFromVelocity(
          prev,
          { x: localPt.x, y: localPt.y, t: dt },
          lastPressureRef.current,
        );
        lastPressureRef.current = pressure;
        pts.push({ x: localPt.x, y: localPt.y, pressure, tilt: 0, t: dt });
        updateLivePathWorld(pts, rect);

        // Reset Hold-to-Smooth stillness timer whenever pen moves > 4pt
        if (
          !holdAnchorPtRef.current ||
          Math.hypot(localPt.x - holdAnchorPtRef.current.x, localPt.y - holdAnchorPtRef.current.y) >
            4
        ) {
          holdAnchorPtRef.current = localPt;
          scheduleHoldToSnap();
        }
      },
      [
        panStartX,
        panStartY,
        panX,
        panY,
        userZoom,
        checkOverscrollPull,
        screenToWorld,
        liveLassoSvg,
        onPreviewPageState,
        eraserWorldX,
        eraserWorldY,
        tool,
        eraserRadius,
        eraserHighlighterOnly,
        onLiveErasePreview,
        updateLivePathWorld,
        scheduleHoldToSnap,
      ],
    );

    const handleSingleEnd = useCallback(() => {
      clearHoldTimer();
      const mode = activeModeRef.current;
      activeModeRef.current = 'ignore';
      const rect = activePageRectRef.current;

      if (mode === 'pan') {
        checkOverscrollPull(panX.value, panY.value, userZoom.value, true);
        syncCameraSnapshotJS(userZoom.value, panX.value, panY.value);
        return;
      }

      if (mode === 'lasso_draw') {
        const polygon = lassoPointsRef.current;
        lassoPointsRef.current = [];
        liveLassoSvg.value = '';
        if (!rect || polygon.length < 3) return;
        const pStrokes = strokesMapRef.current[rect.pageId] ?? [];
        const pObjects = objectsMapRef.current[rect.pageId] ?? [];
        const found = findLassoSelection(polygon, pStrokes, pObjects);
        if (found.strokeIds.length > 0 || found.objectIds.length > 0) {
          void hapticSelection();
          onSelectLasso({
            pageId: rect.pageId,
            strokeIds: found.strokeIds,
            objectIds: found.objectIds,
          });
        } else {
          onSelectLasso(null);
        }
        return;
      }

      if ((mode === 'lasso_move' || mode === 'lasso_resize') && lassoDragStartRef.current && rect) {
        const drag = lassoDragStartRef.current;
        lassoDragStartRef.current = null;
        const afterS = strokesMapRef.current[rect.pageId] ?? [];
        const afterO = objectsMapRef.current[rect.pageId] ?? [];
        if (afterS !== drag.beforeStrokes || afterO !== drag.beforeObjects) {
          onCommitPageState(
            rect.pageId,
            drag.beforeStrokes,
            drag.beforeObjects,
            afterS,
            afterO,
            mode === 'lasso_move' ? 'Move Selection' : 'Resize Selection',
          );
        }
        return;
      }

      if (mode === 'erase' && rect) {
        eraserVisible.value = false;
        lastEraseLocalRef.current = null;
        const before = eraseBeforeRef.current;
        const after = eraseCurrentRef.current;
        eraseBeforeRef.current = null;
        if (before && before !== after) {
          onCommitEraseBatch(rect.pageId, before, after);
        }
        return;
      }

      if (mode === 'draw' && rect) {
        const rawPoints = activePointsRef.current;
        const wasSnapped = wasHeldSnappedRef.current;
        activePointsRef.current = [];
        wasHeldSnappedRef.current = false;
        liveSvgPath.value = '';

        if (rawPoints.length === 0 || !isPenTool(tool)) return;

        // Check Scribble-to-Erase ("scramble over text/writing to remove it")
        if (scribbleToEraseEnabled && tool !== 'highlighter' && !wasSnapped) {
          const existing = strokesMapRef.current[rect.pageId] ?? [];
          const scribble = detectScribbleToErase(rawPoints, existing);
          if (scribble.isScribble && scribble.erasedStrokeIds.length > 0) {
            void hapticImpact('medium');
            onScribbleErase(rect.pageId, scribble.erasedStrokeIds);
            return;
          }
        }

        const penTool: PenToolType = tool;
        const profile = TOOL_DEFAULTS[penTool];
        let processedPoints: StrokePoint[];
        let isStraight = false;

        if (wasSnapped) {
          processedPoints = rawPoints;
        } else if (penTool === 'highlighter' && highlighterStraightAssist && rawPoints.length >= 2) {
          processedPoints = snapToStraightLine(rawPoints);
          isStraight = true;
        } else if (strokeSmoothingEnabled) {
          // Gentle corner-preserving smoothing + ultra-fine 0.12pt simplification (never trims writing!)
          const smoothed = smoothStrokePoints(rawPoints, profile.smoothingStrength);
          processedPoints = simplifyPoints(smoothed, 0.12);
        } else {
          // Smoothing OFF: keep exact raw handwriting points untouched
          processedPoints = rawPoints.slice();
        }

        onCommitStroke(rect.pageId, {
          id: createId('stk'),
          tool: penTool,
          color,
          width: strokeWidth,
          opacity: profile.opacity,
          blendMode: profile.blendMode,
          points: processedPoints,
          bbox: computeStrokeBBox(processedPoints, strokeWidth * 1.5),
          createdAt: strokeStartTimeRef.current || Date.now(),
          isStraight,
        });
      }
    }, [
      clearHoldTimer,
      checkOverscrollPull,
      panX,
      panY,
      userZoom,
      syncCameraSnapshotJS,
      liveLassoSvg,
      onSelectLasso,
      onCommitPageState,
      eraserVisible,
      onCommitEraseBatch,
      liveSvgPath,
      tool,
      scribbleToEraseEnabled,
      onScribbleErase,
      highlighterStraightAssist,
      strokeSmoothingEnabled,
      onCommitStroke,
      color,
      strokeWidth,
    ]);

    const composedGesture = useMemo(() => {
      const singlePointer = Gesture.Pan()
        .minPointers(1)
        .maxPointers(1)
        .minDistance(0)
        .onBegin((e) => {
          'worklet';
          runOnJS(handleSingleBegin)(e.x, e.y, e.pointerType);
        })
        .onUpdate((e) => {
          'worklet';
          runOnJS(handleSingleUpdate)(e.x, e.y, e.translationX, e.translationY);
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(handleSingleEnd)();
        });

      // Unified 2-finger pinch + focal-point zoom + simultaneous 2-finger pan!
      const pinchZoom = Gesture.Pinch()
        .onBegin((e) => {
          'worklet';
          pinchStartZoom.value = userZoom.value;
          pinchStartPanX.value = panX.value;
          pinchStartPanY.value = panY.value;
          pinchStartFocalX.value = e.focalX;
          pinchStartFocalY.value = e.focalY;
        })
        .onUpdate((e) => {
          'worklet';
          const updated = computePinchCameraUpdate({
            startZoom: pinchStartZoom.value,
            startPanX: pinchStartPanX.value,
            startPanY: pinchStartPanY.value,
            startFocalX: pinchStartFocalX.value,
            startFocalY: pinchStartFocalY.value,
            currFocalX: e.focalX,
            currFocalY: e.focalY,
            pinchScale: e.scale,
            fitScale: fitScaleSV.value,
            minZoom: MIN_ZOOM,
            maxZoom: MAX_ZOOM,
          });
          userZoom.value = updated.zoom;
          panX.value = updated.panX;
          panY.value = updated.panY;
        })
        .onEnd(() => {
          'worklet';
          runOnJS(checkOverscrollPull)(panX.value, panY.value, userZoom.value, true);
          runOnJS(syncCameraSnapshotJS)(userZoom.value, panX.value, panY.value);
        });

      const twoFingerUndoTap = Gesture.Tap()
        .minPointers(2)
        .numberOfTaps(1)
        .maxDuration(260)
        .onEnd((_e, success) => {
          'worklet';
          if (success) runOnJS(onUndoShortcut)();
        });

      const threeFingerSwipeUndo = Gesture.Fling()
        .numberOfPointers(3)
        .direction(Directions.LEFT)
        .onEnd((_e, success) => {
          'worklet';
          if (success) runOnJS(onUndoShortcut)();
        });

      const threeFingerSwipeRedo = Gesture.Fling()
        .numberOfPointers(3)
        .direction(Directions.RIGHT)
        .onEnd((_e, success) => {
          'worklet';
          if (success) runOnJS(onRedoShortcut)();
        });

      const shortcuts = Gesture.Race(threeFingerSwipeUndo, threeFingerSwipeRedo, twoFingerUndoTap);
      return Gesture.Simultaneous(shortcuts, pinchZoom, singlePointer);
    }, [
      handleSingleBegin,
      handleSingleUpdate,
      handleSingleEnd,
      pinchStartZoom,
      pinchStartPanX,
      pinchStartPanY,
      pinchStartFocalX,
      pinchStartFocalY,
      userZoom,
      panX,
      panY,
      fitScaleSV,
      checkOverscrollPull,
      syncCameraSnapshotJS,
      onUndoShortcut,
      onRedoShortcut,
    ]);

    const onLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setViewport({ width, height });
    };

    const activeProfile = isPenTool(tool) ? TOOL_DEFAULTS[tool] : null;
    const eraserOpacity = useDerivedValue(() => (eraserVisible.value ? 1 : 0));

    // Virtualize: only mount Skia layers for pages near the visible viewport
    const visibleRects = useMemo(() => {
      if (viewMode === 'single' || viewport.width <= 0) return worldLayout.rects;
      const totalScale = baseFit.scale * cameraSnapshot.zoom;
      const viewMinX = -cameraSnapshot.panX / (totalScale || 1) - 400;
      const viewMaxX = (viewport.width - cameraSnapshot.panX) / (totalScale || 1) + 400;
      const viewMinY = -cameraSnapshot.panY / (totalScale || 1) - 500;
      const viewMaxY = (viewport.height - cameraSnapshot.panY) / (totalScale || 1) + 500;

      const filtered = worldLayout.rects.filter(
        (r) =>
          r.x + r.width >= viewMinX &&
          r.x <= viewMaxX &&
          r.y + r.height >= viewMinY &&
          r.y <= viewMaxY,
      );
      return filtered.length > 0 ? filtered : worldLayout.rects.slice(0, 2);
    }, [viewMode, viewport, worldLayout.rects, baseFit.scale, cameraSnapshot]);

    // Render crisp table cell text labels aligned over tables in screen space
    const tableOverlays = useMemo(() => {
      if (viewport.width <= 0) return [];
      const totalScale = baseFit.scale * cameraSnapshot.zoom;
      const items: {
        key: string;
        left: number;
        top: number;
        width: number;
        height: number;
        payload: TableObjectPayload;
        textColor: string;
      }[] = [];

      for (const rect of visibleRects) {
        const pageMeta = pages[rect.pageIndex];
        if (!pageMeta) continue;
        const paper = PAPER_PALETTES[pageMeta.background] ?? PAPER_PALETTES.white;
        const objs = objectsByPageId[rect.pageId] ?? [];
        for (const obj of objs) {
          if (obj.type !== 'table') continue;
          const payload = obj.payload as unknown as TableObjectPayload;
          const hasText = payload.cells?.some((row) => row.some((c) => c.trim().length > 0));
          if (!hasText) continue;
          items.push({
            key: `${rect.pageId}_${obj.id}`,
            left: cameraSnapshot.panX + (rect.x + obj.transform.x) * totalScale,
            top: cameraSnapshot.panY + (rect.y + obj.transform.y) * totalScale,
            width: obj.transform.width * totalScale,
            height: obj.transform.height * totalScale,
            payload,
            textColor: paper.defaultInk,
          });
        }
      }
      return items;
    }, [viewport.width, baseFit.scale, cameraSnapshot, visibleRects, pages, objectsByPageId]);

    return (
      <View
        style={[styles.container, { backgroundColor: canvasBgColor }]}
        onLayout={onLayout}
        testID="editor-canvas"
      >
        <GestureDetector gesture={composedGesture}>
          <Canvas style={styles.canvas}>
            <Group transform={cameraTransform}>
              {visibleRects.map((rect) => {
                const pageMeta = pages[rect.pageIndex];
                if (!pageMeta) return null;
                return (
                  <SkiaSinglePageLayer
                    key={pageMeta.id}
                    page={pageMeta}
                    rect={rect}
                    strokes={strokesByPageId[pageMeta.id] ?? []}
                    objects={objectsByPageId[pageMeta.id] ?? []}
                  />
                );
              })}

              {/* Layer 2: Live in-progress stroke on UI thread */}
              {activeProfile ? (
                <Path
                  path={activeSkPath}
                  style="stroke"
                  color={color}
                  opacity={activeProfile.opacity}
                  strokeWidth={strokeWidth}
                  strokeCap={tool === 'highlighter' ? 'square' : 'round'}
                  strokeJoin="round"
                  blendMode={activeProfile.blendMode === 'multiply' ? 'multiply' : 'srcOver'}
                />
              ) : null}

              {/* Layer 3: Live freeform Lasso path */}
              <Path
                path={activeLassoSkPath}
                style="stroke"
                color="#E2556E"
                strokeWidth={2}
                strokeCap="round"
                strokeJoin="round"
              >
                <DashPathEffect intervals={[6, 5]} />
              </Path>

              {/* Layer 4: Selected Lasso bounding box + bottom-right resize handle */}
              {selectionWorldInfo ? (
                <Group>
                  <Rect
                    x={selectionWorldInfo.worldBBox.minX}
                    y={selectionWorldInfo.worldBBox.minY}
                    width={selectionWorldInfo.worldBBox.maxX - selectionWorldInfo.worldBBox.minX}
                    height={selectionWorldInfo.worldBBox.maxY - selectionWorldInfo.worldBBox.minY}
                    color="rgba(226, 85, 110, 0.06)"
                    style="fill"
                  />
                  <Rect
                    x={selectionWorldInfo.worldBBox.minX}
                    y={selectionWorldInfo.worldBBox.minY}
                    width={selectionWorldInfo.worldBBox.maxX - selectionWorldInfo.worldBBox.minX}
                    height={selectionWorldInfo.worldBBox.maxY - selectionWorldInfo.worldBBox.minY}
                    color="#E2556E"
                    style="stroke"
                    strokeWidth={1.6}
                  >
                    <DashPathEffect intervals={[6, 4]} />
                  </Rect>
                  <Circle
                    cx={selectionWorldInfo.worldBBox.maxX}
                    cy={selectionWorldInfo.worldBBox.maxY}
                    r={9}
                    color="#FFFFFF"
                    style="fill"
                  />
                  <Circle
                    cx={selectionWorldInfo.worldBBox.maxX}
                    cy={selectionWorldInfo.worldBBox.maxY}
                    r={9}
                    color="#E2556E"
                    style="stroke"
                    strokeWidth={2.2}
                  />
                </Group>
              ) : null}

              {/* Layer 5: Eraser cursor reticle */}
              <Circle
                cx={eraserWorldX}
                cy={eraserWorldY}
                r={eraserRadius}
                style="stroke"
                strokeWidth={1.5}
                color="#E2556E"
                opacity={eraserOpacity}
              />
            </Group>
          </Canvas>
        </GestureDetector>

        {/* Pointer-transparent Table Cell Text Overlay */}
        {tableOverlays.map((tbl) => (
          <View
            key={tbl.key}
            pointerEvents="none"
            style={[
              styles.tableTextBox,
              { left: tbl.left, top: tbl.top, width: tbl.width, height: tbl.height },
            ]}
          >
            {tbl.payload.cells.map((row, rIdx) => (
              <View key={rIdx} style={styles.tableTextRow}>
                {row.map((cell, cIdx) => (
                  <View key={cIdx} style={styles.tableTextCell}>
                    <Text
                      numberOfLines={2}
                      style={{
                        color: tbl.textColor,
                        fontSize: Math.max(9, Math.min(14, tbl.height / (tbl.payload.rows * 2.5))),
                        fontWeight:
                          tbl.payload.headerRow && rIdx === 0
                            ? typography.weight.semibold
                            : typography.weight.regular,
                      }}
                    >
                      {cell}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}

        {/* Pull-to-add-page visual affordance */}
        {pullAddReady ? (
          <View pointerEvents="none" style={styles.pullBadgeWrap}>
            <Pressable style={styles.pullBadge}>
              <Plus size={16} color="#FFFFFF" />
              <Text style={styles.pullBadgeText}>
                Release to add Page {pages.length + 1}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  canvas: {
    flex: 1,
  },
  tableTextBox: {
    position: 'absolute',
    overflow: 'hidden',
  },
  tableTextRow: {
    flex: 1,
    flexDirection: 'row',
  },
  tableTextCell: {
    flex: 1,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  pullBadgeWrap: {
    position: 'absolute',
    bottom: 72,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pullBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: '#E2556E',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  pullBadgeText: {
    color: '#FFFFFF',
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
});
