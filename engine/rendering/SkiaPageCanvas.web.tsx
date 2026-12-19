/**
 * Web preview fallback canvas for "I Love Notes" (used ONLY when running `npm run web`).
 * Uses crisp vector SVG rendering + Pointer Events (supporting mouse, touch, and pen
 * pointerType) sharing 100% of the same smoothing, ribbon, and eraser engine math.
 * Native iOS and Android dev builds always use `SkiaPageCanvas.tsx` (GPU Skia).
 */

import React, { useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { createId } from '../../data/models/id';
import type { PenToolType, Stroke, StrokePoint } from '../../data/models/types';
import { PAPER_PALETTES } from '../../ui/theme/tokens';
import { decidePointerAction, isPenTool, type PointerKind } from '../gestures/palmRejection';
import { applyPrecisionEraser, applyStrokeEraser } from '../ink/eraser';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  computeStrokeBBox,
  outlineToSvgPath,
  simplifyPoints,
  simulatePressureFromVelocity,
  smoothStrokePoints,
  snapToStraightLine,
  TOOL_DEFAULTS,
  type Point2D,
} from '../ink/smoothing';
import type { SkiaPageCanvasHandle, SkiaPageCanvasProps } from './SkiaPageCanvas';

export const SkiaPageCanvas = React.forwardRef<SkiaPageCanvasHandle, SkiaPageCanvasProps>(
  function SkiaPageCanvasWeb(props, ref) {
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
      onStylusDetected,
      onZoomChange,
      canvasBgColor,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [livePoints, setLivePoints] = useState<StrokePoint[]>([]);
    const [eraserPos, setEraserPos] = useState<Point2D | null>(null);
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);

    const activeModeRef = useRef<'draw' | 'erase' | 'pan' | 'ignore'>('ignore');
    const panOriginRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(
      null,
    );
    const strokeStartRef = useRef<number>(0);
    const lastPressureRef = useRef<number>(0.55);
    const eraseBeforeRef = useRef<Stroke[] | null>(null);
    const eraseCurrentRef = useRef<Stroke[]>(strokes);
    const lastErasePtRef = useRef<Point2D | null>(null);
    const strokesRef = useRef(strokes);
    strokesRef.current = strokes;

    const baseFit = useMemo(() => {
      if (viewport.width <= 0 || viewport.height <= 0) {
        return { scale: 1, offsetX: 0, offsetY: 0 };
      }
      const pad = 24;
      const scale = Math.min(
        Math.max(viewport.width - pad * 2, 100) / page.width,
        Math.max(viewport.height - pad * 2, 100) / page.height,
      );
      return {
        scale,
        offsetX: (viewport.width - page.width * scale) * 0.5,
        offsetY: (viewport.height - page.height * scale) * 0.5,
      };
    }, [viewport.width, viewport.height, page.width, page.height]);

    useImperativeHandle(
      ref,
      () => ({
        resetZoom: () => {
          setZoom(1);
          setPan({ x: 0, y: 0 });
          onZoomChange?.(100);
        },
        zoomBy: (factor: number) => {
          setZoom((prev) => {
            const next = Math.max(0.5, Math.min(4.0, prev * factor));
            onZoomChange?.(Math.round(next * 100));
            return next;
          });
        },
      }),
      [onZoomChange],
    );

    const screenToPage = useCallback(
      (sx: number, sy: number): Point2D => {
        const totalScale = baseFit.scale * zoom;
        const tx = baseFit.offsetX * zoom + pan.x;
        const ty = baseFit.offsetY * zoom + pan.y;
        return {
          x: (sx - tx) / (totalScale || 1),
          y: (sy - ty) / (totalScale || 1),
        };
      },
      [baseFit, zoom, pan],
    );

    const onLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setViewport({ width, height });
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const kind: PointerKind =
        e.pointerType === 'pen' ? 'stylus' : e.pointerType === 'mouse' ? 'mouse' : 'touch';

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
      activeModeRef.current = action;
      e.currentTarget.setPointerCapture?.(e.pointerId);

      if (action === 'pan') {
        panOriginRef.current = { x: sx, y: sy, startPanX: pan.x, startPanY: pan.y };
        return;
      }
      if (action === 'ignore') return;

      const pt = screenToPage(sx, sy);
      if (action === 'erase') {
        eraseBeforeRef.current = strokesRef.current;
        eraseCurrentRef.current = strokesRef.current;
        lastErasePtRef.current = pt;
        setEraserPos(pt);
        return;
      }

      strokeStartRef.current = Date.now();
      const pressure = e.pressure > 0.01 && e.pressure <= 1 ? e.pressure : 0.55;
      lastPressureRef.current = pressure;
      setLivePoints([{ x: pt.x, y: pt.y, pressure, tilt: 0, t: 0 }]);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = activeModeRef.current;
      if (mode === 'ignore') return;

      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (mode === 'pan' && panOriginRef.current) {
        setPan({
          x: panOriginRef.current.startPanX + (sx - panOriginRef.current.x),
          y: panOriginRef.current.startPanY + (sy - panOriginRef.current.y),
        });
        return;
      }

      const pt = screenToPage(sx, sy);
      if (mode === 'erase') {
        setEraserPos(pt);
        const prev = lastErasePtRef.current ?? pt;
        lastErasePtRef.current = pt;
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
            { radius: eraserRadius, highlighterOnly: eraserHighlighterOnly },
            () => createId('stk'),
          );
          if (res.changed) {
            eraseCurrentRef.current = res.nextStrokes;
            onLiveErasePreview(res.nextStrokes);
          }
        }
        return;
      }

      const dt = Date.now() - strokeStartRef.current;
      setLivePoints((prev) => {
        const last = prev.length > 0 ? prev[prev.length - 1]! : null;
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.8) return prev;
        const pressure =
          e.pressure > 0.01 && e.pressure <= 1 && e.pointerType === 'pen'
            ? e.pressure
            : simulatePressureFromVelocity(last, { x: pt.x, y: pt.y, t: dt }, lastPressureRef.current);
        lastPressureRef.current = pressure;
        return [...prev, { x: pt.x, y: pt.y, pressure, tilt: 0, t: dt }];
      });
    };

    const handlePointerUp = () => {
      const mode = activeModeRef.current;
      activeModeRef.current = 'ignore';
      panOriginRef.current = null;

      if (mode === 'erase') {
        setEraserPos(null);
        lastErasePtRef.current = null;
        if (eraseBeforeRef.current && eraseBeforeRef.current !== eraseCurrentRef.current) {
          onCommitEraseBatch(eraseBeforeRef.current, eraseCurrentRef.current);
        }
        eraseBeforeRef.current = null;
        return;
      }

      if (mode === 'draw') {
        setLivePoints((rawPoints) => {
          if (rawPoints.length > 0 && isPenTool(tool)) {
            const penTool: PenToolType = tool;
            const profile = TOOL_DEFAULTS[penTool];
            const isStraight = penTool === 'highlighter' && highlighterStraightAssist && rawPoints.length >= 2;
            const pts = isStraight
              ? snapToStraightLine(rawPoints)
              : simplifyPoints(smoothStrokePoints(rawPoints, profile.smoothingStrength), 0.35);

            onCommitStroke({
              id: createId('stk'),
              tool: penTool,
              color,
              width: strokeWidth,
              opacity: profile.opacity,
              blendMode: profile.blendMode,
              points: pts,
              bbox: computeStrokeBBox(pts, strokeWidth * 1.5),
              createdAt: strokeStartRef.current || Date.now(),
              isStraight,
            });
          }
          return [];
        });
      }
    };

    const paper = PAPER_PALETTES[page.background] ?? PAPER_PALETTES.white;
    const totalScale = baseFit.scale * zoom;
    const tx = baseFit.offsetX * zoom + pan.x;
    const ty = baseFit.offsetY * zoom + pan.y;

    const liveSvg = useMemo(() => {
      if (livePoints.length === 0) return '';
      if (tool === 'highlighter' && highlighterStraightAssist) {
        return buildSmoothCenterlineSvgPath(snapToStraightLine(livePoints));
      }
      return buildSmoothCenterlineSvgPath(livePoints);
    }, [livePoints, tool, highlighterStraightAssist]);

    const step = Math.max(page.lineSpacing || 28, 12);

    return (
      <View
        style={[styles.container, { backgroundColor: canvasBgColor }]}
        onLayout={onLayout}
        testID="editor-canvas"
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ width: '100%', height: '100%', touchAction: 'none', cursor: tool === 'pan' ? 'grab' : 'crosshair' }}
        >
          {viewport.width > 0 && viewport.height > 0 ? (
            <Svg width={viewport.width} height={viewport.height}>
              <G transform={`translate(${tx}, ${ty}) scale(${totalScale})`}>
                <Rect x={0} y={0} width={page.width} height={page.height} rx={4} fill={paper.fill} />
                {page.templateId === 'lined'
                  ? Array.from({ length: Math.floor((page.height - 104) / step) + 1 }).map((_, idx) => {
                      const y = 72 + idx * step;
                      return (
                        <Line
                          key={`l_${idx}`}
                          x1={40}
                          y1={y}
                          x2={page.width - 40}
                          y2={y}
                          stroke={paper.lineColor}
                          strokeWidth={0.8}
                        />
                      );
                    })
                  : null}
                {page.templateId === 'lined' ? (
                  <Line x1={76} y1={0} x2={76} y2={page.height} stroke={paper.marginColor} strokeWidth={1} />
                ) : null}
                {page.templateId === 'grid' ? (
                  <>
                    {Array.from({ length: Math.floor(page.width / step) }).map((_, i) => (
                      <Line
                        key={`gx_${i}`}
                        x1={(i + 1) * step}
                        y1={0}
                        x2={(i + 1) * step}
                        y2={page.height}
                        stroke={paper.lineColor}
                        strokeWidth={0.7}
                      />
                    ))}
                    {Array.from({ length: Math.floor(page.height / step) }).map((_, i) => (
                      <Line
                        key={`gy_${i}`}
                        x1={0}
                        y1={(i + 1) * step}
                        x2={page.width}
                        y2={(i + 1) * step}
                        stroke={paper.lineColor}
                        strokeWidth={0.7}
                      />
                    ))}
                  </>
                ) : null}
                {page.templateId === 'dotted'
                  ? Array.from({ length: Math.floor(page.width / step) }).flatMap((_, ix) =>
                      Array.from({ length: Math.floor(page.height / step) }).map((__, iy) => (
                        <Circle
                          key={`d_${ix}_${iy}`}
                          cx={(ix + 1) * step}
                          cy={(iy + 1) * step}
                          r={1.15}
                          fill={paper.dotColor}
                        />
                      )),
                    )
                  : null}

                {strokes.map((st) => {
                  const prof = TOOL_DEFAULTS[st.tool];
                  if (prof.usesVariableWidth) {
                    const d = outlineToSvgPath(buildVariableWidthOutline(st.points, st.width, st.tool));
                    return <Path key={st.id} d={d} fill={st.color} opacity={st.opacity} />;
                  }
                  const d = buildSmoothCenterlineSvgPath(st.points);
                  return (
                    <Path
                      key={st.id}
                      d={d}
                      fill="none"
                      stroke={st.color}
                      strokeWidth={st.width}
                      strokeOpacity={st.opacity}
                      strokeLinecap={st.tool === 'highlighter' ? 'square' : 'round'}
                      strokeLinejoin="round"
                    />
                  );
                })}

                {liveSvg && isPenTool(tool) ? (
                  <Path
                    d={liveSvg}
                    fill="none"
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeOpacity={TOOL_DEFAULTS[tool].opacity}
                    strokeLinecap={tool === 'highlighter' ? 'square' : 'round'}
                    strokeLinejoin="round"
                  />
                ) : null}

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
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
});
