/**
 * Multi-page GPU Skia drawing viewport for "I Love Notes" (iOS & Android).
 *
 * Architecture:
 * - True focal-point pinch-to-zoom (`computePinchCameraUpdate`) locked strictly to 2 fingers.
 * - Dedicated 2-finger & 1-finger inertial scrolling (`withDecay`) with safe bounds clamping.
 * - 3+-finger guard: touching with >2 fingers freezes camera transforms instead of glitching.
 * - Bulletproof Pull-to-Add-Page: only triggers when intentionally pulling past the LAST page.
 * - Live 60/120fps UI-thread Lasso Move & Resize preview via Reanimated `<Group transform>`.
 * - Hold-to-Snap shapes (line, ellipse/circle, rectangle, triangle) without distorting text.
 * - Direct tap-to-select Images & Tables (even while using the Pen tool!) + cropped/rotated Skia images.
 */

import { panFromThumb, scrollThumb } from '../gestures/scrollGeometry';
import { pageHintInset, pageHintLayout, pageHintOffset } from '../../ui/responsive/pageHint';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddPageFooter } from '../../ui/components/AddPageFooter';
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import {
  BlurMask,
  Canvas,
  Circle,
  ColorMatrix,
  DashPathEffect,
  LinearGradient,
  Group,
  Image as SkiaImage,
  Path,
  Picture,
  Rect,
  RoundedRect,
  Shadow,
  Skia,
  useImage,
  type Transforms3d,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector, State } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useAnimatedReaction,
  cancelAnimation,
  runOnJS,
  useDerivedValue,
  useSharedValue,
  makeMutable,
  withDecay,
  withTiming,
  Easing,
  type DerivedValue,
} from 'react-native-reanimated';
import { bufferedPages, pageEnds, visiblePageRange } from '../gestures/pageWindow';
import { dashIntervals, gradientEndpoints, RAINBOW_SPECTRUM_HEX } from '../ink/inkStyles';
import { createId } from '../../data/models/id';
import type {
  BoundingBox,
  CanvasObject,
  ImageObjectPayload,
  InkEffectId,
  PageMetadata,
  PenToolType,
  Stroke,
  StrokePoint,
  TableObjectPayload,
  ToolType,
  ViewMode,
} from '../../data/models/types';
import type { ActiveLassoState, ActiveObjectSelection } from '../../features/editor/editorStore';
import { radii, typography } from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';
import {
  clampPanToBounds,
  computeCameraBounds,
  constrainPageX,
  computeMultiPageLayout,
  pageFitScale,
  computePinchCameraUpdate,
  findPageAtWorldPoint,
  shouldTriggerPullAddPage,
  type MultiPageWorldLayout,
  type PageWorldRect,
} from '../gestures/cameraMath';
import {
  isPanPointer,
  classifyPointerType,
  decidePointerAction,
  isPenTool,
} from '../gestures/palmRejection';
import {
  hitTestRulerEdge,
  projectPointOntoRulerEdge,
  type RulerState,
} from '../gestures/rulerMath';
import { createEraserSweep } from '../ink/eraserSweep';
import {
  computeSelectionBBox,
  findLassoSelection,
  scaleSelection,
  translateSelection,
} from '../ink/lasso';
import { useLaserTrails } from './useLaserTrails';
import { boxLasso, resizeHeldShape, type HeldShape, type LassoMode } from '../ink/toolOptions';
import { detectScribbleToErase, type ScribbleMode } from '../ink/scribbleDetector';
import {
  buildVariableWidthOutline,
  outlineToSvgPath,
  buildRawCenterlineSvgPath,
  buildSmoothCenterlineSvgPath,
  computeStrokeBBox,
  simulatePressureFromVelocity,
  smoothOrSnapHeldStroke,
  snapToStraightLine,
  appendInkPoint,
  TOOL_DEFAULTS,
  type HoldSnapKind,
  type Point2D,
} from '../ink/smoothing';
import { createPreviewFrame } from '../ink/previewFrame';
import { createStrokePreview } from '../ink/strokePreview';
import { buildPaperPicture, buildStrokesPicture } from './skiaDrawing';
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from './smartDarkMode';
import { objectAtPoint } from '../gestures/objectTap';
import { StickerSkiaNode } from './StickerSkiaNode';

export interface SkiaCameraState {
  zoom: number;
  panX: number;
  panY: number;
  fitScale: number;
}

export interface SkiaPageCanvasHandle {
  resetZoom: () => void;
  zoomBy: (factor: number) => void;
  setZoom: (zoom: number) => void;
  scrollToPage: (index: number) => void;
}

export interface SkiaPageCanvasProps {
  hideAddPage?: boolean;
  hostPageId?: string;
  onInkPreview?: (page?:string,points?:StrokePoint[],tool?:Stroke['tool'],color?:string,width?:number)=>void;
  pages: PageMetadata[];
  currentPageIndex: number;
  viewMode: ViewMode;
  strokesByPageId: Record<string, Stroke[]>;
  objectsByPageId: Record<string, CanvasObject[]>;
  tool: ToolType;
  color: string;
  strokeWidth: number;
  inkEffect: InkEffectId;
  eraserRadius: number;
  eraserHighlighterOnly: boolean;
  strokeSmoothingEnabled: boolean;
  stabilizerLevel: number;
  holdToSmoothEnabled: boolean;
  holdToSnapDelayMs: number;
  scribbleMode: ScribbleMode;
  scribbleRadius: number;
  lassoMode: LassoMode;
  laserWidth: number;
  laserFadeAfterLift: boolean;
  laserColor: string;
  laserDurationMs: number;
  rulerState: RulerState;
  scribbleToEraseEnabled: boolean;
  highlighterStraightAssist: boolean;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  lassoSelection: ActiveLassoState | null;
  selectedObject: ActiveObjectSelection | null;
  onSelectLasso: (sel: ActiveLassoState | null) => void;
  onSelectObject: (sel: ActiveObjectSelection | null) => void;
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
  onPrefetchPages: (first: number, last: number) => void;
  onPullAddPage: () => void;
  onCanvasTapOutside?: () => void;
  onUndoShortcut: () => void;
  onRedoShortcut: () => void;
  onStylusDetected?: () => void;
  onHoldSnapFeedback?: (kind: HoldSnapKind) => void;
  onZoomChange?: (zoomPercent: number) => void;
  onCameraChange?: (
    camera: SkiaCameraState,
    worldLayout: MultiPageWorldLayout,
    viewport: { width: number; height: number },
  ) => void;
  canvasBgColor: string;
  controlsBottom?: number;
  hintColor?: string;
  hintBackground?: string;
  smartDarkMode?: boolean;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.5;
// Identical, monotonic timing keeps page translation and scale in sync.
const CAMERA_TIMING = { duration: 220, easing: Easing.out(Easing.cubic) };
const STATE_CANCELLED = State.CANCELLED;

function nowWorkletMs(): number {
  'worklet';
  return Date.now();
}

const SMART_DARK_INVERT_MATRIX = [
  -0.92, 0, 0, 0, 0.94,
  0, -0.92, 0, 0, 0.94,
  0, 0, -0.92, 0, 0.96,
  0, 0, 0, 1, 0,
];

function usePageImage(uri:string|null) {
  const embedded=uri?.startsWith('data:image/');
  const file=useImage(embedded?null:uri);
  return useMemo(()=>{
    if(!embedded || !uri)return file;
    try {
      return Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(uri.slice(uri.indexOf(',')+1)));
    } catch {return null}
  },[embedded,uri,file]);
}

function SkiaPdfBackdropImage({
  uri,
  rect,
  smartDarkMode,
}: {
  uri: string;
  rect: PageWorldRect;
  smartDarkMode: boolean;
}) {
  const img = usePageImage(uri);
  if (!img) return null;
  return (
    <SkiaImage
      image={img}
      x={rect.x}
      y={rect.y}
      width={rect.width}
      height={rect.height}
      fit="fill"
    >
      {smartDarkMode ? <ColorMatrix matrix={SMART_DARK_INVERT_MATRIX} /> : null}
    </SkiaImage>
  );
}

function SkiaPageImageItem({ obj, rect }: { obj: CanvasObject; rect: PageWorldRect }) {
  const payload = obj.payload as unknown as ImageObjectPayload;
  const img = usePageImage(payload?.uri ?? null);
  if (!img) return null;

  const destX = rect.x + obj.transform.x;
  const destY = rect.y + obj.transform.y;
  const destW = obj.transform.width;
  const destH = obj.transform.height;
  const rotDeg = payload?.rotation ?? 0;
  const crop = payload?.crop;

  const cx = destX + destW * 0.5;
  const cy = destY + destH * 0.5;

  const fullW = crop ? destW / Math.max(crop.width, 0.05) : destW;
  const fullH = crop ? destH / Math.max(crop.height, 0.05) : destH;
  const imgX = crop ? destX - crop.x * fullW : destX;
  const imgY = crop ? destY - crop.y * fullH : destY;

  return (
    <Group
      origin={{ x: cx, y: cy }}
      transform={rotDeg !== 0 ? [{ rotate: (rotDeg * Math.PI) / 180 }] : undefined}
    >
      <Group clip={Skia.XYWHRect(destX, destY, destW, destH)}>
        <SkiaImage image={img} x={imgX} y={imgY} width={fullW} height={fullH} fit="fill" />
      </Group>
    </Group>
  );
}

const SkiaSinglePageLayer = React.memo(function SkiaSinglePageLayer({
  page,
  rect,
  strokes,
  objects,
  selectedStrokeIds,
  selectedObjectIds,
  lassoPreviewTransform,
  smartDarkMode,
}: {
  page: PageMetadata;
  rect: PageWorldRect;
  strokes: Stroke[];
  objects: CanvasObject[];
  selectedStrokeIds: Set<string> | null;
  selectedObjectIds: Set<string> | null;
  lassoPreviewTransform: DerivedValue<Transforms3d>;
  smartDarkMode: boolean;
}) {
  const unselectedStrokes = useMemo(() => {
    if (!selectedStrokeIds || selectedStrokeIds.size === 0) return strokes;
    return strokes.filter((s) => !selectedStrokeIds.has(s.id));
  }, [strokes, selectedStrokeIds]);

  const selectedStrokes = useMemo(() => {
    if (!selectedStrokeIds || selectedStrokeIds.size === 0) return [];
    return strokes.filter((s) => selectedStrokeIds.has(s.id));
  }, [strokes, selectedStrokeIds]);

  const unselectedObjects = useMemo(() => {
    if (!selectedObjectIds || selectedObjectIds.size === 0) return objects;
    return objects.filter((o) => !selectedObjectIds.has(o.id));
  }, [objects, selectedObjectIds]);

  const selectedObjects = useMemo(() => {
    if (!selectedObjectIds || selectedObjectIds.size === 0) return [];
    return objects.filter((o) => selectedObjectIds.has(o.id));
  }, [objects, selectedObjectIds]);

  const paperPicture = useMemo(
    () => buildPaperPicture(page, unselectedObjects, smartDarkMode),
    [page, unselectedObjects, smartDarkMode],
  );
  const unselectedStrokesPicture = useMemo(
    () => buildStrokesPicture(page, unselectedStrokes, smartDarkMode),
    [page, unselectedStrokes, smartDarkMode],
  );
  const selectedStrokesPicture = useMemo(
    () =>
      selectedStrokes.length > 0
        ? buildStrokesPicture(page, selectedStrokes, smartDarkMode)
        : null,
    [page, selectedStrokes, smartDarkMode],
  );

  const unselectedImages = useMemo(
    () => unselectedObjects.filter((o) => o.type === 'image'),
    [unselectedObjects],
  );
  const selectedImages = useMemo(
    () => selectedObjects.filter((o) => o.type === 'image'),
    [selectedObjects],
  );
  const unselectedStickers = useMemo(
    () => unselectedObjects.filter((o) => o.type === 'sticker'),
    [unselectedObjects],
  );
  const selectedStickers = useMemo(
    () => selectedObjects.filter((o) => o.type === 'sticker'),
    [selectedObjects],
  );

  return (
    <Group>
      {/* Realistic soft stationery elevation shadow */}
      <RoundedRect
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        r={3}
        color="#FFFFFF"
      >
        <Shadow dx={0} dy={6} blur={18} color="rgba(26, 27, 32, 0.14)" />
        <Shadow dx={0} dy={1} blur={3} color="rgba(26, 27, 32, 0.08)" />
      </RoundedRect>

      <Group transform={[{ translateX: rect.x }, { translateY: rect.y }]}>
        <Picture picture={paperPicture} />
      </Group>

      {/* Imported PDF page backdrop (when page originates from a PDF) */}
      {page.pdfImagePath ? (
        <SkiaPdfBackdropImage
          key={page.pdfImagePath}
          uri={page.pdfImagePath}
          rect={rect}
          smartDarkMode={smartDarkMode}
        />
      ) : null}

      {/* Unselected images & vector stickers under ink */}
      {unselectedImages.map((obj) => (
        <SkiaPageImageItem key={obj.id} obj={obj} rect={rect} />
      ))}
      {unselectedStickers.map((obj) => (
        <StickerSkiaNode key={obj.id} obj={obj} rect={rect} />
      ))}

      {/* Unselected committed strokes */}
      <Group transform={[{ translateX: rect.x }, { translateY: rect.y }]}>
        <Picture picture={unselectedStrokesPicture} />
      </Group>

      {/* Selected strokes, images & stickers inside live UI-thread Lasso preview Group! */}
      {selectedImages.length > 0 || selectedStickers.length > 0 || selectedStrokesPicture ? (
        <Group transform={lassoPreviewTransform}>
          {selectedImages.map((obj) => (
            <SkiaPageImageItem key={obj.id} obj={obj} rect={rect} />
          ))}
          {selectedStickers.map((obj) => (
            <StickerSkiaNode key={obj.id} obj={obj} rect={rect} />
          ))}
          {selectedStrokesPicture ? (
            <Group transform={[{ translateX: rect.x }, { translateY: rect.y }]}>
              <Picture picture={selectedStrokesPicture} />
            </Group>
          ) : null}
        </Group>
      ) : null}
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
      inkEffect,
      eraserRadius,
      eraserHighlighterOnly,
      strokeSmoothingEnabled,
      stabilizerLevel,
      holdToSmoothEnabled,
      holdToSnapDelayMs,
      laserColor,
      laserDurationMs,
      rulerState,
      scribbleMode,
      scribbleRadius,
      lassoMode,
      laserWidth,
      laserFadeAfterLift,
      scribbleToEraseEnabled,
      highlighterStraightAssist,
      stylusOnlyMode,
      autoDetectStylus,
      lassoSelection,
      selectedObject,
      onSelectLasso,
      onSelectObject,
      onInkPreview,
      onCommitStroke,
      onLiveErasePreview,
      onCommitEraseBatch,
      onScribbleErase,
      onCommitPageState,
      onActivePageChange,
      onPrefetchPages,
      onPullAddPage,
      onCanvasTapOutside,
      onUndoShortcut,
      onStylusDetected,
      onHoldSnapFeedback,
      onZoomChange,
      onCameraChange,
      canvasBgColor,
      controlsBottom = 12,
      hintColor = '#ff8098',
      hintBackground = '#3b222a',
      smartDarkMode = false,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);
    const [pullAddReady, setPullAddReady] = useState(false);
    const [cameraSnapshot, setCameraSnapshot] = useState({ zoom: 1, panX: 0, panY: 0 });

    // If user explicitly switches to Touch + Pen (disabling stylusOnly & autoDetect), clear latched stylus flag!
    const effectiveStylusDetected = !stylusOnlyMode && !autoDetectStylus ? false : hasDetectedStylus;

    const layoutIndex = viewMode === 'single' ? currentPageIndex : 0;
    const worldLayout = useMemo(
      () => computeMultiPageLayout(pages, viewMode, layoutIndex),
      [pages, viewMode, layoutIndex],
    );

    const insets = useSafeAreaInsets();
    const required = pageHintLayout(viewport.width - insets.left - insets.right, controlsBottom).height;
    const activePage = pages[currentPageIndex] ?? pages[0] ?? null;

    const baseFit = { scale: pageFitScale(pages, currentPageIndex, viewMode, viewport) };

    // Camera SharedValues: screen = pan + world * (fitScale * userZoom)
    const userZoom = useSharedValue(1);
    const panX = useSharedValue(0);
    const panY = useSharedValue(0);
    const fitScaleSV = useSharedValue(1);
    const pageWidthSV = useSharedValue(595);
    const totalWidthSV = useSharedValue(595);
    const totalHeightSV = useSharedValue(842);
    const viewportWSV = useSharedValue(390);
    const viewportHSV = useSharedValue(800);
    const modeSV = useSharedValue(viewMode);
    const constrainX = useCallback((x: number, zoom: number) => {
      'worklet';
      return constrainPageX(
        x, viewportWSV.value, totalWidthSV.value, pageWidthSV.value,
        fitScaleSV.value * zoom, modeSV.value,
      );
    }, [viewportWSV, totalWidthSV, pageWidthSV, fitScaleSV, modeSV]);

    // Pinch / Two-finger scroll anchors & unified camera state machine
    const pinchStartZoom = useSharedValue(1);
    const pinchStartPanX = useSharedValue(0);
    const pinchStartPanY = useSharedValue(0);
    const pinchStartFocalX = useSharedValue(0);
    const pinchStartFocalY = useSharedValue(0);
    const pinchAnchoredSV = useSharedValue(false);
    const pinchScaleInitSV = useSharedValue(false);
    const pinchInitScaleSV = useSharedValue(1);
    const pinchStartScaleSV = useSharedValue(1);
    const prevFocalXSV = useSharedValue(0);
    const prevFocalYSV = useSharedValue(0);
    const twoFingerStartPanX = useSharedValue(0);
    const twoFingerStartPanY = useSharedValue(0);
    const panAnchoredSV = useSharedValue(false);
    const panBaseTxSV = useSharedValue(0);
    const panBaseTySV = useSharedValue(0);
    const directPan = useSharedValue(false);
    const panMoved = useSharedValue(false);
    const singlePanStartX = useSharedValue(0);
    const singlePanStartY = useSharedValue(0);
    const wasPinchSV = useSharedValue(false);
    const twoFingerActiveSV = useSharedValue(false);
    const pinchActiveSV = useSharedValue(false);
    const multiTouchEndTimeSV = useSharedValue(0);
    const singleIgnoredSV = useSharedValue(false);
    const singleBeganSV = useSharedValue(false);
    const singleTokenSV = useSharedValue(0);

    // Live UI-thread Lasso preview SharedValues (60/120fps drag & resize!)
    const lassoDx = useSharedValue(0);
    const lassoDy = useSharedValue(0);
    const lassoScale = useSharedValue(1);
    const lassoOriginX = useSharedValue(0);
    const lassoOriginY = useSharedValue(0);
    // Defer resetting lasso preview offset until React commits updated strokes/objects
    // so there is ZERO split-second flash back to the old position on drop.
    const pendingLassoResetRef = useRef(false);

    useLayoutEffect(() => {
      if (pendingLassoResetRef.current) {
        pendingLassoResetRef.current = false;
        lassoDx.value = 0;
        lassoDy.value = 0;
        lassoScale.value = 1;
      }
    }, [strokesByPageId, objectsByPageId, lassoDx, lassoDy, lassoScale]);

    // Mirror layout dimensions to SharedValues for UI-thread worklet bounds
    useLayoutEffect(() => {
      fitScaleSV.value = baseFit.scale;
      totalWidthSV.value = worldLayout.totalWidth;
      totalHeightSV.value = worldLayout.totalHeight;
      viewportWSV.value = viewport.width;
      viewportHSV.value = viewport.height;
      modeSV.value = viewMode;
      pageWidthSV.value = activePage?.width ?? worldLayout.totalWidth;
    }, [
      baseFit.scale,
      worldLayout.totalWidth,
      worldLayout.totalHeight,
      viewport.width,
      viewport.height,
      viewMode,
      fitScaleSV,
      totalWidthSV,
      totalHeightSV,
      viewportWSV,
      viewportHSV,
      modeSV,
      pageWidthSV,
      activePage?.width,
    ]);

    const worldLayoutRef = useRef(worldLayout);
    worldLayoutRef.current = worldLayout;
    const hasInitializedCameraRef = useRef(false);

    const computeCenteredPanForRect = useCallback(
      (rect: PageWorldRect, zoomVal = 1) => {
        const totalScale = baseFit.scale * zoomVal;
        const cx = (viewport.width - rect.width * totalScale) * 0.5 - rect.x * totalScale;
        const cy =
          viewMode === 'vertical'
            ? Math.max(24, (viewport.height - rect.height * totalScale) * 0.5) - rect.y * totalScale
            : (viewport.height - rect.height * totalScale) * 0.5 - rect.y * totalScale;
        return { x: cx, y: cy };
      },
      [baseFit.scale, viewport.width, viewport.height, viewMode],
    );

    // Background PDF renders replace page metadata. Only actual single-page
    // transitions should recenter the camera, not a neighbor finishing its load.
    const singlePageId = viewMode === 'single' ? activePage?.id : undefined;
    useEffect(() => {
      if (viewport.width <= 0 || viewport.height <= 0) return;
      const layout = worldLayoutRef.current;
      const targetRect = layout.rects[currentPageIdxRef.current] ?? layout.rects[0];
      if (!targetRect) return;
      if (!hasInitializedCameraRef.current || viewMode === 'single') {
        hasInitializedCameraRef.current = true;
        const target = computeCenteredPanForRect(targetRect, 1);
        cancelAnimation(userZoom);
        cancelAnimation(panX);
        cancelAnimation(panY);
        userZoom.value = 1;
        panX.value = target.x;
        panY.value = target.y;
        const id = requestAnimationFrame(() => {
          setCameraSnapshot({ zoom: 1, panX: target.x, panY: target.y });
          onZoomChange?.(100);
          onCameraChange?.(
            { zoom: 1, panX: target.x, panY: target.y, fitScale: baseFit.scale },
            layout,
            viewport,
          );
        });
        return () => cancelAnimationFrame(id);
      }
    }, [
      viewport,
      viewMode,
      singlePageId,
      baseFit.scale,
      computeCenteredPanForRect,
      userZoom,
      panX,
      panY,
      onZoomChange,
      onCameraChange,
    ]);

    const prevViewModeRef = useRef(viewMode);
    useEffect(() => {
      if (prevViewModeRef.current !== viewMode) {
        prevViewModeRef.current = viewMode;
        const targetRect =
          worldLayout.rects.find((r) => r.pageIndex === currentPageIndex) ?? worldLayout.rects[0];
        if (targetRect && viewport.width > 0) {
          const target = computeCenteredPanForRect(targetRect, 1);
          cancelAnimation(userZoom);
          cancelAnimation(panX);
          cancelAnimation(panY);
          userZoom.value = withTiming(1, CAMERA_TIMING);
          panX.value = withTiming(target.x, CAMERA_TIMING);
          panY.value = withTiming(target.y, CAMERA_TIMING);
          const id = requestAnimationFrame(() => {
            setCameraSnapshot({ zoom: 1, panX: target.x, panY: target.y });
            onZoomChange?.(100);
            onCameraChange?.(
              { zoom: 1, panX: target.x, panY: target.y, fitScale: baseFit.scale },
              worldLayout,
              viewport,
            );
          });
          return () => cancelAnimationFrame(id);
        }
      }
    }, [
      viewMode,
      worldLayout,
      currentPageIndex,
      viewport,
      baseFit.scale,
      computeCenteredPanForRect,
      userZoom,
      panX,
      panY,
      onZoomChange,
      onCameraChange,
    ]);

    // Live UI-thread stroke / lasso / eraser SharedValues
    const [preview] = useState(() => createStrokePreview(initial => makeMutable(initial)));
    const [inkFrame] = useState(createPreviewFrame);
    useEffect(() => inkFrame.cancel, [inkFrame]);
    const activeSkPath = useSyncExternalStore(preview.subscribe, preview.getSnapshot);
    const liveLassoSvg = useSharedValue('');
    const eraserVisible = useSharedValue(false);
    const eraserWorldX = useSharedValue(0);
    const eraserWorldY = useSharedValue(0);

    // JS-side active gesture refs
    const activeStrokeTokenRef = useRef<number>(0);
    const activePointsRef = useRef<StrokePoint[]>([]);
    const activePageRectRef = useRef<PageWorldRect | null>(null);
    const strokeStartTimeRef = useRef<number>(0);
    const activeModeRef = useRef<
      'draw' | 'erase' | 'lasso_draw' | 'lasso_move' | 'lasso_resize' | 'laser' | 'pan' | 'ignore'
    >('ignore');
    const activeRulerEdgeRef = useRef<-1 | 1 | null>(null);
    const previousRawPointRef = useRef<Point2D | null>(null);
    const { controls: laser, trails: laserTrails, now: laserFrameNow } = useLaserTrails(laserDurationMs);
    const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const holdAnchorPtRef = useRef<Point2D | null>(null);
    const heldShapeRef = useRef<HeldShape | null>(null);
    const tapCandidateRef = useRef<{
      sx: number;
      sy: number;
      maxTravel: number;
      startTime: number;
      pageId: string;
      localX: number;
      localY: number;
    } | null>(null);

    const eraser = useMemo(
      () => createEraserSweep(onLiveErasePreview, onCommitEraseBatch, () => createId('stk')),
      [onLiveErasePreview, onCommitEraseBatch],
    );
    useEffect(() => () => eraser.finish(true), [eraser]);
    const lassoPointsRef = useRef<Point2D[]>([]);
    const lassoDragRef = useRef<{
      startLocalX: number;
      startLocalY: number;
      lastDx: number;
      lastDy: number;
      lastScale: number;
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
    const lassoSelRef = useRef(lassoSelection);
    lassoSelRef.current = lassoSelection;
    const selectedObjRef = useRef(selectedObject);
    selectedObjRef.current = selectedObject;
    const pagesCountRef = useRef(pages.length);
    pagesCountRef.current = pages.length;
    const currentPageIdxRef = useRef(currentPageIndex);
    currentPageIdxRef.current = currentPageIndex;

    // Camera matrix applied directly to Skia <Group>
    const cameraTransform = useDerivedValue(() => {
      const totalScale = fitScaleSV.value * userZoom.value;
      return [
        { translateX: constrainX(panX.value, userZoom.value) },
        { translateY: panY.value },
        { scale: totalScale },
      ];
    });

    const lassoPreviewTransform = useDerivedValue<Transforms3d>(() => {
      return [
        { translateX: lassoOriginX.value + lassoDx.value },
        { translateY: lassoOriginY.value + lassoDy.value },
        { scale: lassoScale.value },
        { translateX: -lassoOriginX.value },
        { translateY: -lassoOriginY.value },
      ];
    });

    const activeLassoSkPath = useDerivedValue(() => {
      const svg = liveLassoSvg.value;
      if (!svg) return Skia.Path.Make();
      return Skia.Path.MakeFromSVGString(svg) ?? Skia.Path.Make();
    });

    const sequence = useMemo(() => pages.map(p => p.id).join('|'), [pages]);
    const committedSequence = useRef(sequence);
    const syncCameraSnapshotJS = useCallback(
      (z: number, px: number, py: number) => {
        if (sequence !== committedSequence.current) return;
        setCameraSnapshot({ zoom: z, panX: px, panY: py });
        onZoomChange?.(Math.round(z * 100));
        onCameraChange?.(
          { zoom: z, panX: px, panY: py, fitScale: baseFit.scale },
          worldLayoutRef.current,
          viewport,
        );

        const rects = worldLayoutRef.current.rects;
        if (rects.length > 1 && viewport.width > 0 && viewport.height > 0) {
          const totalScale = baseFit.scale * z;
          const centerWorldX = (viewport.width * 0.5 - px) / (totalScale || 1);
          const centerWorldY = (viewport.height * 0.5 - py) / (totalScale || 1);
          let bestIdx = currentPageIdxRef.current;
          let bestDist = Infinity;
          for (const r of rects) {
            if (viewMode === 'vertical') {
              const dist =
                centerWorldY >= r.y && centerWorldY <= r.y + r.height
                  ? 0
                  : Math.abs(centerWorldY - (r.y + r.height * 0.5));
              if (dist < bestDist) {
                bestDist = dist;
                bestIdx = r.pageIndex;
              }
            } else {
              const dist =
                centerWorldX >= r.x && centerWorldX <= r.x + r.width
                  ? 0
                  : Math.abs(centerWorldX - (r.x + r.width * 0.5));
              if (dist < bestDist) {
                bestDist = dist;
                bestIdx = r.pageIndex;
              }
            }
          }
          if (bestIdx !== currentPageIdxRef.current) {
            onActivePageChange(bestIdx);
          }
        }
      },
      [sequence, baseFit.scale, viewport, viewMode, onActivePageChange, onZoomChange, onCameraChange],
    );

    // Apply structural edits only once, after React has committed the new
    // page order. Thumbnail and stroke updates keep the same sequence.
    const previousViewport = useRef(viewport);
    useLayoutEffect(() => {
      const changed = sequence !== committedSequence.current;
      const previous = previousViewport.current;
      committedSequence.current = sequence;
      previousViewport.current = viewport;
      if (!previous.width || !viewport.width || !viewport.height || viewMode === 'single') return;
      const resized = previous.width !== viewport.width || previous.height !== viewport.height;
      if (!changed && !(resized && viewMode === 'horizontal')) return;
      const rect = worldLayout.rects[currentPageIndex];
      if (!rect) return;
      cancelAnimation(userZoom);
      cancelAnimation(panX);
      cancelAnimation(panY);
      const zoom = changed ? 1 : userZoom.value;
      const target = computeCenteredPanForRect(rect, zoom);
      userZoom.value = zoom;
      panX.value = target.x;
      panY.value = target.y;
      syncCameraSnapshotJS(zoom, target.x, target.y);
    }, [sequence, viewport, viewMode, worldLayout, currentPageIndex, userZoom, panX, panY,
      computeCenteredPanForRect, syncCameraSnapshotJS]);

    // Rotation, split view and mixed-size PDFs can change the fit without a gesture.
    useEffect(() => {
      if (viewport.width <= 0 || !activePage?.width || viewMode === 'horizontal') return;
      const frame = requestAnimationFrame(() => {
        const x = constrainX(panX.value, userZoom.value);
        if (Math.abs(x - panX.value) > 0.01) {
          panX.value = x;
          syncCameraSnapshotJS(userZoom.value, x, panY.value);
        }
      });
      return () => cancelAnimationFrame(frame);
    }, [
      viewport.width, activePage?.width, worldLayout.totalWidth, baseFit.scale, viewMode,
      constrainX, panX, panY, userZoom, syncCameraSnapshotJS,
    ]);

    const evaluatePullAddPage = useCallback(
      (
        px: number,
        py: number,
        z: number,
        dragDeltaX: number,
        dragDeltaY: number,
        wasPinch: boolean,
        triggerIfReady: boolean,
      ): boolean => {
        const ready = !props.hideAddPage && shouldTriggerPullAddPage({
          viewMode,
          pageCount: pagesCountRef.current,
          wasPinch,
          dragDeltaX,
          dragDeltaY,
          viewport,
          layout: worldLayoutRef.current,
          scale: baseFit.scale * z,
          panX: px,
          panY: py,
        });

        setPullAddReady(ready && !triggerIfReady);
        if (triggerIfReady && ready) {
          void hapticImpact('medium');
          onPullAddPage();
          return true;
        }
        return false;
      },
      [baseFit.scale, viewport, viewMode, onPullAddPage, props.hideAddPage],
    );

    const scrollToPageInternal = useCallback(
      (index: number) => {
        const rect = worldLayoutRef.current.rects.find((r) => r.pageIndex === index);
        if (!rect || viewport.width <= 0) return;
        const target = computeCenteredPanForRect(rect, 1);
        cancelAnimation(userZoom);
        cancelAnimation(panX);
        cancelAnimation(panY);
        userZoom.value = withTiming(1, CAMERA_TIMING);
        panX.value = withTiming(target.x, CAMERA_TIMING);
        panY.value = withTiming(target.y, CAMERA_TIMING);
        syncCameraSnapshotJS(1, target.x, target.y);
      },
      [viewport.width, computeCenteredPanForRect, userZoom, panX, panY, syncCameraSnapshotJS],
    );

    const setCanvasZoom = useCallback(
      (next: number) => {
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
        const bounds = computeCameraBounds({
          totalWidth: totalWidthSV.value,
          totalHeight: totalHeightSV.value,
          pageWidth: pageWidthSV.value,
          verticalEndPadding: required + 4,
          viewportWidth: viewport.width,
          viewportHeight: viewport.height,
          fitScale: baseFit.scale,
          zoom: updated.zoom,
          viewMode,
        });
        const target = clampPanToBounds(updated.panX, updated.panY, bounds);
        userZoom.value = updated.zoom;
        panX.value = target.panX;
        panY.value = target.panY;
        syncCameraSnapshotJS(updated.zoom, target.panX, target.panY);
      },
      [
        userZoom,
        panX,
        panY,
        viewport,
        baseFit.scale,
        totalWidthSV,
        totalHeightSV,
        pageWidthSV,
        required,
        viewMode,
        syncCameraSnapshotJS,
      ],
    );

    useImperativeHandle(
      ref,
      () => ({
        resetZoom: () => scrollToPageInternal(currentPageIdxRef.current),
        zoomBy: (factor) => setCanvasZoom(userZoom.value * factor),
        setZoom: setCanvasZoom,
        scrollToPage: scrollToPageInternal,
      }),
      [scrollToPageInternal, userZoom, setCanvasZoom],
    );

    // Snapshot on the UI thread at pointer-down. The camera stays fixed during
    // a stroke, so samples never need a synchronous read from Reanimated.
    const strokeCamera = useRef({ x: 0, y: 0, scale: 1 });
    const screenToWorld = useCallback((sx: number, sy: number) => {
      const { x, y, scale } = strokeCamera.current;
      return { x: (sx - x) / scale, y: (sy - y) / scale };
    }, []);

    const clearHoldTimer = useCallback(() => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    }, []);

    const rainbowStart = useSharedValue({ x: 0, y: 0 });
    const rainbowEnd = useSharedValue({ x: 1, y: 0 });
    const liveOutline = isPenTool(tool) && TOOL_DEFAULTS[tool].usesVariableWidth &&
      !['neon', 'outline', 'dotted', 'dashed'].includes(inkEffect);
    const renderLivePath = useCallback(
      (localPts: StrokePoint[], rect: PageWorldRect, forceSmooth = false) => {
        if (localPts.length === 0) {
          preview.cancel();
          return;
        }
        if (isPenTool(tool)) onInkPreview?.(rect.pageId,localPts,tool,color,strokeWidth);
        const ox = rect.x;
        const oy = rect.y;

        if (tool === 'highlighter' && highlighterStraightAssist && localPts.length >= 2) {
          const snapped = snapToStraightLine(localPts);
          const a = snapped[0]!;
          const b = snapped[snapped.length - 1]!;
          preview.draw(`M ${(a.x + ox).toFixed(1)} ${(a.y + oy).toFixed(1)} L ${(b.x + ox).toFixed(1)} ${(b.y + oy).toFixed(1)}`);
          return;
        }

        const worldPts = ox === 0 && oy === 0 ? localPts :
          localPts.map((p) => ({ ...p, x: p.x + ox, y: p.y + oy }));
        if (inkEffect === 'rainbow' && tool !== 'highlighter') {
          const gradient = gradientEndpoints(computeStrokeBBox(worldPts, strokeWidth * 1.5), true);
          rainbowStart.set(gradient.start);
          rainbowEnd.set(gradient.end);
        }
        const useRawPath = !forceSmooth && (!strokeSmoothingEnabled || stabilizerLevel <= 0);
        if (liveOutline && isPenTool(tool)) {
          preview.draw(outlineToSvgPath(
            buildVariableWidthOutline(worldPts, strokeWidth, tool, useRawPath),
            !useRawPath,
          ));
          return;
        }
        preview.draw(useRawPath
          ? buildRawCenterlineSvgPath(worldPts)
          : buildSmoothCenterlineSvgPath(worldPts));
      },
      [preview, onInkPreview, color, tool, inkEffect, rainbowStart, rainbowEnd, liveOutline, strokeWidth, highlighterStraightAssist, strokeSmoothingEnabled, stabilizerLevel],
    );

    const updateLivePathWorld = useCallback(
      (points: StrokePoint[], rect: PageWorldRect, forceSmooth = false) => {
        inkFrame.draw(() => renderLivePath(points, rect, forceSmooth));
      },
      [inkFrame, renderLivePath],
    );

    const scheduleHoldToSnap = useCallback(() => {
      clearHoldTimer();
      const effectiveDelay = holdToSmoothEnabled ? holdToSnapDelayMs : 0;
      if (effectiveDelay <= 0 || heldShapeRef.current !== null) return;
      if (tool === 'highlighter' && highlighterStraightAssist) return;
      if (activeRulerEdgeRef.current !== null) return;

      const capturedToken = activeStrokeTokenRef.current;
      holdTimerRef.current = setTimeout(() => {
        if (activeStrokeTokenRef.current !== capturedToken) return;
        const pts = activePointsRef.current;
        const rect = activePageRectRef.current;
        if (activeModeRef.current !== 'draw' || !rect || pts.length < 4) return;

        const snapped = smoothOrSnapHeldStroke(pts);
        if (!snapped) return; // Not a geometric shape -> leave handwriting untouched!

        activePointsRef.current = snapped.points;
        heldShapeRef.current = { ...snapped, pointer: pts[pts.length - 1]! };
        updateLivePathWorld(snapped.points, rect, true);
        void hapticImpact('medium');
        onHoldSnapFeedback?.(snapped.kind);
      }, effectiveDelay);
    }, [
      clearHoldTimer,
      holdToSmoothEnabled,
      holdToSnapDelayMs,
      tool,
      highlighterStraightAssist,
      updateLivePathWorld,
      onHoldSnapFeedback,
    ]);

    const abortSingleGesture = useCallback(
      (token?: number) => {
        if (token !== undefined && token !== activeStrokeTokenRef.current) {
          return;
        }
        clearHoldTimer();
        setPullAddReady(false);
        eraser.finish(true);
        if (activeModeRef.current === 'laser') laser.end(true);
        activeStrokeTokenRef.current = 0;
        inkFrame.cancel();
        onInkPreview?.();
        activeModeRef.current = 'ignore';
        activePointsRef.current = [];
        lassoPointsRef.current = [];
        heldShapeRef.current = null;
        activeRulerEdgeRef.current = null;
        previousRawPointRef.current = null;
        tapCandidateRef.current = null;
        preview.cancel();
        liveLassoSvg.value = '';
        eraserVisible.value = false;
        lassoDx.value = 0;
        lassoDy.value = 0;
        lassoScale.value = 1;
      },
      [laser, eraser, clearHoldTimer, onInkPreview, inkFrame, preview, liveLassoSvg, eraserVisible, lassoDx, lassoDy, lassoScale],
    );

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
      (token: number, sx: number, sy: number, sampleTime: number, pointerType: number,
        camera: { x: number; y: number; scale: number }) => {
        clearHoldTimer();
        activeStrokeTokenRef.current = token;
        strokeCamera.current = camera;
        onCanvasTapOutside?.();

        const pointerKind = classifyPointerType(pointerType);
        if (pointerKind === 'stylus' && !hasDetectedStylus && autoDetectStylus) {
          setHasDetectedStylus(true);
          onStylusDetected?.();
        }

        const action = decidePointerAction({
          pointerKind,
          tool,
          stylusOnlyMode,
          autoDetectStylus,
          hasDetectedStylus: effectiveStylusDetected || (autoDetectStylus && pointerKind === 'stylus'),
        });

        const worldPt = screenToWorld(sx, sy);
        const hit = findPageAtWorldPoint(worldPt.x, worldPt.y, worldLayoutRef.current.rects, 28);

        // Track tap candidate for direct Image/Table tap-to-select (works in ANY tool!)
        if (hit) {
          tapCandidateRef.current = {
            sx,
            sy,
            maxTravel: 0,
            startTime: Date.now(),
            pageId: hit.rect.pageId,
            localX: hit.localX,
            localY: hit.localY,
          };
        } else {
          tapCandidateRef.current = null;
        }

        if (action === 'pan' || !hit || selectedObjRef.current) {
          activeModeRef.current = 'pan';
          return;
        }
        if (action === 'ignore') {
          activeModeRef.current = 'ignore';
          return;
        }

        activePageRectRef.current = hit.rect;
        if (hit.rect.pageIndex !== currentPageIdxRef.current) {
          onActivePageChange(hit.rect.pageIndex);
        }

        const pageId = hit.rect.pageId;
        const localPt = { x: hit.localX, y: hit.localY };

        // LASSO TOOL: grab resize handle or drag inside existing selection box
        if (action === 'lasso') {
          const curSel = lassoSelRef.current;
          if (curSel && curSel.pageId === pageId) {
            const pStrokes = strokesMapRef.current[pageId] ?? [];
            const pObjects = objectsMapRef.current[pageId] ?? [];
            const box = computeSelectionBBox(
              pStrokes,
              pObjects,
              curSel.strokeIds,
              curSel.objectIds,
            );
            if (box) {
              const distResize = Math.hypot(localPt.x - box.maxX, localPt.y - box.maxY);
              if (distResize <= 26) {
                activeModeRef.current = 'lasso_resize';
                lassoOriginX.value = hit.rect.x + box.minX;
                lassoOriginY.value = hit.rect.y + box.minY;
                lassoDx.value = 0;
                lassoDy.value = 0;
                lassoScale.value = 1;
                lassoDragRef.current = {
                  startLocalX: localPt.x,
                  startLocalY: localPt.y,
                  lastDx: 0,
                  lastDy: 0,
                  lastScale: 1,
                  beforeStrokes: pStrokes,
                  beforeObjects: pObjects,
                  originX: box.minX,
                  originY: box.minY,
                  startDiag: Math.max(Math.hypot(box.maxX - box.minX, box.maxY - box.minY), 24),
                };
                return;
              }
              if (
                localPt.x >= box.minX - 10 &&
                localPt.x <= box.maxX + 10 &&
                localPt.y >= box.minY - 10 &&
                localPt.y <= box.maxY + 10
              ) {
                activeModeRef.current = 'lasso_move';
                lassoOriginX.value = hit.rect.x + box.minX;
                lassoOriginY.value = hit.rect.y + box.minY;
                lassoDx.value = 0;
                lassoDy.value = 0;
                lassoScale.value = 1;
                lassoDragRef.current = {
                  startLocalX: localPt.x,
                  startLocalY: localPt.y,
                  lastDx: 0,
                  lastDy: 0,
                  lastScale: 1,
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

          onSelectLasso(null);
          activeModeRef.current = 'lasso_draw';
          lassoPointsRef.current = [localPt];
          liveLassoSvg.value = `M ${(hit.rect.x + localPt.x).toFixed(1)} ${(hit.rect.y + localPt.y).toFixed(1)}`;
          return;
        }

        if (action === 'erase') {
          activeModeRef.current = 'erase';
          const curr = strokesMapRef.current[pageId] ?? [];
          eraser.begin(
            pageId, curr, localPt,
            { radius: eraserRadius, highlighterOnly: eraserHighlighterOnly },
            tool === 'eraser_pixel',
          );
          eraserWorldX.value = hit.rect.x + localPt.x;
          eraserWorldY.value = hit.rect.y + localPt.y;
          eraserVisible.value = true;
          return;
        }

        // LASER POINTER TOOL (temporary glowing ink trail that fades automatically!)
        if (action === 'laser') {
          activeModeRef.current = 'laser';
          laser.begin(hit.rect.x + localPt.x, hit.rect.y + localPt.y, laserColor, laserWidth, laserFadeAfterLift);
          return;
        }

        // INK DRAWING TOOL (with optional Magnetic Ruler Edge Snapping!)
        activeModeRef.current = 'draw';
        heldShapeRef.current = null;
        activeRulerEdgeRef.current = null;
        strokeStartTimeRef.current = sampleTime;

        let startLocal = localPt;
        if (rulerState.visible) {
          const rulerHit = hitTestRulerEdge(sx, sy, rulerState, 26);
          if (rulerHit) {
            activeRulerEdgeRef.current = rulerHit.edge;
            const snappedWorld = screenToWorld(rulerHit.snappedX, rulerHit.snappedY);
            startLocal = {
              x: Math.max(0, Math.min(hit.rect.width, snappedWorld.x - hit.rect.x)),
              y: Math.max(0, Math.min(hit.rect.height, snappedWorld.y - hit.rect.y)),
            };
          }
        }

        previousRawPointRef.current = startLocal;
        holdAnchorPtRef.current = startLocal;
        activePointsRef.current = [
          { x: startLocal.x, y: startLocal.y, pressure: 0.55, tilt: 0, t: 0 },
        ];
        updateLivePathWorld(activePointsRef.current, hit.rect);
      },
      [
        clearHoldTimer,
        onCanvasTapOutside,
        hasDetectedStylus,
        effectiveStylusDetected,
        onStylusDetected,
        tool,
        stylusOnlyMode,
        autoDetectStylus,
        screenToWorld,
        onActivePageChange,
        lassoOriginX,
        lassoOriginY,
        lassoDx,
        lassoDy,
        lassoScale,
        onSelectLasso,
        liveLassoSvg,
        eraserWorldX,
        eraserWorldY,
        eraserVisible,
        eraser,
        eraserRadius,
        eraserHighlighterOnly,
        laserColor,
        laserWidth,
        laserFadeAfterLift,
        laser,
        rulerState,
        updateLivePathWorld,
      ],
    );

    const handleSingleUpdate = useCallback(
      (token: number, sx: number, sy: number, tx: number, ty: number, sampleTime: number) => {
        if (token !== activeStrokeTokenRef.current) return;
        const mode = activeModeRef.current;
        if (mode === 'ignore') return;

        if (tapCandidateRef.current) {
          const dist = Math.hypot(sx - tapCandidateRef.current.sx, sy - tapCandidateRef.current.sy);
          if (dist > tapCandidateRef.current.maxTravel) {
            tapCandidateRef.current.maxTravel = dist;
          }
        }

        if (mode === 'pan') {
          const nextX = constrainX(singlePanStartX.value + tx, userZoom.value);
          const nextY = singlePanStartY.value + ty;
          panX.value = nextX;
          panY.value = nextY;
          evaluatePullAddPage(nextX, nextY, userZoom.value, tx, ty, false, false);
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
          if (lassoMode !== 'freehand' && pts[0]) {
            const corners = boxLasso(pts[0], localPt, lassoMode === 'square');
            lassoPointsRef.current = corners;
            liveLassoSvg.value = 'M ' + corners
              .map((p) => (p.x + rect.x) + ' ' + (p.y + rect.y))
              .join(' L ') + ' Z';
            return;
          }
          const prev = pts[pts.length - 1];
          if (!prev || Math.hypot(localPt.x - prev.x, localPt.y - prev.y) >= 3) {
            pts.push(localPt);
            liveLassoSvg.value = `${liveLassoSvg.value} L ${(rect.x + localPt.x).toFixed(1)} ${(rect.y + localPt.y).toFixed(1)}`;
          }
          return;
        }

        // LIVE 60/120fps UI-thread Lasso Move preview (zero React re-renders during drag!)
        if (mode === 'lasso_move' && lassoDragRef.current) {
          const dx = localPt.x - lassoDragRef.current.startLocalX;
          const dy = localPt.y - lassoDragRef.current.startLocalY;
          lassoDragRef.current.lastDx = dx;
          lassoDragRef.current.lastDy = dy;
          lassoDx.value = dx;
          lassoDy.value = dy;
          return;
        }

        // LIVE 60/120fps UI-thread Lasso Resize preview
        if (mode === 'lasso_resize' && lassoDragRef.current) {
          const drag = lassoDragRef.current;
          const currDiag = Math.hypot(localPt.x - drag.originX, localPt.y - drag.originY);
          const sc = Math.max(0.25, Math.min(4.0, currDiag / drag.startDiag));
          drag.lastScale = sc;
          lassoScale.value = sc;
          return;
        }

        if (mode === 'erase') {
          eraserWorldX.value = rect.x + localPt.x;
          eraserWorldY.value = rect.y + localPt.y;
          eraser.move(localPt);
          return;
        }

        if (mode === 'laser') {
          laser.move(rect.x + localPt.x, rect.y + localPt.y);
          return;
        }

        // INK DRAWING
        if (heldShapeRef.current) {
          const resized = resizeHeldShape(heldShapeRef.current, localPt, rect);
          activePointsRef.current = resized;
          updateLivePathWorld(resized, rect, true);
          return;
        }

        // Apply magnetic ruler edge projection when locked to the ruler
        let targetLocal = localPt;
        if (activeRulerEdgeRef.current !== null && rulerState.visible) {
          const proj = projectPointOntoRulerEdge(sx, sy, rulerState, activeRulerEdgeRef.current);
          const snappedWorld = screenToWorld(proj.x, proj.y);
          targetLocal = {
            x: Math.max(0, Math.min(rect.width, snappedWorld.x - rect.x)),
            y: Math.max(0, Math.min(rect.height, snappedWorld.y - rect.y)),
          };
        }

        const pts = activePointsRef.current;
        const prev = pts[pts.length - 1] ?? null;
        const dt = sampleTime - strokeStartTimeRef.current;

        if (prev && targetLocal.x === prev.x && targetLocal.y === prev.y) return;
        const pressure = simulatePressureFromVelocity(
          prev,
          { x: targetLocal.x, y: targetLocal.y, t: dt },
          prev?.pressure,
          strokeCamera.current.scale,
        );
        previousRawPointRef.current = appendInkPoint(
          pts,
          { x: targetLocal.x, y: targetLocal.y, pressure, tilt: 0, t: dt },
          previousRawPointRef.current,
          strokeSmoothingEnabled && activeRulerEdgeRef.current === null ? stabilizerLevel : 0,
        );
        updateLivePathWorld(pts, rect);

        if (
          !holdAnchorPtRef.current ||
          Math.hypot(
            targetLocal.x - holdAnchorPtRef.current.x,
            targetLocal.y - holdAnchorPtRef.current.y,
          ) > 4
        ) {
          holdAnchorPtRef.current = targetLocal;
          scheduleHoldToSnap();
        }
      },
      [
        constrainX,
        singlePanStartX,
        singlePanStartY,
        panX,
        panY,
        userZoom,
        evaluatePullAddPage,
        screenToWorld,
        liveLassoSvg,
        lassoMode,
        lassoDx,
        lassoDy,
        lassoScale,
        eraserWorldX,
        eraserWorldY,
        eraser,
        laser,
        rulerState,
        strokeSmoothingEnabled,
        stabilizerLevel,
        updateLivePathWorld,
        scheduleHoldToSnap,
      ],
    );

    const finishPan = useCallback(
      (tx: number, ty: number, vx: number, vy: number, wasPinch: boolean) => {
        if (wasPinch) {
          setPullAddReady(false);
          if (viewport.width > 0) {
            const bounds = computeCameraBounds({
              verticalEndPadding: required + 4,
              pageWidth: pageWidthSV.value,
              totalWidth: worldLayoutRef.current.totalWidth,
              totalHeight: worldLayoutRef.current.totalHeight,
              viewportWidth: viewport.width,
              viewportHeight: viewport.height,
              fitScale: baseFit.scale,
              zoom: userZoom.value,
              viewMode,
            });
            const clamped = clampPanToBounds(panX.value, panY.value, bounds);
            if (clamped.wasClamped) {
              panX.value = withTiming(clamped.panX, CAMERA_TIMING);
              panY.value = withTiming(clamped.panY, CAMERA_TIMING);
              syncCameraSnapshotJS(userZoom.value, clamped.panX, clamped.panY);
              return;
            }
          }
          syncCameraSnapshotJS(userZoom.value, panX.value, panY.value);
          return;
        }
        const didAdd = evaluatePullAddPage(panX.value, panY.value, userZoom.value, tx, ty, false, true);
        if (!didAdd && viewport.width > 0) {
          const bounds = computeCameraBounds({
            verticalEndPadding: required + 4,
            pageWidth: pageWidthSV.value,
            totalWidth: worldLayoutRef.current.totalWidth,
            totalHeight: worldLayoutRef.current.totalHeight,
            viewportWidth: viewport.width,
            viewportHeight: viewport.height,
            fitScale: baseFit.scale,
            zoom: userZoom.value,
            viewMode,
          });
          panX.value = bounds.minPanX === bounds.maxPanX ? bounds.minPanX : withDecay(
            { velocity: vx, deceleration: 0.9985, clamp: [bounds.minPanX, bounds.maxPanX] },
            (finished) => {
              'worklet';
              if (finished) runOnJS(syncCameraSnapshotJS)(userZoom.value, panX.value, panY.value);
            },
          );
          panY.value = withDecay(
            { velocity: vy, deceleration: 0.9985, clamp: [bounds.minPanY, bounds.maxPanY] },
            (finished) => {
              'worklet';
              if (finished) runOnJS(syncCameraSnapshotJS)(userZoom.value, panX.value, panY.value);
            },
          );
        } else {
          syncCameraSnapshotJS(userZoom.value, panX.value, panY.value);
        }
      },
      [evaluatePullAddPage, required, pageWidthSV, panX, panY, userZoom, viewport.width, viewport.height, baseFit.scale, viewMode, syncCameraSnapshotJS],
    );

    const handleSingleEnd = useCallback(
      (token: number, tx: number, ty: number, vx: number, vy: number, moved: boolean) => {
        if (token !== activeStrokeTokenRef.current) return;
        activeStrokeTokenRef.current = 0;
        inkFrame.flush();
        onInkPreview?.();
        clearHoldTimer();
        const mode = activeModeRef.current;
        activeModeRef.current = 'ignore';
        const rect = activePageRectRef.current;
        const tap = tapCandidateRef.current;
        tapCandidateRef.current = null;

        // Check direct tap on an Image or Table (works in ANY tool without switching to Lasso!)
        const isCleanTap =
          !moved && tap !== null && tap.maxTravel < 6 && (selectedObjRef.current || Date.now() - tap.startTime < 260);

        if (isCleanTap && (mode === 'draw' || mode === 'pan' || mode === 'lasso_draw')) {
          const hitObj = objectAtPoint(objectsMapRef.current[tap.pageId] ?? [], tap.localX, tap.localY);
          if (hitObj) {
            // Discard accidental 1-point ink dot and select the object directly!
            activePointsRef.current = [];
            lassoPointsRef.current = [];
            preview.cancel();
            liveLassoSvg.value = '';
            void hapticSelection();
            onSelectObject({ pageId: tap.pageId, objectId: hitObj.id });
            return;
          } else if (selectedObjRef.current) {
            activePointsRef.current = [];
            preview.cancel();
            onSelectObject(null);
            return;
          }
        }

        if (mode === 'pan') {
          finishPan(tx, ty, vx, vy, false);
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

        if (mode === 'lasso_move' && lassoDragRef.current && lassoSelRef.current && rect) {
          const drag = lassoDragRef.current;
          lassoDragRef.current = null;
          const dx = drag.lastDx;
          const dy = drag.lastDy;
          if (Math.hypot(dx, dy) > 0.5) {
            const { strokes: movedS, objects: movedO } = translateSelection(
              drag.beforeStrokes,
              drag.beforeObjects,
              lassoSelRef.current.strokeIds,
              lassoSelRef.current.objectIds,
              dx,
              dy,
            );
            // Hold live UI-thread offset until useLayoutEffect observes committed state!
            pendingLassoResetRef.current = true;
            onCommitPageState(
              rect.pageId,
              drag.beforeStrokes,
              drag.beforeObjects,
              movedS,
              movedO,
              'Move Selection',
            );
          } else {
            lassoDx.value = 0;
            lassoDy.value = 0;
          }
          return;
        }

        if (mode === 'lasso_resize' && lassoDragRef.current && lassoSelRef.current && rect) {
          const drag = lassoDragRef.current;
          lassoDragRef.current = null;
          const sc = drag.lastScale;
          if (Math.abs(sc - 1) > 0.01) {
            const { strokes: scaledS, objects: scaledO } = scaleSelection(
              drag.beforeStrokes,
              drag.beforeObjects,
              lassoSelRef.current.strokeIds,
              lassoSelRef.current.objectIds,
              drag.originX,
              drag.originY,
              sc,
            );
            pendingLassoResetRef.current = true;
            onCommitPageState(
              rect.pageId,
              drag.beforeStrokes,
              drag.beforeObjects,
              scaledS,
              scaledO,
              'Resize Selection',
            );
          } else {
            lassoScale.value = 1;
          }
          return;
        }

        if (mode === 'erase' && rect) {
          eraserVisible.value = false;
          eraser.finish();
          return;
        }

        if (mode === 'laser') {
          laser.end();
          return;
        }

        if (mode === 'draw' && rect) {
          const rawPoints = activePointsRef.current;
          const wasSnappedKind = heldShapeRef.current?.kind ?? null;
          const usedRuler = activeRulerEdgeRef.current !== null;
          activePointsRef.current = [];
          heldShapeRef.current = null;
          activeRulerEdgeRef.current = null;
          previousRawPointRef.current = null;
          if (rawPoints.length === 0 || !isPenTool(tool)) {
            preview.cancel();
            return;
          }

          const isRawMode = !strokeSmoothingEnabled || stabilizerLevel <= 0;

          if (scribbleToEraseEnabled && tool !== 'highlighter' && wasSnappedKind === null && !usedRuler) {
            const existing = strokesMapRef.current[rect.pageId] ?? [];
            const scribble = detectScribbleToErase(rawPoints, existing, {
              mode: scribbleMode, radius: scribbleRadius, width: strokeWidth,
              scale: baseFit.scale * userZoom.value,
            });
            if (scribble.isScribble && scribble.erasedStrokeIds.length > 0) {
              void hapticImpact('medium');
              preview.cancel();
              onScribbleErase(rect.pageId, scribble.erasedStrokeIds);
              return;
            }
          }

          const penTool: PenToolType = tool;
          const profile = TOOL_DEFAULTS[penTool];
          let processedPoints: StrokePoint[];
          let isStraight = false;
          let isRawStroke = false;

          if (wasSnappedKind !== null) {
            processedPoints = rawPoints;
            isStraight = wasSnappedKind === 'line';
          } else if (usedRuler && rawPoints.length >= 2) {
            // Exact crisp 2-point straight line along the ruler edge!
            const a = rawPoints[0]!;
            const b = rawPoints[rawPoints.length - 1]!;
            processedPoints = [a, b];
            isStraight = true;
          } else if (penTool === 'highlighter' && highlighterStraightAssist && rawPoints.length >= 2) {
            processedPoints = snapToStraightLine(rawPoints);
            isStraight = true;
          } else {
            processedPoints = rawPoints;
            isRawStroke = isRawMode;
          }

          const stroke: Stroke = {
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
            nibVersion: penTool === 'highlighter' ? undefined : 2,
            raw: isRawStroke ? true : undefined,
            inkEffect: penTool === 'highlighter' ? 'solid' : inkEffect,
          };
          preview.commit(() => onCommitStroke(rect.pageId, stroke));
        }
      },
      [
        clearHoldTimer,
        onInkPreview,
        inkFrame,
        preview,
        liveLassoSvg,
        onSelectObject,
        finishPan,
        userZoom,
        baseFit.scale,
        onSelectLasso,
        lassoDx,
        lassoDy,
        lassoScale,
        onCommitPageState,
        eraserVisible,
        eraser,
        tool,
        scribbleToEraseEnabled,
        scribbleMode,
        scribbleRadius,
        onScribbleErase,
        highlighterStraightAssist,
        strokeSmoothingEnabled,
        stabilizerLevel,
        laser,
        onCommitStroke,
        color,
        strokeWidth,
        inkEffect,
      ],
    );

    // Keep all JS gesture callbacks behind a ref so `composedGesture` NEVER tears down
    // and recreates native RNGH recognizers when strokes commit or parent re-renders!
    const gestureHandlersRef = useRef({
      handleSingleBegin,
      handleSingleUpdate,
      handleSingleEnd,
      abortSingleGesture,
      finishPan,
      onUndoShortcut,
    });
    gestureHandlersRef.current = {
      handleSingleBegin,
      handleSingleUpdate,
      handleSingleEnd,
      abortSingleGesture,
      finishPan,
      onUndoShortcut,
    };

    const callSingleBegin = useCallback(
      (token: number, sx: number, sy: number, sampleTime: number, pointerType: number,
        camera: { x: number; y: number; scale: number }) => {
        gestureHandlersRef.current.handleSingleBegin(token, sx, sy, sampleTime, pointerType, camera);
      },
      [],
    );
    const callSingleUpdate = useCallback(
      (token: number, sx: number, sy: number, tx: number, ty: number, sampleTime: number) => {
        gestureHandlersRef.current.handleSingleUpdate(token, sx, sy, tx, ty, sampleTime);
      },
      [],
    );
    const callSingleEnd = useCallback(
      (token: number, tx: number, ty: number, vx: number, vy: number, moved: boolean) => {
        gestureHandlersRef.current.handleSingleEnd(token, tx, ty, vx, vy, moved);
      },
      [],
    );
    const callAbortSingle = useCallback((token?: number) => {
      gestureHandlersRef.current.abortSingleGesture(token);
    }, []);
    const pullHint = useSharedValue(false);
    const pageCount = pages.length;
    const hideAddPage = !!props.hideAddPage;
    const updatePullHint = useCallback((dx: number, dy: number) => {
      'worklet';
      if (hideAddPage) return;
      const ready = shouldTriggerPullAddPage({
        viewMode: modeSV.value, pageCount, wasPinch: false,
        dragDeltaX: dx, dragDeltaY: dy,
        viewport: { width: viewportWSV.value, height: viewportHSV.value },
        layout: { totalWidth: totalWidthSV.value, totalHeight: totalHeightSV.value },
        scale: fitScaleSV.value * userZoom.value, panX: panX.value, panY: panY.value,
      });
      if (ready !== pullHint.value) {
        pullHint.value = ready;
        runOnJS(setPullAddReady)(ready);
      }
    }, [hideAddPage, modeSV, pageCount, viewportWSV, viewportHSV, totalWidthSV,
      totalHeightSV, fitScaleSV, userZoom, panX, panY, pullHint]);
    const callTwoFingerPanEnd = useCallback(
      (tx: number, ty: number, vx: number, vy: number, wasPinch: boolean) => {
        gestureHandlersRef.current.finishPan(tx, ty, vx, vy, wasPinch);
      },
      [],
    );
    const callUndoShortcut = useCallback(() => {
      gestureHandlersRef.current.onUndoShortcut();
    }, []);

    const composedGesture = useMemo(() => {
      const singlePointer = Gesture.Pan()
        .minPointers(1)
        .maxPointers(1)
        .minDistance(0)
        .onBegin((e) => {
          'worklet';
          const multiActive = twoFingerActiveSV.value || pinchActiveSV.value;
          const multiCooldownActive =
            multiTouchEndTimeSV.value > 0 && nowWorkletMs() - multiTouchEndTimeSV.value < 120;
          if (e.numberOfPointers > 1 || multiActive || multiCooldownActive) {
            singleIgnoredSV.value = true;
            singleBeganSV.value = false;
            return;
          }
          singleIgnoredSV.value = false;
          singleBeganSV.value = true;
          const token = singleTokenSV.value + 1;
          singleTokenSV.value = token;
          cancelAnimation(userZoom);
          cancelAnimation(panX);
          cancelAnimation(panY);
          singlePanStartX.value = constrainX(panX.value, userZoom.value);
          singlePanStartY.value = panY.value;
          pullHint.value = false;
          panMoved.value = false;
          directPan.value = isPanPointer({
            pointerKind: classifyPointerType(e.pointerType), tool, stylusOnlyMode,
            autoDetectStylus, hasDetectedStylus: effectiveStylusDetected,
          });
          runOnJS(callSingleBegin)(token, e.x, e.y, nowWorkletMs(), e.pointerType, {
            x: singlePanStartX.value, y: singlePanStartY.value,
            scale: fitScaleSV.value * userZoom.value || 1,
          });
        })
        .onUpdate((e) => {
          'worklet';
          if (singleIgnoredSV.value || !singleBeganSV.value) return;
          if (e.numberOfPointers > 1 || twoFingerActiveSV.value || pinchActiveSV.value) {
            const token = singleTokenSV.value;
            singleIgnoredSV.value = true;
            singleBeganSV.value = false;
            multiTouchEndTimeSV.value = nowWorkletMs();
            runOnJS(callAbortSingle)(token);
            return;
          }
          if (directPan.value) {
            const dx = e.translationX, dy = e.translationY;
            if (!panMoved.value && Math.hypot(dx, dy) >= 6) panMoved.value = true;
            panX.value = constrainX(singlePanStartX.value + dx, userZoom.value);
            panY.value = singlePanStartY.value + dy;
            updatePullHint(dx, dy);
            return;
          }
          runOnJS(callSingleUpdate)(
            singleTokenSV.value,
            e.x,
            e.y,
            e.translationX,
            e.translationY,
            nowWorkletMs(),
          );
        })
        .onFinalize((e) => {
          'worklet';
          const wasBegan = singleBeganSV.value;
          const wasIgnored = singleIgnoredSV.value;
          const token = singleTokenSV.value;
          singleBeganSV.value = false;
          singleIgnoredSV.value = false;
          if (!wasBegan) return;

          const isCancelled = e.state === STATE_CANCELLED;
          const isMulti =
            twoFingerActiveSV.value || pinchActiveSV.value || e.numberOfPointers > 1;
          if (wasIgnored || isMulti || isCancelled) {
            if (e.numberOfPointers > 1) {
              multiTouchEndTimeSV.value = nowWorkletMs();
            }
            runOnJS(callAbortSingle)(token);
            return;
          }
          // Commit both normal drag strokes (State.END) and rapid 1-finger taps / dots on 'i'
          // (where Pan transitions BEGAN -> FAILED on ACTION_UP without an intervening move).
          runOnJS(callSingleEnd)(token, e.translationX, e.translationY, e.velocityX, e.velocityY, panMoved.value);
        });

      // Dedicated fluid 2-finger inertial scroll — yields seamlessly to pinchZoom
      const twoFingerPan = Gesture.Pan()
        .minPointers(2)
        .maxPointers(2)
        .onBegin(() => {
          'worklet';
          panAnchoredSV.value = false;
          twoFingerActiveSV.value = false;
          if (!pinchAnchoredSV.value) {
            wasPinchSV.value = false;
          }
        })
        .onUpdate((e) => {
          'worklet';
          if (e.numberOfPointers !== 2) {
            panAnchoredSV.value = false;
            return;
          }
          twoFingerActiveSV.value = true;
          if (wasPinchSV.value) return;

          if (!panAnchoredSV.value) {
            cancelAnimation(userZoom);
            cancelAnimation(panX);
            cancelAnimation(panY);
            pullHint.value = false;
            panAnchoredSV.value = true;
            twoFingerStartPanX.value = constrainX(panX.value, userZoom.value);
            twoFingerStartPanY.value = panY.value;
            panBaseTxSV.value = e.translationX;
            panBaseTySV.value = e.translationY;
            runOnJS(callAbortSingle)();
          }

          const dx = e.translationX - panBaseTxSV.value;
          const dy = e.translationY - panBaseTySV.value;
          const nextX = constrainX(twoFingerStartPanX.value + dx, userZoom.value);
          const nextY = twoFingerStartPanY.value + dy;
          panX.value = nextX;
          panY.value = nextY;
          updatePullHint(dx, dy);
        })
        .onFinalize((e) => {
          'worklet';
          const wasMulti =
            twoFingerActiveSV.value || panAnchoredSV.value || e.numberOfPointers > 1;
          const didPan = panAnchoredSV.value && !wasPinchSV.value;
          const dx = e.translationX - panBaseTxSV.value;
          const dy = e.translationY - panBaseTySV.value;
          panAnchoredSV.value = false;
          twoFingerActiveSV.value = false;
          // Only stamp multi-touch lockout when a real 2+-finger touch occurred, NEVER on 1-finger strokes!
          if (wasMulti) {
            multiTouchEndTimeSV.value = nowWorkletMs();
          }
          if (didPan && e.state === STATE_CANCELLED) {
            runOnJS(callTwoFingerPanEnd)(0, 0, 0, 0, true);
          } else if (didPan) {
            runOnJS(callTwoFingerPanEnd)(dx, dy, e.velocityX, e.velocityY, false);
          }
        });

      // Exact focal-point 2-finger pinch zoom with zero-jump handoff & pointer-swap guard
      const pinchZoom = Gesture.Pinch()
        .onBegin(() => {
          'worklet';
          pinchAnchoredSV.value = false;
          pinchScaleInitSV.value = false;
          pinchActiveSV.value = false;
        })
        .onUpdate((e) => {
          'worklet';
          if (
            !Number.isFinite(e.focalX) ||
            !Number.isFinite(e.focalY) ||
            !Number.isFinite(e.scale) ||
            e.scale <= 0.01
          ) {
            return;
          }
          if (e.numberOfPointers !== 2) {
            pinchAnchoredSV.value = false;
            return;
          }
          pinchActiveSV.value = true;

          if (!pinchScaleInitSV.value) {
            pinchScaleInitSV.value = true;
            pinchInitScaleSV.value = Math.max(e.scale, 0.001);
          }

          if (!wasPinchSV.value) {
            const initDelta = Math.abs(e.scale / pinchInitScaleSV.value - 1);
            if (initDelta <= 0.035) return;
            wasPinchSV.value = true;
            runOnJS(setPullAddReady)(false);
            panAnchoredSV.value = false;
          }

          // Re-anchor cleanly if OS reports a sudden focal jump (e.g., finger index swap)
          if (
            pinchAnchoredSV.value &&
            (Math.abs(e.focalX - prevFocalXSV.value) > 120 ||
              Math.abs(e.focalY - prevFocalYSV.value) > 120)
          ) {
            pinchAnchoredSV.value = false;
          }

          if (!pinchAnchoredSV.value) {
            cancelAnimation(userZoom);
            cancelAnimation(panX);
            cancelAnimation(panY);
            pinchAnchoredSV.value = true;
            pinchStartZoom.value = userZoom.value;
            pinchStartPanX.value = constrainX(panX.value, userZoom.value);
            pinchStartPanY.value = panY.value;
            pinchStartFocalX.value = e.focalX;
            pinchStartFocalY.value = e.focalY;
            pinchStartScaleSV.value = Math.max(e.scale, 0.001);
            prevFocalXSV.value = e.focalX;
            prevFocalYSV.value = e.focalY;
            runOnJS(callAbortSingle)();
          }

          const updated = computePinchCameraUpdate({
            startZoom: pinchStartZoom.value,
            startPanX: pinchStartPanX.value,
            startPanY: pinchStartPanY.value,
            startFocalX: pinchStartFocalX.value,
            startFocalY: pinchStartFocalY.value,
            currFocalX: e.focalX,
            currFocalY: e.focalY,
            pinchScale: e.scale,
            startScale: pinchStartScaleSV.value,
            fitScale: fitScaleSV.value,
            minZoom: MIN_ZOOM,
            maxZoom: MAX_ZOOM,
          });
          userZoom.value = updated.zoom;
          panX.value = constrainX(updated.panX, updated.zoom);
          panY.value = updated.panY;
          prevFocalXSV.value = e.focalX;
          prevFocalYSV.value = e.focalY;
        })
        .onFinalize((e) => {
          'worklet';
          const wasMulti =
            pinchActiveSV.value ||
            pinchAnchoredSV.value ||
            wasPinchSV.value ||
            e.numberOfPointers > 1;
          const didZoom = wasPinchSV.value;
          pinchAnchoredSV.value = false;
          pinchScaleInitSV.value = false;
          wasPinchSV.value = false;
          pinchActiveSV.value = false;
          // Only stamp multi-touch lockout when a real 2+-finger touch occurred, NEVER on 1-finger strokes!
          if (wasMulti) {
            multiTouchEndTimeSV.value = nowWorkletMs();
          }
          if (didZoom) {
            runOnJS(callTwoFingerPanEnd)(0, 0, 0, 0, true);
          }
        });

      // Crisp 2-finger tap Undo (strictly constrained so scrolling never triggers Undo)
      const twoFingerUndoTap = Gesture.Tap()
        .minPointers(2)
        .numberOfTaps(1)
        .maxDistance(12)
        .maxDuration(220)
        .onEnd((_e, success) => {
          'worklet';
          if (success) {
            multiTouchEndTimeSV.value = nowWorkletMs();
            runOnJS(callAbortSingle)();
            runOnJS(callUndoShortcut)();
          }
        });

      return Gesture.Simultaneous(twoFingerUndoTap, pinchZoom, twoFingerPan, singlePointer);
    }, [
      constrainX,
      callSingleBegin,
      callAbortSingle,
      callSingleUpdate,
      callSingleEnd,
      updatePullHint, pullHint, singlePanStartX, singlePanStartY, directPan, panMoved,
      tool, stylusOnlyMode, autoDetectStylus, effectiveStylusDetected,
      callTwoFingerPanEnd,
      callUndoShortcut,
      panX,
      panY,
      twoFingerStartPanX,
      twoFingerStartPanY,
      panAnchoredSV,
      panBaseTxSV,
      panBaseTySV,
      wasPinchSV,
      twoFingerActiveSV,
      pinchActiveSV,
      multiTouchEndTimeSV,
      singleIgnoredSV,
      singleBeganSV,
      singleTokenSV,
      userZoom,
      pinchStartZoom,
      pinchStartPanX,
      pinchStartPanY,
      pinchStartFocalX,
      pinchStartFocalY,
      pinchAnchoredSV,
      pinchScaleInitSV,
      pinchInitScaleSV,
      pinchStartScaleSV,
      prevFocalXSV,
      prevFocalYSV,
      fitScaleSV,
    ]);

    const onLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setViewport({ width, height });
    };

    const activeProfile = isPenTool(tool) ? TOOL_DEFAULTS[tool] : null;
    const lassoLineWidth = useDerivedValue(() => 1 / Math.max(0.1, fitScaleSV.value * userZoom.value));
    const eraserOpacity = useDerivedValue(() => (eraserVisible.value ? 1 : 0));

    // Track page crossings during both dragging and inertial scrolling. Keep
    // this independent of the settled camera so prefetch never changes selection.
    const [range, setRange] = useState({ first: 0, last: 0 });
    const ends = useMemo(() => pageEnds(worldLayout.rects, viewMode), [worldLayout.rects, viewMode]);
    useAnimatedReaction(
      () => {
        if (modeSV.value === 'single' || !ends.length) return null;
        const horizontal = modeSV.value === 'horizontal';
        return visiblePageRange(
          ends,
          horizontal ? panX.value : panY.value,
          horizontal ? viewportWSV.value : viewportHSV.value,
          fitScaleSV.value * userZoom.value,
        );
      },
      (next, previous) => {
        if (next && (next.first !== previous?.first || next.last !== previous?.last)) {
          runOnJS(setRange)(next);
        }
      },
    );

    const first = viewMode === 'single' ? currentPageIndex : Math.min(range.first, pages.length - 1);
    const last = viewMode === 'single' ? currentPageIndex : Math.min(range.last, pages.length - 1);
    useEffect(() => {
      if (first >= 0) onPrefetchPages(first, last);
    }, [first, last, pages.length, onPrefetchPages]);

    // Mount the buffered layers, including useImage, before they enter the viewport.
    const visibleRects = useMemo(
      () => viewMode === 'single' ? worldLayout.rects : bufferedPages(worldLayout.rects, first, last),
      [viewMode, worldLayout.rects, first, last],
    );

    const selectedStrokeSet = useMemo(
      () => (lassoSelection ? new Set(lassoSelection.strokeIds) : null),
      [lassoSelection],
    );
    const selectedObjectSet = useMemo(
      () => (lassoSelection ? new Set(lassoSelection.objectIds) : null),
      [lassoSelection],
    );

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
        const paper = getEffectivePaperPalette(pageMeta.background, smartDarkMode);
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
    }, [
      viewport.width,
      baseFit.scale,
      cameraSnapshot,
      visibleRects,
      pages,
      objectsByPageId,
      smartDarkMode,
    ]);

    const finalRect = worldLayout.rects[worldLayout.rects.length - 1];
    const lastBottom = finalRect ? finalRect.y + finalRect.height : 0;
    const scrollbar = useDerivedValue(() => {
      const horizontal = modeSV.value === 'horizontal';
      const w = viewportWSV.value, h = viewportHSV.value;
      const bounds = computeCameraBounds({
        totalWidth: totalWidthSV.value, totalHeight: totalHeightSV.value,
        pageWidth: pageWidthSV.value, verticalEndPadding: required + 4,
        viewportWidth: w, viewportHeight: h, fitScale: fitScaleSV.value,
        zoom: userZoom.value, viewMode: modeSV.value,
      });
      const start = horizontal ? bounds.maxPanX : bounds.maxPanY;
      const end = horizontal ? bounds.minPanX : bounds.minPanY;
      const track = h - controlsBottom - 74;
      const span = horizontal ? w : h;
      const extent = (horizontal ? totalWidthSV.value : totalHeightSV.value) *
        fitScaleSV.value * userZoom.value;
      const thumb = scrollThumb(track, span, extent <= span ? 0 : span + start - end,
        horizontal ? panX.value : panY.value, start, end);
      return { ...thumb, start, end, track };
    });
    const thumbStart = useSharedValue(0);
    const draggingThumb = useSharedValue(false);
    const thumbStyle = useAnimatedStyle(() => ({
      height: scrollbar.value.height,
      transform: [{ translateY: scrollbar.value.offset }],
    }));
    const handleStyle = useAnimatedStyle(() => ({
      width: draggingThumb.value ? 10 : 6,
      opacity: draggingThumb.value ? 1 : 0.75,
    }));
    const thumbGesture = useMemo(() => Gesture.Pan()
      .maxPointers(1)
      .minDistance(0)
      .onBegin(() => {
        'worklet';
        cancelAnimation(panX);
        cancelAnimation(panY);
        cancelAnimation(userZoom);
        thumbStart.value = scrollbar.value.offset;
        draggingThumb.value = true;
      })
      .onUpdate((e) => {
        'worklet';
        const { track, height, start, end } = scrollbar.value;
        const pan = panFromThumb(thumbStart.value + e.translationY, track, height, start, end);
        if (modeSV.value === 'horizontal') panX.value = pan;
        else panY.value = pan;
      })
      .onFinalize(() => {
        'worklet';
        draggingThumb.value = false;
        runOnJS(syncCameraSnapshotJS)(userZoom.value, panX.value, panY.value);
      }), [panX, panY, userZoom, modeSV, scrollbar, thumbStart, draggingThumb, syncCameraSnapshotJS]);
    const paperWidth = finalRect?.width ?? 0;
    const hintStyle = useAnimatedStyle(() => {
      const scale = fitScaleSV.value * userZoom.value;
      const edge = panY.value + lastBottom * scale;
      return {
        paddingHorizontal: pageHintInset(viewport.width, paperWidth * scale),
        transform: [{ translateY: pageHintOffset(edge, viewport.height, required) }],
      };
    });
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
                const isLassoPage = lassoSelection?.pageId === pageMeta.id;
                return (
                  <SkiaSinglePageLayer
                    key={pageMeta.id}
                    page={pageMeta}
                    rect={rect}
                    strokes={strokesByPageId[pageMeta.id] ?? []}
                    objects={objectsByPageId[pageMeta.id] ?? []}
                    selectedStrokeIds={isLassoPage ? selectedStrokeSet : null}
                    selectedObjectIds={isLassoPage ? selectedObjectSet : null}
                    lassoPreviewTransform={lassoPreviewTransform}
                    smartDarkMode={smartDarkMode}
                  />
                );
              })}

              {props.hostPageId &&
                visibleRects.map((rect) =>
                  rect.pageId === props.hostPageId ? (
                    <Rect
                      key={rect.pageId}
                      x={rect.x}
                      y={rect.y}
                      width={rect.width}
                      height={rect.height}
                      color="#168C78"
                      style="stroke"
                      strokeWidth={5}
                    />
                  ) : null,
                )}
              {/* Layer 2: Live in-progress stroke on UI thread (with live Dotted/Dashed/Neon/Outline preview) */}
              {activeProfile ? (
                <Group>
                  {inkEffect === 'neon' && tool !== 'highlighter' ? (
                    <>
                      <Path
                        path={activeSkPath}
                        style="stroke"
                        color={color}
                        opacity={0.55}
                        strokeWidth={strokeWidth * 2.5}
                        strokeCap="round"
                        strokeJoin="round"
                      >
                        <BlurMask blur={Math.max(3, strokeWidth)} style="normal" />
                      </Path>
                      <Path
                        path={activeSkPath}
                        style="stroke"
                        color="#FFFFFF"
                        opacity={0.92}
                        strokeWidth={Math.max(1.2, strokeWidth * 0.5)}
                        strokeCap="round"
                        strokeJoin="round"
                      />
                    </>
                  ) : (
                    <Path
                      path={activeSkPath}
                      style={liveOutline ? 'fill' : 'stroke'}
                      color={
                        inkEffect === 'rainbow' && tool !== 'highlighter'
                          ? '#FF4D9D'
                          : adaptStrokeColorForSmartDark(
                              color,
                              activePage?.background ?? 'white',
                              smartDarkMode,
                            )
                      }
                      opacity={
                        tool === 'highlighter' && smartDarkMode && activePage?.background !== 'dark'
                          ? 0.36
                          : activeProfile.opacity
                      }
                      strokeWidth={
                        inkEffect === 'outline' && tool !== 'highlighter'
                          ? Math.max(strokeWidth * 1.85, strokeWidth + 3)
                          : strokeWidth
                      }
                      strokeCap={tool === 'highlighter' ? 'square' : 'round'}
                      strokeJoin="round"
                      blendMode={
                        tool === 'highlighter' && smartDarkMode && activePage?.background !== 'dark'
                          ? 'srcOver'
                          : activeProfile.blendMode === 'multiply'
                            ? 'multiply'
                            : 'srcOver'
                      }
                    >
                      {inkEffect === 'rainbow' && tool !== 'highlighter' ? (
                        <LinearGradient start={rainbowStart} end={rainbowEnd} colors={RAINBOW_SPECTRUM_HEX} />
                      ) : (inkEffect === 'dotted' || inkEffect === 'dashed') && tool !== 'highlighter' ? (
                        <DashPathEffect intervals={dashIntervals(inkEffect, strokeWidth)} />
                      ) : null}
                    </Path>
                  )}
                </Group>
              ) : null}

              {/* Layer 3: Live freeform Lasso path */}
              <Path
                path={activeLassoSkPath}
                style="stroke"
                color="#E2556E"
                strokeWidth={lassoLineWidth}
                strokeCap="round"
                strokeJoin="round"
              >
                <DashPathEffect intervals={[6, 5]} />
              </Path>

              {/* Layer 4: Live-gliding Lasso selection bounding box + resize handle */}
              {selectionWorldInfo ? (
                <Group transform={lassoPreviewTransform}>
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
                    strokeWidth={lassoLineWidth}
                  >
                    <DashPathEffect intervals={[6, 4]} />
                  </Rect>
                  <Circle
                    cx={selectionWorldInfo.worldBBox.maxX}
                    cy={selectionWorldInfo.worldBBox.maxY}
                    r={10}
                    color="#FFFFFF"
                    style="fill"
                  />
                  <Circle
                    cx={selectionWorldInfo.worldBBox.maxX}
                    cy={selectionWorldInfo.worldBBox.maxY}
                    r={10}
                    color="#E2556E"
                    style="stroke"
                    strokeWidth={2.4}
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

              {/* Layer 6: Glowing ephemeral Laser Pointer trails (auto-fade after laserDurationMs) */}
              {laserTrails.map((trail) => {
                if (trail.points.length === 0) return null;
                const fadeDur = Math.max(laserDurationMs, 350);
                const alpha =
                  trail.liftedAt !== null
                    ? Math.max(0, 1 - Math.max(0, laserFrameNow - trail.liftedAt) / fadeDur)
                    : 1;
                if (alpha <= 0.01) return null;
                const svgD = buildSmoothCenterlineSvgPath(
                  trail.points.map((pt) => ({
                    x: pt.x,
                    y: pt.y,
                    pressure: 0.5,
                    tilt: 0,
                    t: pt.t,
                  })),
                );
                const skLaserPath = svgD ? Skia.Path.MakeFromSVGString(svgD) : null;
                const head = trail.points[trail.points.length - 1]!;
                return (
                  <Group key={trail.id}>
                    {skLaserPath ? (
                      <>
                        <Path
                          path={skLaserPath}
                          style="stroke"
                          color={trail.color}
                          strokeWidth={trail.width * 3.2}
                          strokeCap="round"
                          strokeJoin="round"
                          opacity={alpha * 0.44}
                        >
                          <BlurMask blur={trail.width * 2} style="normal" />
                        </Path>
                        <Path
                          path={skLaserPath}
                          style="stroke"
                          color="#FFFFFF"
                          strokeWidth={trail.width}
                          strokeCap="round"
                          strokeJoin="round"
                          opacity={alpha * 0.94}
                        />
                      </>
                    ) : null}
                    {trail.liftedAt === null ? (
                      <>
                        <Circle
                          cx={head.x}
                          cy={head.y}
                          r={trail.width * 2.35}
                          color={trail.color}
                          opacity={0.45}
                        >
                          <BlurMask blur={trail.width * 1.5} style="normal" />
                        </Circle>
                        <Circle cx={head.x} cy={head.y} r={trail.width} color="#FFFFFF" />
                      </>
                    ) : null}
                  </Group>
                );
              })}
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

        <GestureDetector gesture={thumbGesture}>
          <Animated.View
            testID="scroll-thumb"
            style={[{
              position: 'absolute', right: insets.right, top: 12, width: 44,
              alignItems: 'flex-end', paddingRight: 5,
            }, thumbStyle]}
          >
            <Animated.View style={[{
              height: '100%', backgroundColor: hintColor, borderRadius: 5,
            }, handleStyle]} />
          </Animated.View>
        </GestureDetector>
        {!props.hideAddPage &&
        finalRect &&
        (viewMode === 'vertical' || currentPageIndex === pages.length - 1) ? (
          <Animated.View pointerEvents="box-none" style={[styles.hintAnchor, hintStyle]}>
            <AddPageFooter
              width={viewport.width}
              controlsBottom={controlsBottom}
              color={hintColor}
              background={hintBackground}
              nextPage={pages.length + 1}
              horizontal={viewMode === 'horizontal'}
              ready={pullAddReady}
              onAdd={onPullAddPage}
            />
          </Animated.View>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  hintAnchor: { position: 'absolute', top: 0, left: 0, right: 0 },
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  canvas: {
    flex: 1,
  },
  pageTag: {
    position: 'absolute',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(26, 27, 32, 0.14)',
  },
  pageTagText: {
    fontSize: 10,
    fontWeight: typography.weight.semibold,
    color: 'rgba(26, 27, 32, 0.72)',
    fontVariant: ['tabular-nums'],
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
});
