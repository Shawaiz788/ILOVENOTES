/**
 * Web preview fallback multi-page canvas matching SkiaPageCanvasProps 1:1.
 * Native iOS and Android builds always use `SkiaPageCanvas.tsx` (GPU Skia).
 */

import { pageHintLayout, pageHintOffset } from '../../ui/responsive/pageHint';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddPageFooter } from '../../ui/components/AddPageFooter';
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Image as SvgImage, Line, Path, Rect } from 'react-native-svg';
import { bufferedPages, pageEnds, visiblePageRange } from '../gestures/pageWindow';
import { createId } from '../../data/models/id';
import type {
  ImageObjectPayload,
  PenToolType,
  ShapeObjectPayload,
  Stroke,
  StrokePoint,
  TableObjectPayload,
} from '../../data/models/types';
import { buildShapeSvgPath } from '../ink/shapes';
import {
  computeMultiPageLayout,
  constrainPageX,
  shouldTriggerPullAddPage,
  findPageAtWorldPoint,
  type PageWorldRect,
} from '../gestures/cameraMath';
import { decidePointerAction, isPenTool, type PointerKind } from '../gestures/palmRejection';
import { applyPrecisionEraser, applyStrokeEraser } from '../ink/eraser';
import { computeSelectionBBox, findLassoSelection } from '../ink/lasso';
import { detectScribbleToErase } from '../ink/scribbleDetector';
import {
  buildCenterlineSvgPath,
  buildVariableWidthOutline,
  usesPenOutline,
  computeStrokeBBox,
  outlineToSvgPath,
  simulatePressureFromVelocity,
  stabilizeStroke,
  snapToStraightLine,
  TOOL_DEFAULTS,
  type Point2D,
} from '../ink/smoothing';
import type { SkiaPageCanvasHandle, SkiaPageCanvasProps } from './SkiaPageCanvas';
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from './smartDarkMode';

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
      scribbleToEraseEnabled,
      highlighterStraightAssist,
      stylusOnlyMode,
      autoDetectStylus,
      lassoSelection,
      onSelectLasso,
      onSelectObject,
      onPrefetchPages,
      onPullAddPage,
      onCommitStroke,
      onLiveErasePreview,
      onCommitEraseBatch,
      onScribbleErase,
      onCanvasTapOutside,
      onStylusDetected,
      onZoomChange,
      onCameraChange,
      canvasBgColor,
      controlsBottom = 12,
      hintColor = '#ff8098',
      hintBackground = '#3b222a',
      smartDarkMode = false,
    } = props;

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const level = strokeSmoothingEnabled ? stabilizerLevel : 0;
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [livePoints, setLivePoints] = useState<StrokePoint[]>([]);
    const [liveLasso, setLiveLasso] = useState<Point2D[]>([]);
    const [eraserPos, setEraserPos] = useState<Point2D | null>(null);
    const [hasDetectedStylus, setHasDetectedStylus] = useState(false);

    const worldLayout = useMemo(
      () => computeMultiPageLayout(pages, viewMode, currentPageIndex),
      [pages, viewMode, currentPageIndex],
    );
    const activePage = pages[currentPageIndex] ?? pages[0];
    const activeRectRef = useRef<PageWorldRect | null>(null);
    const activeModeRef = useRef<'draw' | 'erase' | 'lasso' | 'pan' | 'ignore'>('ignore');
    const panOriginRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
    const strokeStartRef = useRef(0);
    const firstSampleTime = useRef(0);
    const eraseBeforeRef = useRef<Stroke[] | null>(null);
    const eraseCurrRef = useRef<Stroke[]>([]);
    const lastEraseRef = useRef<Point2D | null>(null);

    const baseScale = useMemo(() => {
      if (viewport.width <= 0 || viewport.height <= 0 || !activePage) return 1;
      return Math.min(
        Math.max(viewport.width - 48, 120) / activePage.width,
        Math.max(viewport.height - 80, 120) / activePage.height,
      );
    }, [viewport, activePage]);

    const centerX = (viewport.width - (activePage?.width ?? 0) * baseScale * zoom) / 2;
    const originX = constrainPageX(
      centerX + pan.x, viewport.width, worldLayout.totalWidth,
      activePage?.width ?? 0, baseScale * zoom, viewMode,
    );

    const originY = useMemo(() => {
      if (!activePage || viewport.height <= 0) return 0;
      return 32 + pan.y;
    }, [activePage, viewport.height, pan.y]);

    useImperativeHandle(
      ref,
      () => ({
        resetZoom: () => {
          setZoom(1);
          const rect = worldLayout.rects.find((r) => r.pageIndex === currentPageIndex);
          setPan({ x: -(rect?.x ?? 0) * baseScale, y: -(rect?.y ?? 0) * baseScale });
          onZoomChange?.(100);
        },
        zoomBy: (factor: number) => {
          setZoom((prev) => {
            const next = Math.max(0.5, Math.min(4.5, prev * factor));
            onZoomChange?.(Math.round(next * 100));
            return next;
          });
        },
        scrollToPage: (index) => {
          const rect = worldLayout.rects.find((r) => r.pageIndex === index);
          if (!rect) return;
          setZoom(1);
          setPan({ x: -rect.x * baseScale, y: -rect.y * baseScale });
          onZoomChange?.(100);
        },
      }),
      [onZoomChange, worldLayout, baseScale, currentPageIndex],
    );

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
      onCameraChange?.(
        { zoom, panX: originX, panY: originY, fitScale: baseScale },
        worldLayout,
        { width, height },
      );
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      onCanvasTapOutside?.();
      const rectEl = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rectEl.left;
      const sy = e.clientY - rectEl.top;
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
      e.currentTarget.setPointerCapture?.(e.pointerId);

      if (action === 'pan') {
        activeModeRef.current = 'pan';
        panOriginRef.current = { x: sx, y: sy, px: originX - centerX, py: pan.y };
        return;
      }
      const worldPt = screenToWorld(sx, sy);
      const hit = findPageAtWorldPoint(worldPt.x, worldPt.y, worldLayout.rects, 24);
      if (!hit || action === 'ignore') {
        activeModeRef.current = 'ignore';
        return;
      }
      activeRectRef.current = hit.rect;
      const local = { x: hit.localX, y: hit.localY };

      // Allow tapping an image, table, or shape directly on web preview too
      const pageObjs = objectsByPageId[hit.rect.pageId] ?? [];
      const tappedObj = pageObjs.find(
        (o) =>
          (o.type === 'image' || o.type === 'table' || o.type === 'shape') &&
          local.x >= o.transform.x &&
          local.x <= o.transform.x + o.transform.width &&
          local.y >= o.transform.y &&
          local.y <= o.transform.y + o.transform.height,
      );
      if (tappedObj && action === 'lasso') {
        onSelectObject({ pageId: hit.rect.pageId, objectId: tappedObj.id });
        return;
      }

      if (action === 'lasso') {
        activeModeRef.current = 'lasso';
        setLiveLasso([local]);
        return;
      }
      if (action === 'erase') {
        activeModeRef.current = 'erase';
        const curr = strokesByPageId[hit.rect.pageId] ?? [];
        eraseBeforeRef.current = curr;
        eraseCurrRef.current = curr;
        lastEraseRef.current = local;
        setEraserPos({ x: hit.rect.x + local.x, y: hit.rect.y + local.y });
        return;
      }
      activeModeRef.current = 'draw';
      strokeStartRef.current = Date.now();
      firstSampleTime.current = e.timeStamp;
      setLivePoints([{ x: local.x, y: local.y, pressure: 0.55, tilt: 0, t: 0 }]);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = activeModeRef.current;
      if (mode === 'ignore') return;
      const rectEl = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rectEl.left;
      const sy = e.clientY - rectEl.top;

      if (mode === 'pan' && panOriginRef.current) {
        setPan({
          x: constrainPageX(
            centerX + panOriginRef.current.px + sx - panOriginRef.current.x,
            viewport.width, worldLayout.totalWidth, activePage?.width ?? 0,
            totalScale, viewMode,
          ) - centerX,
          y: panOriginRef.current.py + (sy - panOriginRef.current.y),
        });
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
        setLiveLasso((prev) => [...prev, local]);
        return;
      }
      if (mode === 'erase') {
        setEraserPos({ x: r.x + local.x, y: r.y + local.y });
        const prev = lastEraseRef.current ?? local;
        lastEraseRef.current = local;
        if (tool === 'eraser_stroke') {
          const res = applyStrokeEraser(eraseCurrRef.current, prev, local, {
            radius: eraserRadius,
            highlighterOnly: eraserHighlighterOnly,
          });
          if (res.changed) {
            eraseCurrRef.current = res.remaining;
            onLiveErasePreview(r.pageId, res.remaining);
          }
        } else {
          const res = applyPrecisionEraser(
            eraseCurrRef.current,
            prev,
            local,
            { radius: eraserRadius, highlighterOnly: eraserHighlighterOnly },
            () => createId('stk'),
          );
          if (res.changed) {
            eraseCurrRef.current = res.nextStrokes;
            onLiveErasePreview(r.pageId, res.nextStrokes);
          }
        }
        return;
      }
      const dt = e.timeStamp - firstSampleTime.current;
      setLivePoints((prev) => {
        const last = prev[prev.length - 1] ?? null;
        if (last && local.x === last.x && local.y === last.y) return prev;
        const p = simulatePressureFromVelocity(last, { x: local.x, y: local.y, t: dt }, last?.pressure, totalScale);
        return [...prev, { x: local.x, y: local.y, pressure: p, tilt: 0, t: dt }];
      });
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
      const mode = activeModeRef.current;
      activeModeRef.current = 'ignore';
      const start = panOriginRef.current;
      panOriginRef.current = null;
      if (mode === 'pan' && start && event.type === 'pointerup') {
        const dragDeltaX = pan.x - start.px;
        const dragDeltaY = pan.y - start.py;
        if (shouldTriggerPullAddPage({
          viewMode, pageCount: pages.length, wasPinch: false, dragDeltaX, dragDeltaY,
          viewport, layout: worldLayout, scale: totalScale, panX: originX, panY: originY,
        })) onPullAddPage();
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
        if (eraseBeforeRef.current && eraseBeforeRef.current !== eraseCurrRef.current) {
          onCommitEraseBatch(r.pageId, eraseBeforeRef.current, eraseCurrRef.current);
        }
        eraseBeforeRef.current = null;
        return;
      }
      if (mode === 'draw' && r) {
        const raw = livePoints;
        setLivePoints([]);
        if (raw.length === 0 || !isPenTool(tool)) return;
        if (scribbleToEraseEnabled && tool !== 'highlighter') {
          const sc = detectScribbleToErase(raw, strokesByPageId[r.pageId] ?? []);
          if (sc.isScribble && sc.erasedStrokeIds.length > 0) {
            onScribbleErase(r.pageId, sc.erasedStrokeIds);
            return;
          }
        }
        const penTool: PenToolType = tool;
        const prof = TOOL_DEFAULTS[penTool];
        const isStraight = penTool === 'highlighter' && highlighterStraightAssist && raw.length >= 2;
        const pts = isStraight
          ? snapToStraightLine(raw)
          : stabilizeStroke(raw, level);

        onCommitStroke(r.pageId, {
          id: createId('stk'),
          tool: penTool,
          color,
          width: strokeWidth,
          opacity: prof.opacity,
          blendMode: prof.blendMode,
          points: pts,
          bbox: computeStrokeBBox(pts, strokeWidth * 1.5),
          createdAt: strokeStartRef.current || Date.now(),
          isStraight,
          nibVersion: penTool === 'highlighter' ? undefined : 2,
          raw: !isStraight && level <= 0 ? true : undefined,
          inkEffect: penTool === 'highlighter' ? 'solid' : inkEffect,
        });
      }
    };

    const previewPoints = stabilizeStroke(livePoints, level);
    const previewOutline = isPenTool(tool) && TOOL_DEFAULTS[tool].usesVariableWidth;
    const totalScale = baseScale * zoom;
    const ends = useMemo(() => pageEnds(worldLayout.rects, viewMode), [worldLayout.rects, viewMode]);
    const horizontal = viewMode === 'horizontal';
    const { first, last } = viewMode === 'single'
      ? { first: currentPageIndex, last: currentPageIndex }
      : visiblePageRange(
          ends, horizontal ? originX : originY,
          horizontal ? viewport.width : viewport.height, totalScale,
        );
    useEffect(() => {
      if (pages.length) onPrefetchPages(first, last);
    }, [first, last, pages.length, onPrefetchPages]);
    const visibleRects = viewMode === 'single'
      ? worldLayout.rects
      : bufferedPages(worldLayout.rects, first, last);

    const insets = useSafeAreaInsets();
    const required = pageHintLayout(viewport.width - insets.left - insets.right, controlsBottom).height;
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
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
          {viewport.width > 0 && viewport.height > 0 ? (
            <Svg width={viewport.width} height={viewport.height}>
              <G transform={`translate(${originX}, ${originY}) scale(${totalScale})`}>
                {visibleRects.map((rect) => {
                  const pageMeta = pages[rect.pageIndex];
                  if (!pageMeta) return null;
                  const paper = getEffectivePaperPalette(pageMeta.background, smartDarkMode);
                  const strokes = strokesByPageId[rect.pageId] ?? [];
                  const objects = objectsByPageId[rect.pageId] ?? [];
                  const selBox =
                    lassoSelection && lassoSelection.pageId === rect.pageId
                      ? computeSelectionBBox(
                          strokes,
                          objects,
                          lassoSelection.strokeIds,
                          lassoSelection.objectIds,
                        )
                      : null;

                  return (
                    <G key={rect.pageId} transform={`translate(${rect.x}, ${rect.y})`}>
                      <Rect
                        x={0}
                        y={0}
                        width={rect.width}
                        height={rect.height}
                        rx={3}
                        fill={paper.fill}
                        stroke={paper.borderColor}
                        strokeWidth={0.9}
                      />
                      {objects.map((obj) => {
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

                      {strokes.map((st) => {
                        const strokeCol = adaptStrokeColorForSmartDark(
                          st.color,
                          pageMeta.background,
                          smartDarkMode,
                        );
                        if (usesPenOutline(st)) {
                          const outline = buildVariableWidthOutline(
                            st.points, st.width, st.tool, st.raw, st.nibVersion === 2,
                          );
                          const d = outlineToSvgPath(outline, !st.raw);
                          return <Path key={st.id} d={d} fill={strokeCol} opacity={st.opacity} />;
                        }
                        return (
                          <Path
                            key={st.id}
                            d={buildCenterlineSvgPath(st.points, st.raw)}
                            fill="none"
                            stroke={strokeCol}
                            strokeWidth={st.width}
                            strokeOpacity={st.opacity}
                            strokeLinecap={st.tool === 'highlighter' ? 'square' : 'round'}
                            strokeLinejoin="round"
                          />
                        );
                      })}

                      {selBox ? (
                        <Rect
                          x={selBox.minX}
                          y={selBox.minY}
                          width={selBox.maxX - selBox.minX}
                          height={selBox.maxY - selBox.minY}
                          fill="rgba(226, 85, 110, 0.06)"
                          stroke="#E2556E"
                          strokeDasharray="6 4"
                          strokeWidth={1.6}
                        />
                      ) : null}
                    </G>
                  );
                })}

                {livePoints.length > 0 && activeRectRef.current && isPenTool(tool) ? (
                  <Path
                    x={activeRectRef.current.x}
                    y={activeRectRef.current.y}
                    d={previewOutline
                      ? outlineToSvgPath(buildVariableWidthOutline(previewPoints, strokeWidth, tool, level <= 0), level > 0)
                      : buildCenterlineSvgPath(previewPoints, level <= 0)}
                    fill={previewOutline ? color : 'none'}
                    fillOpacity={TOOL_DEFAULTS[tool].opacity}
                    stroke={previewOutline ? 'none' : color}
                    strokeWidth={strokeWidth}
                    strokeOpacity={TOOL_DEFAULTS[tool].opacity}
                    strokeLinecap={tool === 'highlighter' ? 'square' : 'round'}
                    strokeLinejoin="round"
                  />
                ) : null}

                {eraserPos ? (
                  <Circle cx={eraserPos.x} cy={eraserPos.y} r={eraserRadius} fill="none" stroke="#E2556E" strokeWidth={1.5} />
                ) : null}
              </G>
            </Svg>
          ) : null}
        </div>
        {finalRect && (viewMode === 'vertical' || currentPageIndex === pages.length - 1) ? (
          <View pointerEvents="box-none" style={[styles.hintAnchor, {top: offset}]}>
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
