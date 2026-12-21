/**
 * Pure `@shopify/react-native-skia` GPU vector renderer for placed Sticker objects.
 *
 * Renders every `StickerPrimitive` (`rect`, `circle`, `ellipse`, `line`, `path`,
 * `polygon`, `text`) using 100% resolution-independent GPU vector primitives so
 * stickers stay razor-sharp at 450% zoom on iOS & Android with zero bitmap blur
 * and zero external `.ttf` font asset requirements.
 */

import React, { useMemo } from 'react';
import {
  Circle,
  DashPathEffect,
  Group,
  Line,
  Oval,
  Path,
  Rect,
  RoundedRect,
  Skia,
  type SkPath,
  type Transforms3d,
} from '@shopify/react-native-skia';
import type { CanvasObject, StickerObjectPayload } from '../../data/models/types';
import {
  buildVectorTextSvgPath,
  getStickerById,
  polygonToSvgPath,
  type StickerPrimitive,
} from '../ink/stickers';

export interface StickerSkiaNodeProps {
  obj: CanvasObject;
  /** Optional page world rect (mirrors SkiaPageImageItem's `{ obj, rect }` API) */
  rect?: { x: number; y: number };
  /** Optional explicit page offset when not passing `rect` */
  offsetX?: number;
  offsetY?: number;
}

const MAX_PATH_CACHE = 400;
const skPathCache = new Map<string, SkPath | null>();

function getCachedSkPath(svgPath: string): SkPath | null {
  if (!svgPath) return null;
  if (skPathCache.has(svgPath)) {
    return skPathCache.get(svgPath) ?? null;
  }
  const compiled = Skia.Path.MakeFromSVGString(svgPath);
  if (skPathCache.size >= MAX_PATH_CACHE) {
    const oldestKey = skPathCache.keys().next().value;
    if (oldestKey !== undefined) {
      skPathCache.delete(oldestKey);
    }
  }
  skPathCache.set(svgPath, compiled);
  return compiled;
}

function clampOpacity(value: number | undefined, fallback = 1): number {
  const v = value ?? fallback;
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

function getPrimitiveOrigin(p: StickerPrimitive): { x: number; y: number } {
  if (p.rotateCx !== undefined && p.rotateCy !== undefined) {
    return { x: p.rotateCx, y: p.rotateCy };
  }
  switch (p.type) {
    case 'rect':
      return { x: p.x + p.width * 0.5, y: p.y + p.height * 0.5 };
    case 'circle':
      return { x: p.cx, y: p.cy };
    case 'ellipse':
      return { x: p.cx, y: p.cy };
    case 'line':
      return { x: (p.x1 + p.x2) * 0.5, y: (p.y1 + p.y2) * 0.5 };
    case 'text':
      return { x: p.x, y: p.y };
    case 'polygon': {
      if (p.points.length === 0) return { x: 0, y: 0 };
      let sx = 0;
      let sy = 0;
      for (const pt of p.points) {
        sx += pt.x;
        sy += pt.y;
      }
      return { x: sx / p.points.length, y: sy / p.points.length };
    }
    case 'path':
      return { x: 0, y: 0 };
  }
}

function renderSkiaPrimitive(
  p: StickerPrimitive,
  index: number,
  tintColor: string | null | undefined,
): React.ReactNode {
  const key = `sk_sp_${index}`;
  const baseOpacity = clampOpacity(p.opacity, 1);

  const rawFill = tintColor && p.tintRole === 'fill' && p.fill ? tintColor : p.fill;
  const hasFill = Boolean(rawFill && rawFill !== 'none');
  const fillAlpha = clampOpacity(p.fillOpacity, 1) * baseOpacity;

  const rawStroke = tintColor && p.tintRole === 'stroke' && p.stroke ? tintColor : p.stroke;
  const hasStroke = Boolean(rawStroke && rawStroke !== 'none');
  const strokeAlpha = clampOpacity(p.strokeOpacity, 1) * baseOpacity;
  const strokeWidth = p.strokeWidth ?? 1.6;
  const strokeCap = p.strokeLinecap ?? 'round';
  const strokeJoin = p.strokeLinejoin ?? 'round';
  const dashNode =
    p.strokeDasharray && p.strokeDasharray.length >= 2 ? (
      <DashPathEffect intervals={p.strokeDasharray} />
    ) : null;

  let content: React.ReactNode = null;

  switch (p.type) {
    case 'rect': {
      const r = p.rx ?? p.ry ?? 0;
      const isRounded = r > 0.05;
      content = (
        <>
          {hasFill && rawFill ? (
            isRounded ? (
              <RoundedRect
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                r={r}
                color={rawFill}
                opacity={fillAlpha}
                style="fill"
              />
            ) : (
              <Rect
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                color={rawFill}
                opacity={fillAlpha}
                style="fill"
              />
            )
          ) : null}
          {hasStroke && rawStroke ? (
            isRounded ? (
              <RoundedRect
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                r={r}
                color={rawStroke}
                opacity={strokeAlpha}
                style="stroke"
                strokeWidth={strokeWidth}
                strokeCap={strokeCap}
                strokeJoin={strokeJoin}
              >
                {dashNode}
              </RoundedRect>
            ) : (
              <Rect
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                color={rawStroke}
                opacity={strokeAlpha}
                style="stroke"
                strokeWidth={strokeWidth}
                strokeCap={strokeCap}
                strokeJoin={strokeJoin}
              >
                {dashNode}
              </Rect>
            )
          ) : null}
        </>
      );
      break;
    }

    case 'circle': {
      content = (
        <>
          {hasFill && rawFill ? (
            <Circle cx={p.cx} cy={p.cy} r={p.r} color={rawFill} opacity={fillAlpha} style="fill" />
          ) : null}
          {hasStroke && rawStroke ? (
            <Circle
              cx={p.cx}
              cy={p.cy}
              r={p.r}
              color={rawStroke}
              opacity={strokeAlpha}
              style="stroke"
              strokeWidth={strokeWidth}
              strokeCap={strokeCap}
              strokeJoin={strokeJoin}
            >
              {dashNode}
            </Circle>
          ) : null}
        </>
      );
      break;
    }

    case 'ellipse': {
      const ox = p.cx - p.rx;
      const oy = p.cy - p.ry;
      const ow = p.rx * 2;
      const oh = p.ry * 2;
      content = (
        <>
          {hasFill && rawFill ? (
            <Oval
              x={ox}
              y={oy}
              width={ow}
              height={oh}
              color={rawFill}
              opacity={fillAlpha}
              style="fill"
            />
          ) : null}
          {hasStroke && rawStroke ? (
            <Oval
              x={ox}
              y={oy}
              width={ow}
              height={oh}
              color={rawStroke}
              opacity={strokeAlpha}
              style="stroke"
              strokeWidth={strokeWidth}
              strokeCap={strokeCap}
              strokeJoin={strokeJoin}
            >
              {dashNode}
            </Oval>
          ) : null}
        </>
      );
      break;
    }

    case 'line': {
      const lineColor = rawStroke && rawStroke !== 'none' ? rawStroke : '#1A1B20';
      content = (
        <Line
          p1={{ x: p.x1, y: p.y1 }}
          p2={{ x: p.x2, y: p.y2 }}
          color={lineColor}
          opacity={strokeAlpha}
          style="stroke"
          strokeWidth={p.strokeWidth ?? 2}
          strokeCap={strokeCap}
        >
          {dashNode}
        </Line>
      );
      break;
    }

    case 'polygon': {
      const skPath = getCachedSkPath(polygonToSvgPath(p.points));
      if (!skPath) return null;
      content = (
        <>
          {hasFill && rawFill ? (
            <Path path={skPath} color={rawFill} opacity={fillAlpha} style="fill" />
          ) : null}
          {hasStroke && rawStroke ? (
            <Path
              path={skPath}
              color={rawStroke}
              opacity={strokeAlpha}
              style="stroke"
              strokeWidth={strokeWidth}
              strokeCap={strokeCap}
              strokeJoin={strokeJoin}
            >
              {dashNode}
            </Path>
          ) : null}
        </>
      );
      break;
    }

    case 'path': {
      const skPath = getCachedSkPath(p.d);
      if (!skPath) return null;
      content = (
        <>
          {hasFill && rawFill ? (
            <Path path={skPath} color={rawFill} opacity={fillAlpha} style="fill" />
          ) : null}
          {hasStroke && rawStroke ? (
            <Path
              path={skPath}
              color={rawStroke}
              opacity={strokeAlpha}
              style="stroke"
              strokeWidth={strokeWidth}
              strokeCap={strokeCap}
              strokeJoin={strokeJoin}
            >
              {dashNode}
            </Path>
          ) : null}
        </>
      );
      break;
    }

    case 'text': {
      const svgTextPath = buildVectorTextSvgPath(
        p.text,
        p.x,
        p.y,
        p.fontSize,
        p.align ?? 'center',
        p.letterSpacing ?? 2.2,
      );
      const skPath = getCachedSkPath(svgTextPath);
      if (!skPath) return null;
      const textColor = tintColor && p.tintRole === 'stroke' ? tintColor : p.color;
      content = (
        <Path
          path={skPath}
          color={textColor}
          opacity={strokeAlpha}
          style="stroke"
          strokeWidth={p.strokeWidth ?? Math.max(1.6, p.fontSize * 0.16)}
          strokeCap="round"
          strokeJoin="round"
        />
      );
      break;
    }
  }

  if (!content) return null;

  if (p.rotation && p.rotation !== 0) {
    const origin = getPrimitiveOrigin(p);
    return (
      <Group key={key} origin={origin} transform={[{ rotate: (p.rotation * Math.PI) / 180 }]}>
        {content}
      </Group>
    );
  }

  return <Group key={key}>{content}</Group>;
}

export const StickerSkiaNode = React.memo(function StickerSkiaNode({
  obj,
  rect,
  offsetX = 0,
  offsetY = 0,
}: StickerSkiaNodeProps) {
  const payload = obj.payload as unknown as StickerObjectPayload | undefined;
  const sticker = payload?.stickerId ? getStickerById(payload.stickerId) : undefined;

  const destX = (rect?.x ?? offsetX) + obj.transform.x;
  const destY = (rect?.y ?? offsetY) + obj.transform.y;
  const destW = Math.max(obj.transform.width, 4);
  const destH = Math.max(obj.transform.height, 4);
  const rotDeg = obj.transform.rotation || 0;
  const flipX = Boolean(payload?.flipX);
  const opacity = clampOpacity(payload?.opacity, 1);
  const tintColor = payload?.tintColor ?? null;

  const outerTransform = useMemo<Transforms3d | undefined>(() => {
    const ops: Transforms3d = [];
    if (rotDeg !== 0) {
      ops.push({ rotate: (rotDeg * Math.PI) / 180 });
    }
    if (flipX) {
      ops.push({ scaleX: -1 });
    }
    return ops.length > 0 ? ops : undefined;
  }, [rotDeg, flipX]);

  if (!sticker) return null;

  const vw = Math.max(sticker.viewBox.width, 1);
  const vh = Math.max(sticker.viewBox.height, 1);
  const cx = destX + destW * 0.5;
  const cy = destY + destH * 0.5;

  const innerTransform: Transforms3d = [
    { translateX: destX },
    { translateY: destY },
    { scaleX: destW / vw },
    { scaleY: destH / vh },
  ];

  return (
    <Group
      opacity={opacity}
      layer={opacity < 0.999 ? true : undefined}
      origin={{ x: cx, y: cy }}
      transform={outerTransform}
    >
      <Group transform={innerTransform}>
        {sticker.primitives.map((prim, idx) => renderSkiaPrimitive(prim, idx, tintColor))}
      </Group>
    </Group>
  );
});
