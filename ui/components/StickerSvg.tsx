/**
 * Crisp `react-native-svg` vector renderer for any `StickerDefinition`.
 * Used inside the Sticker Library preview grid, thumbnails, and Web canvas fallback.
 * Supports horizontal mirroring (`flipX`), unified opacity, and optional tinting.
 */

import React from 'react';
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
} from 'react-native-svg';
import {
  buildVectorTextSvgPath,
  type StickerDefinition,
  type StickerPrimitive,
} from '../../engine/ink/stickers';

export interface StickerSvgProps {
  sticker: StickerDefinition;
  width?: number;
  height?: number;
  opacity?: number;
  flipX?: boolean;
  tintColor?: string | null;
}

function getPrimitiveRotateOrigin(p: StickerPrimitive): { cx: number; cy: number } {
  if (p.rotateCx !== undefined && p.rotateCy !== undefined) {
    return { cx: p.rotateCx, cy: p.rotateCy };
  }
  switch (p.type) {
    case 'rect':
      return { cx: p.x + p.width * 0.5, cy: p.y + p.height * 0.5 };
    case 'circle':
      return { cx: p.cx, cy: p.cy };
    case 'ellipse':
      return { cx: p.cx, cy: p.cy };
    case 'line':
      return { cx: (p.x1 + p.x2) * 0.5, cy: (p.y1 + p.y2) * 0.5 };
    case 'text':
      return { cx: p.x, cy: p.y };
    case 'polygon': {
      if (p.points.length === 0) return { cx: 0, cy: 0 };
      let sx = 0;
      let sy = 0;
      for (const pt of p.points) {
        sx += pt.x;
        sy += pt.y;
      }
      return { cx: sx / p.points.length, cy: sy / p.points.length };
    }
    case 'path':
      return { cx: 0, cy: 0 };
  }
}

function renderSvgPrimitive(
  p: StickerPrimitive,
  index: number,
  tintColor?: string | null,
): React.ReactNode {
  const key = `sp_${index}`;
  const effectiveFill =
    tintColor && p.tintRole === 'fill' && p.fill ? tintColor : p.fill ?? 'none';
  const effectiveStroke =
    tintColor && p.tintRole === 'stroke' && p.stroke ? tintColor : p.stroke ?? 'none';

  const rotTransform =
    p.rotation && p.rotation !== 0
      ? (() => {
          const { cx, cy } = getPrimitiveRotateOrigin(p);
          return `rotate(${p.rotation} ${cx} ${cy})`;
        })()
      : undefined;

  const dashStr =
    p.strokeDasharray && p.strokeDasharray.length > 0
      ? p.strokeDasharray.join(' ')
      : undefined;

  const common = {
    fill: effectiveFill,
    fillOpacity: p.fillOpacity,
    stroke: effectiveStroke,
    strokeWidth: p.stroke ? p.strokeWidth ?? 1.5 : 0,
    strokeOpacity: p.strokeOpacity,
    strokeDasharray: dashStr,
    strokeLinecap: p.strokeLinecap ?? 'round',
    strokeLinejoin: p.strokeLinejoin ?? 'round',
    opacity: p.opacity,
    transform: rotTransform,
  };

  switch (p.type) {
    case 'rect':
      return (
        <Rect
          key={key}
          x={p.x}
          y={p.y}
          width={p.width}
          height={p.height}
          rx={p.rx}
          ry={p.ry ?? p.rx}
          {...common}
        />
      );

    case 'circle':
      return <Circle key={key} cx={p.cx} cy={p.cy} r={p.r} {...common} />;

    case 'ellipse':
      return <Ellipse key={key} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} {...common} />;

    case 'line':
      return (
        <Line
          key={key}
          x1={p.x1}
          y1={p.y1}
          x2={p.x2}
          y2={p.y2}
          stroke={effectiveStroke === 'none' ? '#1A1B20' : effectiveStroke}
          strokeWidth={p.strokeWidth ?? 2}
          strokeOpacity={p.strokeOpacity}
          strokeDasharray={dashStr}
          strokeLinecap={p.strokeLinecap ?? 'round'}
          opacity={p.opacity}
          transform={rotTransform}
        />
      );

    case 'polygon': {
      const pts = p.points.map((pt) => `${pt.x},${pt.y}`).join(' ');
      return <Polygon key={key} points={pts} {...common} />;
    }

    case 'path':
      return <Path key={key} d={p.d} {...common} />;

    case 'text': {
      const textPath = buildVectorTextSvgPath(
        p.text,
        p.x,
        p.y,
        p.fontSize,
        p.align ?? 'center',
        p.letterSpacing ?? 2.2,
      );
      if (!textPath) return null;
      const textColor = tintColor && p.tintRole === 'stroke' ? tintColor : p.color;
      return (
        <Path
          key={key}
          d={textPath}
          fill="none"
          stroke={textColor}
          strokeWidth={p.strokeWidth ?? Math.max(1.6, p.fontSize * 0.16)}
          strokeOpacity={p.strokeOpacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={p.opacity}
          transform={rotTransform}
        />
      );
    }
  }
}

export const StickerSvg = React.memo(function StickerSvg({
  sticker,
  width,
  height,
  opacity = 1,
  flipX = false,
  tintColor = null,
}: StickerSvgProps) {
  const vw = Math.max(sticker.viewBox.width, 1);
  const vh = Math.max(sticker.viewBox.height, 1);

  const renderW = width ?? sticker.defaultWidth;
  const renderH = height ?? sticker.defaultHeight;
  const safeOpacity = Math.max(0.05, Math.min(1, opacity));

  return (
    <Svg
      width={renderW}
      height={renderH}
      viewBox={`0 0 ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <G
        opacity={safeOpacity}
        transform={flipX ? `translate(${vw}, 0) scale(-1, 1)` : undefined}
      >
        {sticker.primitives.map((prim, idx) => renderSvgPrimitive(prim, idx, tintColor))}
      </G>
    </Svg>
  );
});
