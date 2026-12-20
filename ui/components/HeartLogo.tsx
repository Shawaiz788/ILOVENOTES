/**
 * "I Love Notes" signature vector logo matching the app icon:
 * a crisp warm-ivory folded paper sheet with a coral-rose heart and
 * negative-space fountain pen nib motif.
 */

import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

interface HeartLogoProps {
  size?: number;
  accentColor?: string;
}

export function HeartLogo({ size = 32, accentColor }: HeartLogoProps) {
  const { palette } = useTheme();
  const accent = accentColor ?? palette.accent;
  const pageBg = palette.mode === 'dark' ? '#252834' : '#FCF9F2';
  const strokeColor = palette.mode === 'dark' ? 'rgba(245,243,238,0.18)' : 'rgba(26,27,32,0.12)';
  const foldBg = palette.mode === 'dark' ? '#323646' : '#EDE6D8';

  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel="I Love Notes Logo">
      {/* Paper page body */}
      <Rect
        x={4}
        y={4}
        width={32}
        height={32}
        rx={7}
        fill={pageBg}
        stroke={strokeColor}
        strokeWidth={1.4}
      />
      {/* Folded top-right dog-ear */}
      <Path d="M28 4 L36 12 L30 12 C28.8 12 28 11.2 28 10 Z" fill={foldBg} />
      {/* Heart motif */}
      <Path
        d="M20 29.8 C20 29.8 11.2 24.4 11.2 18.2 C11.2 15.2 13.5 13.0 16.3 13.0 C18.0 13.0 19.4 14.0 20 15.3 C20.6 14.0 22.0 13.0 23.7 13.0 C26.5 13.0 28.8 15.2 28.8 18.2 C28.8 24.4 20 29.8 20 29.8 Z"
        fill={accent}
      />
      {/* Negative-space fountain pen nib rising into the heart */}
      <Path d="M20 17.5 L16.8 23.2 L18.6 29.0 H21.4 L23.2 23.2 Z" fill={pageBg} />
      <Circle cx={20} cy={23.2} r={1.1} fill={accent} />
      <Line x1={20} y1={24.3} x2={20} y2={29.6} stroke={accent} strokeWidth={1.1} strokeLinecap="round" />
    </Svg>
  );
}
