/**
 * High-performance Skia GPU drawing canvas for "I Love Notes" (iOS & Android).
 *
 * Architecture:
 * - Layer 1 (Cached Picture): paper background + vector template + all committed strokes.
 * - Layer 2 (Active UI-Thread Path): live in-progress stroke updated on UI thread via
 *   Reanimated SharedValue so writing latency feels instant at 60/120fps.
 * - Camera Transform: vector Skia <Group> matrix driven by SharedValues, so strokes stay
 *   razor-sharp vector graphics even at 400% zoom!
 * - Gestures: single-pointer ink/erase (with stylus/palm rejection), 2-finger pinch-zoom
 *   + pan, 2-finger tap to Undo, 3-finger swipe left/right to Undo/Redo.
 */

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import {
  Canvas,
  Circle,
  Group,
  Path,
  Picture,
  RoundedRect,
  Shadow,
  Skia,
} from '@shopify/react-native-skia';
import { Directions, Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useDerivedValue, useSharedValue, withSpring } from 'react-native-reanimated';
import { createId } from '../../data/models/id';
import type { PageMetadata, PenToolType, Stroke, StrokePoint, ToolType } from '../../data/models/types';
import {
  classifyPointerType,
  decidePointerAction,
  isPenTool,
} from '../gestures/palmRejection';
import { applyPrecisionEraser, applyStrokeEraser } from '../ink/eraser';
import {
  computeStrokeBBox,
  simplifyPoints,
  simulatePressureFromVelocity,
  smoothStrokePoints,
  snapToStraightLine,
  TOOL_DEFAULTS,
  type Point2D,
} from '../ink/smoothing';
import { buildPagePicture } from './skiaDrawing';

export interface SkiaPageCanvasHandle {
  resetZoom: () => void;
  zoomBy: (factor: number) => void;
}

export interface SkiaPageCanvasProps {
  page: PageMetadata;
  strokes: Stroke[];
  tool: ToolType;
  color: string;
  strokeWidth: number;
  eraserRadius: number;
  eraserHighlighterOnly: boolean;
  highlighterStraightAssist: boolean;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  onCommitStroke: (stroke: Stroke) => void;
  onLiveErasePreview: (nextStrokes: Stroke[]) => void;
  onCommitEraseBatch: (beforeStrokes: Stroke[], afterStrokes: Stroke[]) => void;
  onUndoShortcut: () => void;
  onRedoShortcut: () => void;
  onStylusDetected?: () => void;
  onZoomChange?: (zoomPercent: number) => void;
  canvasBgColor: string;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;

export const SkiaPageCanvas = React.forwardRef<SkiaPageCanvasHandle, SkiaPageCanvasProps>(
  function SkiaPageCanvas(props, ref) {
    const {
      page,
      strokes,
      tool,
      color,
      strokeWidth,
      eraserRadius,
      eraserHighlighterOnly,
      highlighterStraightAssist,
      stylusOnlyMode,
      autoDetectStylus,
      onCommitStroke,
      onLiveErasePreview,
      onCommitEraseBatch,
      onUndoShortcut,
      onRedoShortcut,
      onStylusDetected,
      onZoomChange,
      canvasBgColor,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);

    // Base fit-to-viewport scale & centering offset
    const baseFit = useMemo(() => {
      if (viewport.width <= 0 || viewport.height <= 0) {
        return { scale: 1, offsetX: 0, offsetY: 0 };
      }
      const pad = 24;
      const availW = Math.max(viewport.width - pad * 2, 100);
      const availH = Math.max(viewport.height - pad * 2, 100);
      const scale = Math.min(availW / page.width, availH / page.height);
      const offsetX = (viewport.width - page.width * scale) * 0.5;
      const offsetY = (viewport.height - page.height * scale) * 0.5;
      return { scale, offsetX, offsetY };
    }, [viewport.width, viewport.height, page.width, page.height]);

    // Camera SharedValues (relative to baseFit)
    const userZoom = useSharedValue(1);
    const panX = useSharedValue(0);
    const panY = useSharedValue(0);
    const savedZoom = useSharedValue(1);
    const savedPanX = useSharedValue(0);
    const savedPanY = useSharedValue(0);

    // Mirror baseFit into SharedValues for UI-thread coordinate transforms
    const fitScaleSV = useSharedValue(1);
    const fitOffsetXSV = useSharedValue(0);
    const fitOffsetYSV = useSharedValue(0);

    useEffect(() => {
      fitScaleSV.value = baseFit.scale;
      fitOffsetXSV.value = baseFit.offsetX;
      fitOffsetYSV.value = baseFit.offsetY;
    }, [baseFit, fitScaleSV, fitOffsetXSV, fitOffsetYSV]);

    // Reset zoom/pan when switching pages
    useEffect(() => {
      userZoom.value = 1;
      panX.value = 0;
      panY.value = 0;
      onZoomChange?.(100);
    }, [page.id, userZoom, panX, panY, onZoomChange]);

    // Active in-progress stroke live SVG path on the UI thread
    const liveSvgPath = useSharedValue('');
    const liveActive = useSharedValue(false);
    const eraserVisible = useSharedValue(false);
    const eraserX = useSharedValue(0);
    const eraserY = useSharedValue(0);

    // Active gesture refs (JS side for full stroke point recording & eraser batching)
    const activePointsRef = useRef<StrokePoint[]>([]);
    const strokeStartTimeRef = useRef<number>(0);
    const lastPressureRef = useRef<number>(0.55);
    const activeModeRef = useRef<'draw' | 'erase' | 'pan' | 'ignore'>('ignore');
    const eraseBeforeRef = useRef<Stroke[] | null>(null);
    const eraseCurrentRef = useRef<Stroke[]>(strokes);
    const lastErasePointRef = useRef<Point2D | null>(null);
    const strokesRef = useRef<Stroke[]>(strokes);
    strokesRef.current = strokes;

    // Layer 1: GPU-cached Skia Picture for committed strokes + paper template
    const committedPicture = useMemo(() => buildPagePicture(page, strokes), [page, strokes]);

    // Layer 2: Derived SkPath for active stroke on UI thread
    const activeSkPath = useDerivedValue(() => {
      const svg = liveSvgPath.value;
      if (!svg) return Skia.Path.Make();
      return Skia.Path.MakeFromSVGString(svg) ?? Skia.Path.Make();
    });

    // Camera matrix applied to Skia <Group> so ink stays razor-sharp up to 400% zoom
    const cameraTransform = useDerivedValue(() => {
      const totalScale = fitScaleSV.value * userZoom.value;
      const tx = fitOffsetXSV.value * userZoom.value + panX.value;
      const ty = fitOffsetYSV.value * userZoom.value + panY.value;
      return [{ translateX: tx }, { translateY: ty }, { scale: totalScale }];
    });

    const emitZoom = useCallback(
      (z: number) => {
        onZoomChange?.(Math.round(z * 100));
      },
      [onZoomChange],
    );

    useImperativeHandle(
      ref,
      () => ({
        resetZoom: () => {
          userZoom.value = withSpring(1, { damping: 20, stiffness: 220 });
          panX.value = withSpring(0, { damping: 20, stiffness: 220 });
          panY.value = withSpring(0, { damping: 20, stiffness: 220 });
          onZoomChange?.(100);
        },
        zoomBy: (factor: number) => {
          const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, userZoom.value * factor));
          userZoom.value = withSpring(next, { damping: 20, stiffness: 220 });
          onZoomChange?.(Math.round(next * 100));
        },
      }),
      [userZoom, panX, panY, onZoomChange],
    );

    const screenToPage = useCallback(
      (sx: number, sy: number): Point2D => {
        const totalScale = baseFit.scale * userZoom.value;
        const tx = baseFit.offsetX * userZoom.value + panX.value;
        const ty = baseFit.offsetY * userZoom.value + panY.value;
        return {
          x: (sx - tx) / (totalScale || 1),
          y: (sy - ty) / (totalScale || 1),
        };
      },
      [baseFit, userZoom, panX, panY],
    );

    // Build fast live centerline SVG string for instant ink feedback
    const updateLivePathFromPoints = useCallback(
      (pts: StrokePoint[]) => {
        if (pts.length === 0) {
          liveSvgPath.value = '';
          return;
        }
        const first = pts[0]!;
        if (pts.length === 1) {
          liveSvgPath.value = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${(first.x + 0.1).toFixed(1)} ${(first.y + 0.1).toFixed(1)}`;
          return;
        }
        if (tool === 'highlighter' && highlighterStraightAssist) {
          const snapped = snapToStraightLine(pts);
          const a = snapped[0]!;
          const b = snapped[snapped.length - 1]!;
          liveSvgPath.value = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
          return;
        }
        let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
        for (let i = 1; i < pts.length - 1; i++) {
          const curr = pts[i]!;
          const next = pts[i + 1]!;
          const mx = (curr.x + next.x) * 0.5;
          const my = (curr.y + next.y) * 0.5;
          d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
        }
        const last = pts[pts.length - 1]!;
        d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
        liveSvgPath.value = d;
      },
      [liveSvgPath, tool, highlighterStraightAssist],
    );

    const handleSingleBegin = useCallback(
      (sx: number, sy: number, pointerType?: number, force?: number) => {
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
        activeModeRef.current = action;

        if (action === 'pan') {
          savedPanX.value = panX.value;
          savedPanY.value = panY.value;
          return;
        }

        if (action === 'ignore') return;

        const pt = screenToPage(sx, sy);

        if (action === 'erase') {
          eraseBeforeRef.current = strokesRef.current;
          eraseCurrentRef.current = strokesRef.current;
          lastErasePointRef.current = pt;
          eraserX.value = pt.x;
          eraserY.value = pt.y;
          eraserVisible.value = true;
          return;
        }

        // Start ink stroke
        const now = Date.now();
        strokeStartTimeRef.current = now;
        const pressure =
          typeof force === 'number' && force > 0.01 && force <= 1 ? force : 0.55;
        lastPressureRef.current = pressure;
        const startPt: StrokePoint = {
          x: pt.x,
          y: pt.y,
          pressure,
          tilt: 0,
          t: 0,
        };
        activePointsRef.current = [startPt];
        liveActive.value = true;
        updateLivePathFromPoints(activePointsRef.current);
      },
      [
        hasDetectedStylus,
        onStylusDetected,
        tool,
        stylusOnlyMode,
        autoDetectStylus,
        savedPanX,
        savedPanY,
        panX,
        panY,
        screenToPage,
        eraserX,
        eraserY,
        eraserVisible,
        liveActive,
        updateLivePathFromPoints,
      ],
    );

    const handleSingleUpdate = useCallback(
      (sx: number, sy: number, tx: number, ty: number, force?: number) => {
        const mode = activeModeRef.current;
        if (mode === 'ignore') return;

        if (mode === 'pan') {
          panX.value = savedPanX.value + tx;
          panY.value = savedPanY.value + ty;
          return;
        }

        const pt = screenToPage(sx, sy);

        if (mode === 'erase') {
          eraserX.value = pt.x;
          eraserY.value = pt.y;
          const prev = lastErasePointRef.current ?? pt;
          lastErasePointRef.current = pt;

          if (tool === 'eraser_stroke') {
            const res = applyStrokeEraser(eraseCurrentRef.current, prev, pt, {
              radius: eraserRadius,
              highlighterOnly: eraserHighlighterOnly,
            });
            if (res.changed) {
              eraseCurrentRef.current = res.remaining;
              onLiveErasePreview(res.remaining);
            }
          } else {
            const res = applyPrecisionEraser(
              eraseCurrentRef.current,
              prev,
              pt,
              {
                radius: eraserRadius,
                highlighterOnly: eraserHighlighterOnly,
              },
              () => createId('stk'),
            );
            if (res.changed) {
              eraseCurrentRef.current = res.nextStrokes;
              onLiveErasePreview(res.nextStrokes);
            }
          }
          return;
        }

        // Append ink point
        const pts = activePointsRef.current;
        const prev = pts.length > 0 ? pts[pts.length - 1]! : null;
        if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.8) {
          return;
        }

        const dt = Date.now() - strokeStartTimeRef.current;
        const pressure =
          typeof force === 'number' && force > 0.01 && force <= 1
            ? force
            : simulatePressureFromVelocity(prev, { x: pt.x, y: pt.y, t: dt }, lastPressureRef.current);
        lastPressureRef.current = pressure;

        pts.push({
          x: pt.x,
          y: pt.y,
          pressure,
          tilt: 0,
          t: dt,
        });
        updateLivePathFromPoints(pts);
      },
      [
        panX,
        panY,
        savedPanX,
        savedPanY,
        screenToPage,
        eraserX,
        eraserY,
        tool,
        eraserRadius,
        eraserHighlighterOnly,
        onLiveErasePreview,
        updateLivePathFromPoints,
      ],
    );

    const handleSingleEnd = useCallback(() => {
      const mode = activeModeRef.current;
      activeModeRef.current = 'ignore';

      if (mode === 'erase') {
        eraserVisible.value = false;
        lastErasePointRef.current = null;
        const before = eraseBeforeRef.current;
        const after = eraseCurrentRef.current;
        eraseBeforeRef.current = null;
        if (before && before !== after) {
          onCommitEraseBatch(before, after);
        }
        return;
      }

      if (mode === 'draw') {
        const rawPoints = activePointsRef.current;
        activePointsRef.current = [];
        liveActive.value = false;
        liveSvgPath.value = '';

        if (rawPoints.length === 0 || !isPenTool(tool)) {
          return;
        }

        const penTool: PenToolType = tool;
        const profile = TOOL_DEFAULTS[penTool];

        let processedPoints: StrokePoint[];
        let isStraight = false;
        if (penTool === 'highlighter' && highlighterStraightAssist && rawPoints.length >= 2) {
          processedPoints = snapToStraightLine(rawPoints);
          isStraight = true;
        } else {
          const smoothed = smoothStrokePoints(rawPoints, profile.smoothingStrength);
          processedPoints = simplifyPoints(smoothed, 0.35);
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
        };
        onCommitStroke(stroke);
      }
    }, [
      eraserVisible,
      onCommitEraseBatch,
      liveActive,
      liveSvgPath,
      tool,
      highlighterStraightAssist,
      color,
      strokeWidth,
      onCommitStroke,
    ]);

    // Gesture definitions
    const composedGesture = useMemo(() => {
      const singlePointer = Gesture.Pan()
        .minPointers(1)
        .maxPointers(1)
        .minDistance(0)
        .onBegin((e) => {
          'worklet';
          runOnJS(handleSingleBegin)(e.x, e.y, e.pointerType, undefined);
        })
        .onUpdate((e) => {
          'worklet';
          runOnJS(handleSingleUpdate)(e.x, e.y, e.translationX, e.translationY, undefined);
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(handleSingleEnd)();
        });

      const twoFingerPan = Gesture.Pan()
        .minPointers(2)
        .maxPointers(2)
        .onBegin(() => {
          'worklet';
          savedPanX.value = panX.value;
          savedPanY.value = panY.value;
        })
        .onUpdate((e) => {
          'worklet';
          panX.value = savedPanX.value + e.translationX;
          panY.value = savedPanY.value + e.translationY;
        });

      const pinchZoom = Gesture.Pinch()
        .onBegin(() => {
          'worklet';
          savedZoom.value = userZoom.value;
          savedPanX.value = panX.value;
          savedPanY.value = panY.value;
        })
        .onUpdate((e) => {
          'worklet';
          const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, savedZoom.value * e.scale));
          const ratio = nextZoom / savedZoom.value;
          // Anchor zoom around pinch focal point
          panX.value = e.focalX - (e.focalX - savedPanX.value) * ratio;
          panY.value = e.focalY - (e.focalY - savedPanY.value) * ratio;
          userZoom.value = nextZoom;
        })
        .onEnd(() => {
          'worklet';
          runOnJS(emitZoom)(userZoom.value);
        });

      const twoFingerUndoTap = Gesture.Tap()
        .minPointers(2)
        .numberOfTaps(1)
        .maxDuration(280)
        .onEnd((_e, success) => {
          'worklet';
          if (success) {
            runOnJS(onUndoShortcut)();
          }
        });

      const threeFingerSwipeUndo = Gesture.Fling()
        .numberOfPointers(3)
        .direction(Directions.LEFT)
        .onEnd((_e, success) => {
          'worklet';
          if (success) {
            runOnJS(onUndoShortcut)();
          }
        });

      const threeFingerSwipeRedo = Gesture.Fling()
        .numberOfPointers(3)
        .direction(Directions.RIGHT)
        .onEnd((_e, success) => {
          'worklet';
          if (success) {
            runOnJS(onRedoShortcut)();
          }
        });

      const navigationGestures = Gesture.Simultaneous(pinchZoom, twoFingerPan);
      const shortcutGestures = Gesture.Race(
        threeFingerSwipeUndo,
        threeFingerSwipeRedo,
        twoFingerUndoTap,
      );

      return Gesture.Simultaneous(shortcutGestures, navigationGestures, singlePointer);
    }, [
      handleSingleBegin,
      handleSingleUpdate,
      handleSingleEnd,
      savedPanX,
      savedPanY,
      savedZoom,
      panX,
      panY,
      userZoom,
      emitZoom,
      onUndoShortcut,
      onRedoShortcut,
    ]);

    const onLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setViewport({ width, height });
    };

    const activeProfile = isPenTool(tool) ? TOOL_DEFAULTS[tool] : null;
    const eraserOpacity = useDerivedValue(() => (eraserVisible.value ? 1 : 0));

    return (
      <View
        style={[styles.container, { backgroundColor: canvasBgColor }]}
        onLayout={onLayout}
        testID="editor-canvas"
      >
        <GestureDetector gesture={composedGesture}>
          <Canvas style={styles.canvas}>
            <Group transform={cameraTransform}>
              {/* Subtle tactile paper drop shadow */}
              <RoundedRect
                x={0}
                y={0}
                width={page.width}
                height={page.height}
                r={4}
                color="#FFFFFF"
              >
                <Shadow dx={0} dy={6} blur={16} color="rgba(26, 27, 32, 0.14)" />
              </RoundedRect>

              {/* Layer 1: GPU-cached Picture of paper template + all committed strokes */}
              <Picture picture={committedPicture} />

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

              {/* Layer 3: Live eraser reticle */}
              <Circle
                cx={eraserX}
                cy={eraserY}
                r={eraserRadius}
                style="stroke"
                strokeWidth={1.5}
                color="#E2556E"
                opacity={eraserOpacity}
              />
            </Group>
          </Canvas>
        </GestureDetector>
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
});
