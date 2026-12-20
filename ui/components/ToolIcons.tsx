/**
 * Custom stationery nib vector symbols for Fountain, Ballpoint, Brush, Pencil,
 * Highlighter, and Lasso so every writing tool is unmistakable at a glance.
 */

import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type { PenToolType } from '../../data/models/types';

interface NibIconProps {
  size?: number;
  color: string;
  inkColor?: string;
}

export function FountainNibIcon({ size = 20, color, inkColor }: NibIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Classic calligraphy split nib */}
      <Path
        d="M12 2.5L6.8 11.5L9.2 18.2H14.8L17.2 11.5L12 2.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
        fill={inkColor ? `${inkColor}24` : 'none'}
      />
      <Line x1={12} y1={2.5} x2={12} y2={11} stroke={color} strokeWidth={1.5} />
      <Circle cx={12} cy={12} r={1.4} fill={inkColor ?? color} />
      <Rect x={8.4} y={18.2} width={7.2} height={3} rx={1.2} fill={inkColor ?? color} />
    </Svg>
  );
}

export function BallpointNibIcon({ size = 20, color, inkColor }: NibIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Tapered precision ballpoint cone + barrel */}
      <Path
        d="M12 3.2L8.6 10.6V20.5H15.4V10.6L12 3.2Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
        fill={inkColor ? `${inkColor}20` : 'none'}
      />
      <Circle cx={12} cy={3.2} r={1.3} fill={inkColor ?? color} />
      <Line x1={8.6} y1={11.5} x2={15.4} y2={11.5} stroke={color} strokeWidth={1.5} />
      <Rect x={9.4} y={14.5} width={5.2} height={3} rx={1} fill={inkColor ?? color} />
    </Svg>
  );
}

export function BrushNibIcon({ size = 20, color, inkColor }: NibIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Soft expressive brush teardrop tip + ferrule */}
      <Path
        d="M12 2.4C9.4 6.2 8 9.2 8.4 11.8C8.8 13.4 10.2 14.2 12 14.2C13.8 14.2 15.2 13.4 15.6 11.8C16 9.2 14.6 6.2 12 2.4Z"
        fill={inkColor ?? color}
        fillOpacity={0.85}
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Rect x={9} y={14.5} width={6} height={2.8} rx={0.8} stroke={color} strokeWidth={1.5} />
      <Path d="M9.6 17.3L10.3 21.5H13.7L14.4 17.3" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}

export function PencilNibIcon({ size = 20, color, inkColor }: NibIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Sharpened wooden pencil with graphite tip */}
      <Path
        d="M12 2.5L8.2 9.5V20.5H15.8V9.5L12 2.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Path d="M10.4 5.5H13.6L12 2.5L10.4 5.5Z" fill={inkColor ?? color} />
      <Line x1={8.2} y1={10} x2={15.8} y2={10} stroke={color} strokeWidth={1.4} />
      <Line x1={12} y1={10} x2={12} y2={20.5} stroke={color} strokeWidth={1.2} opacity={0.55} />
    </Svg>
  );
}

export function HighlighterNibIcon({ size = 20, color, inkColor }: NibIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Angled broad chisel highlighter tip */}
      <Path
        d="M8.5 7L15.5 3.8V10.5H8.5V7Z"
        fill={inkColor ?? '#FFE26A'}
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <Rect x={7.4} y={10.5} width={9.2} height={10} rx={2} stroke={color} strokeWidth={1.7} />
      <Line x1={10} y1={14.5} x2={14} y2={14.5} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

export function LassoLoopIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 4.5C7 4.5 3.5 7.4 3.5 11C3.5 14.6 7 17.2 12 17.2C17 17.2 20.5 14.6 20.5 11C20.5 7.4 17 4.5 12 4.5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeDasharray="3.2 2.6"
        strokeLinecap="round"
      />
      <Circle cx={8.5} cy={17} r={2} stroke={color} strokeWidth={1.7} fill="none" />
      <Path d="M8.5 19C8.5 20.8 10.6 21.5 12.6 20.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

export function LaserPointerIcon({
  size = 20,
  color,
  beamColor = '#FF2E54',
}: {
  size?: number;
  color: string;
  beamColor?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Glowing laser star burst at top-right */}
      <Circle cx={17.5} cy={6.5} r={3.4} fill={beamColor} fillOpacity={0.28} />
      <Circle cx={17.5} cy={6.5} r={1.8} fill={beamColor} />
      <Line x1={17.5} y1={1.8} x2={17.5} y2={3.6} stroke={beamColor} strokeWidth={1.5} strokeLinecap="round" />
      <Line x1={22.2} y1={6.5} x2={20.4} y2={6.5} stroke={beamColor} strokeWidth={1.5} strokeLinecap="round" />
      <Line x1={20.8} y1={3.2} x2={19.6} y2={4.4} stroke={beamColor} strokeWidth={1.5} strokeLinecap="round" />
      {/* Wand barrel */}
      <Path
        d="M4.5 19.5L13.5 10.5"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Path
        d="M11.5 12.5L13.5 10.5"
        stroke={beamColor}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function TouchWriteIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Finger tip writing wave */}
      <Path
        d="M10.5 12.5V6.2C10.5 5.1 11.4 4.2 12.5 4.2C13.6 4.2 14.5 5.1 14.5 6.2V11.2"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <Path
        d="M14.5 10.5C15.5 10.5 16.5 11.1 16.5 12.2V15.5C16.5 18.2 14.6 20 11.8 20C9.4 20 7.5 18.6 6.6 16.4L5.2 13.5C4.8 12.6 5.2 11.5 6.1 11.2C7 10.9 7.9 11.3 8.4 12.1L10.5 14.5"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12.5} cy={3.5} r={1} fill={color} opacity={0.45} />
    </Svg>
  );
}

export function StylusOnlyIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Diagonal stylus pen + small shield/lock dot */}
      <Path
        d="M4.5 19.5L8.5 18.4L18.6 8.3C19.4 7.5 19.4 6.2 18.6 5.4C17.8 4.6 16.5 4.6 15.7 5.4L5.6 15.5L4.5 19.5Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Circle cx={18} cy={17.5} r={3.2} stroke={color} strokeWidth={1.5} />
      <Line x1={15.8} y1={19.7} x2={20.2} y2={15.3} stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

export function PenToolSymbol({
  tool,
  size = 20,
  color,
  inkColor,
}: {
  tool: PenToolType;
  size?: number;
  color: string;
  inkColor?: string;
}) {
  switch (tool) {
    case 'fountain':
      return <FountainNibIcon size={size} color={color} inkColor={inkColor} />;
    case 'ballpoint':
      return <BallpointNibIcon size={size} color={color} inkColor={inkColor} />;
    case 'brush':
      return <BrushNibIcon size={size} color={color} inkColor={inkColor} />;
    case 'pencil':
      return <PencilNibIcon size={size} color={color} inkColor={inkColor} />;
    case 'highlighter':
      return <HighlighterNibIcon size={size} color={color} inkColor={inkColor} />;
  }
}
