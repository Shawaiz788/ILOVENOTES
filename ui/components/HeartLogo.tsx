/**
 * "I Love Notes" signature vector logo: a crisp folded paper sheet
 * embossed with our warm coral-rose heart motif.
 */

import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

interface HeartLogoProps {
  size?: number;
  accentColor?: string;
}

export function HeartLogo({ size = 32, accentColor }: HeartLogoProps) {
  const { palette } = useTheme();
  const accent = accentColor ?? palette.accent;
  const pageBg = palette.mode === 'dark' ? '#252834' : '#FFFFFF';
  const strokeColor = palette.mode === 'dark' ? 'rgba(245,243,238,0.18)' : 'rgba(26,27,32,0.12)';
  const foldBg = palette.mode === 'dark' ? '#323646' : '#F3EFE7';

  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel="I Love Notes Logo">
      {/* Paper page body */}
      <Rect
        x={5}
        y={4}
        width={30}
        height={32}
        rx={7}
        fill={pageBg}
        stroke={strokeColor}
        strokeWidth={1.5}
      />
      {/* Subtle folded top-right dog-ear */}
      <Path d="M27 4 L35 12 L29 12 C27.8 12 27 11.2 27 10 Z" fill={foldBg} />
      {/* Heart motif */}
      <Path
        d="M20 29.2 C20 29.2 11.8 24.0 11.8 18.2 C11.8 15.4 14.0 13.4 16.5 13.4 C18.1 13.4 19.4 14.3 20 15.5 C20.6 14.3 21.9 13.4 23.5 13.4 C26.0 13.4 28.2 15.4 28.2 18.2 C28.2 24.0 20 29.2 20 29.2 Z"
        fill={accent}
      />
    </Svg>
  );
}
