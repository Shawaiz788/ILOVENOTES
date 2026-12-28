/**
 * Lightweight, 60fps miniature renderer for a notebook's first page.
 * Renders real PDF bitmaps, vector paper templates, handwritten strokes,
 * shapes, tables, images, and vector stickers accurately at any thumbnail size.
 */

import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type {
  ImageObjectPayload,
  PageContent,
  PageMetadata,
  PaperBackgroundId,
  PaperTemplateId,
  ShapeObjectPayload,
  StickerObjectPayload,
  Stroke,
  TableObjectPayload,
} from '../../data/models/types';
import { buildShapeSvgPath } from '../../engine/ink/shapes';
import { buildCenterlineSvgPath } from '../../engine/ink/smoothing';
import { getStickerById } from '../../engine/ink/stickers';
import { PAPER_PALETTES, radii } from '../theme/tokens';
import { StickerSvg } from './StickerSvg';

const MAX_PREVIEW_STROKES = 160;

export interface FirstPagePreviewProps {
  page?: PageMetadata | null;
  content?: PageContent | null;
  fallbackBackground?: PaperBackgroundId;
  fallbackTemplateId?: PaperTemplateId;
  compact?: boolean;
  fullDetail?: boolean;
}

function thinPointsForThumbnail(stroke: Stroke) {
  const pts = stroke.points;
  if (pts.length <= 16) return pts;
  const step = pts.length > 80 ? 3 : 2;
  const out = [pts[0]!];
  for (let i = step; i < pts.length - 1; i += step) {
    out.push(pts[i]!);
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

export const FirstPagePreview = React.memo(function FirstPagePreview({
  page,
  content,
  fallbackBackground = 'cream',
  fallbackTemplateId = 'lined',
  compact = false,
  fullDetail = false,
}: FirstPagePreviewProps) {
  const bgId = page?.background ?? fallbackBackground;
  const templateId = page?.templateId ?? fallbackTemplateId;
  const paper = PAPER_PALETTES[bgId] ?? PAPER_PALETTES.cream;
  const pageW = Math.max(page?.width ?? 595, 100);
  const pageH = Math.max(page?.height ?? 842, 100);
  const lineSpacing = Math.max(page?.lineSpacing ?? 28, 16);

  const previewStrokes = useMemo(() => {
    const strokes = content?.strokes ?? [];
    if (strokes.length === 0) return [];
    const slice = fullDetail ? strokes : strokes.slice(0, MAX_PREVIEW_STROKES);
    return slice.map((stk) => {
      const pts = fullDetail ? stk.points : thinPointsForThumbnail(stk);
      const isSingleDot = pts.length === 1;
      return {
        id: stk.id,
        color: stk.color,
        width: Math.max(stk.width, 2.2),
        opacity: stk.tool === 'highlighter' ? Math.min(stk.opacity, 0.38) : stk.opacity,
        effect: stk.inkEffect ?? 'solid',
        isSingleDot,
        dotX: pts[0]?.x ?? 0,
        dotY: pts[0]?.y ?? 0,
        d: isSingleDot ? '' : buildCenterlineSvgPath(pts, stk.raw),
      };
    });
  }, [content?.strokes, fullDetail]);

  const objects = useMemo(() => content?.objects ?? [], [content?.objects]);
  const imageObjects = useMemo(
    () => objects.filter((o) => o.type === 'image'),
    [objects],
  );
  const stickerObjects = useMemo(
    () => objects.filter((o) => o.type === 'sticker'),
    [objects],
  );
  const vectorObjects = useMemo(
    () => objects.filter((o) => o.type === 'shape' || o.type === 'table'),
    [objects],
  );

  // Template ruling coordinates in page space
  const rulingLines = useMemo(() => {
    if (page?.pdfImagePath || templateId === 'blank') return null;
    const ys: number[] = [];
    const startY = templateId === 'cornell' ? lineSpacing * 3.5 : lineSpacing * 2.2;
    const endY = templateId === 'cornell' ? pageH - lineSpacing * 3.5 : pageH - lineSpacing;
    const step = compact ? lineSpacing * 2 : lineSpacing * 1.4;
    for (let y = startY; y <= endY; y += step) {
      ys.push(y);
    }
    const xs: number[] = [];
    if (templateId === 'grid' || templateId === 'dotted') {
      const xStep = compact ? lineSpacing * 2.4 : lineSpacing * 1.6;
      for (let x = xStep; x < pageW - 12; x += xStep) {
        xs.push(x);
      }
    }
    return { ys, xs };
  }, [page?.pdfImagePath, templateId, lineSpacing, pageW, pageH, compact]);

  return (
    <View style={[styles.root, { backgroundColor: paper.fill }]}>
      {/* Imported PDF backdrop */}
      {page?.pdfImagePath ? (
        <Image
          source={{ uri: page.pdfImagePath }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}

      {/* Placed Image objects */}
      {imageObjects.map((obj) => {
        const payload = obj.payload as unknown as ImageObjectPayload;
        if (!payload?.uri) return null;
        return (
          <Image
            key={obj.id}
            source={{ uri: payload.uri }}
            resizeMode="cover"
            style={{
              position: 'absolute',
              left: `${(obj.transform.x / pageW) * 100}%`,
              top: `${(obj.transform.y / pageH) * 100}%`,
              width: `${(obj.transform.width / pageW) * 100}%`,
              height: `${(obj.transform.height / pageH) * 100}%`,
              transform: [{ rotate: `${obj.transform.rotation ?? 0}deg` }],
            }}
          />
        );
      })}

      {/* Placed Vector Sticker objects */}
      {stickerObjects.map((obj) => {
        const payload = obj.payload as unknown as StickerObjectPayload;
        const def = payload?.stickerId ? getStickerById(payload.stickerId) : undefined;
        if (!def) return null;
        return (
          <View
            key={obj.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: `${(obj.transform.x / pageW) * 100}%`,
              top: `${(obj.transform.y / pageH) * 100}%`,
              width: `${(obj.transform.width / pageW) * 100}%`,
              height: `${(obj.transform.height / pageH) * 100}%`,
              transform: [{ rotate: `${obj.transform.rotation ?? 0}deg` }],
            }}
          >
            <StickerSvg
              sticker={def}
              opacity={payload.opacity ?? 1}
              flipX={Boolean(payload.flipX)}
              tintColor={payload.tintColor ?? null}
            />
          </View>
        );
      })}

      {/* Template rulings + Shapes + Tables + Handwritten Strokes */}
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${pageW} ${pageH}`}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="thumbRainbow" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#FF3B5C" />
            <Stop offset="25%" stopColor="#FF9500" />
            <Stop offset="50%" stopColor="#34C759" />
            <Stop offset="75%" stopColor="#007AFF" />
            <Stop offset="100%" stopColor="#AF52DE" />
          </LinearGradient>
        </Defs>

        {/* Paper template rulings */}
        {rulingLines && templateId === 'lined' ? (
          <G>
            <Line
              x1={pageW * 0.14}
              y1={0}
              x2={pageW * 0.14}
              y2={pageH}
              stroke={paper.marginColor}
              strokeWidth={2.5}
            />
            {rulingLines.ys.map((y) => (
              <Line
                key={`l_${y}`}
                x1={0}
                y1={y}
                x2={pageW}
                y2={y}
                stroke={paper.lineColor}
                strokeWidth={2}
              />
            ))}
          </G>
        ) : rulingLines && templateId === 'cornell' ? (
          <G>
            <Line
              x1={0}
              y1={lineSpacing * 3.2}
              x2={pageW}
              y2={lineSpacing * 3.2}
              stroke={paper.marginColor}
              strokeWidth={3}
            />
            <Line
              x1={pageW * 0.28}
              y1={lineSpacing * 3.2}
              x2={pageW * 0.28}
              y2={pageH - lineSpacing * 3.2}
              stroke={paper.marginColor}
              strokeWidth={3}
            />
            <Line
              x1={0}
              y1={pageH - lineSpacing * 3.2}
              x2={pageW}
              y2={pageH - lineSpacing * 3.2}
              stroke={paper.marginColor}
              strokeWidth={3}
            />
            {rulingLines.ys.map((y) => (
              <Line
                key={`c_${y}`}
                x1={pageW * 0.28}
                y1={y}
                x2={pageW}
                y2={y}
                stroke={paper.lineColor}
                strokeWidth={2}
              />
            ))}
          </G>
        ) : rulingLines && templateId === 'grid' ? (
          <G>
            {rulingLines.xs.map((x) => (
              <Line
                key={`gx_${x}`}
                x1={x}
                y1={0}
                x2={x}
                y2={pageH}
                stroke={paper.lineColor}
                strokeWidth={1.8}
              />
            ))}
            {rulingLines.ys.map((y) => (
              <Line
                key={`gy_${y}`}
                x1={0}
                y1={y}
                x2={pageW}
                y2={y}
                stroke={paper.lineColor}
                strokeWidth={1.8}
              />
            ))}
          </G>
        ) : rulingLines && templateId === 'dotted' ? (
          <G>
            {rulingLines.ys.map((y) =>
              rulingLines.xs.map((x) => (
                <Circle
                  key={`dt_${x}_${y}`}
                  cx={x}
                  cy={y}
                  r={compact ? 3.5 : 2.6}
                  fill={paper.lineColor}
                />
              )),
            )}
          </G>
        ) : rulingLines && templateId === 'todo' ? (
          <G>
            {rulingLines.ys.map((y) => (
              <G key={`td_${y}`}>
                <Rect
                  x={pageW * 0.08}
                  y={y - 12}
                  width={16}
                  height={16}
                  rx={3}
                  fill="none"
                  stroke={paper.marginColor}
                  strokeWidth={2.4}
                />
                <Line
                  x1={pageW * 0.16}
                  y1={y}
                  x2={pageW * 0.92}
                  y2={y}
                  stroke={paper.lineColor}
                  strokeWidth={2}
                />
              </G>
            ))}
          </G>
        ) : null}

        {/* Shapes & Tables */}
        {vectorObjects.map((obj) => {
          const { x, y, width, height, rotation } = obj.transform;
          const cx = x + width * 0.5;
          const cy = y + height * 0.5;
          if (obj.type === 'shape') {
            const p = obj.payload as unknown as ShapeObjectPayload;
            const d = buildShapeSvgPath(p.kind, x, y, width, height);
            return (
              <G key={obj.id} transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}>
                {p.fillColor && p.fillOpacity > 0 ? (
                  <Path d={d} fill={p.fillColor} fillOpacity={p.fillOpacity} />
                ) : null}
                <Path
                  d={d}
                  fill="none"
                  stroke={p.strokeColor}
                  strokeWidth={Math.max(p.strokeWidth, 2.5)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </G>
            );
          }
          if (obj.type === 'table') {
            const p = obj.payload as unknown as TableObjectPayload;
            const rows = Math.max(1, p.rows);
            const cols = Math.max(1, p.cols);
            const rowH = height / rows;
            const colW = width / cols;
            return (
              <G key={obj.id} transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}>
                <Rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  fill="#FFFFFF"
                  fillOpacity={0.85}
                  stroke={p.borderColor}
                  strokeWidth={2.2}
                />
                {p.headerRow ? (
                  <Rect x={x} y={y} width={width} height={rowH} fill={p.headerFill} />
                ) : null}
                {Array.from({ length: rows - 1 }).map((_, r) => (
                  <Line
                    key={`tr_${r}`}
                    x1={x}
                    y1={y + (r + 1) * rowH}
                    x2={x + width}
                    y2={y + (r + 1) * rowH}
                    stroke={p.borderColor}
                    strokeWidth={1.6}
                  />
                ))}
                {Array.from({ length: cols - 1 }).map((_, c) => (
                  <Line
                    key={`tc_${c}`}
                    x1={x + (c + 1) * colW}
                    y1={y}
                    x2={x + (c + 1) * colW}
                    y2={y + height}
                    stroke={p.borderColor}
                    strokeWidth={1.6}
                  />
                ))}
              </G>
            );
          }
          return null;
        })}

        {/* Handwritten strokes */}
        {previewStrokes.map((stk) => {
          const strokeColor = stk.effect === 'rainbow' ? 'url(#thumbRainbow)' : stk.color;
          if (stk.isSingleDot) {
            return (
              <Circle
                key={stk.id}
                cx={stk.dotX}
                cy={stk.dotY}
                r={Math.max(stk.width * 0.65, 2.2)}
                fill={strokeColor}
                fillOpacity={stk.opacity}
              />
            );
          }
          return (
            <Path
              key={stk.id}
              d={stk.d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={stk.width}
              strokeOpacity={stk.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={
                stk.effect === 'dotted'
                  ? `0.5 ${Math.max(stk.width * 2.2, 6)}`
                  : stk.effect === 'dashed'
                    ? `${Math.max(stk.width * 3, 9)} ${Math.max(stk.width * 2, 6)}`
                    : undefined
              }
            />
          );
        })}
      </Svg>

      {/* Subtle PDF badge */}
      {page?.pdfImagePath && !fullDetail && !compact ? (
        <View style={styles.pdfTag}>
          <Text style={styles.pdfTagText}>PDF</Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  pdfTag: {
    position: 'absolute',
    top: 5,
    left: 5,
    backgroundColor: 'rgba(226, 85, 110, 0.92)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: radii.xs,
  },
  pdfTagText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});
