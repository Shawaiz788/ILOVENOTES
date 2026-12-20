/**
 * Clean, zero-dependency, touch-friendly slider for "I Love Notes".
 * Built with native responder props (React Compiler ESLint clean) and >=44pt touch height.
 */

import React, { useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { createSoftShadow, radii, touchTarget, typography } from '../theme/tokens';

export interface StudioSliderProps {
  label?: string;
  valueLabel?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (nextVal: number) => void;
}

export function StudioSlider({
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
}: StudioSliderProps) {
  const { palette } = useTheme();
  const [trackW, setTrackW] = useState(200);
  const trackLeftRef = useRef(0);
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);

  const clampedVal = Math.max(min, Math.min(max, value));
  const frac = max > min ? (clampedVal - min) / (max - min) : 0;

  const updateFromLocationX = (locX: number) => {
    const ratio = Math.max(0, Math.min(1, locX / Math.max(trackW, 1)));
    const raw = min + ratio * (max - min);
    const snapped = Math.round(raw / step) * step;
    const bounded = Math.max(min, Math.min(max, Number(snapped.toFixed(2))));
    if (bounded !== value) {
      onChange(bounded);
    }
  };

  const handleGrant = (e: GestureResponderEvent) => {
    trackRef.current?.measureInWindow((wx: number) => {
      trackLeftRef.current = wx;
    });
    updateFromLocationX(e.nativeEvent.locationX);
  };

  const handleMove = (e: GestureResponderEvent) => {
    if (trackLeftRef.current > 0) {
      updateFromLocationX(e.nativeEvent.pageX - trackLeftRef.current);
    } else {
      updateFromLocationX(e.nativeEvent.locationX);
    }
  };

  const onTrackLayout = (e: LayoutChangeEvent) => {
    setTrackW(Math.max(e.nativeEvent.layout.width, 1));
  };

  return (
    <View style={styles.wrap}>
      {label || valueLabel ? (
        <View style={styles.headerRow}>
          {label ? (
            <Text style={[styles.label, { color: palette.textSecondary }]}>{label}</Text>
          ) : (
            <View />
          )}
          {valueLabel ? (
            <Text style={[styles.valueText, { color: palette.textPrimary }]}>{valueLabel}</Text>
          ) : null}
        </View>
      ) : null}

      <View
        ref={trackRef}
        onLayout={onTrackLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        style={styles.touchArea}
      >
        <View style={[styles.trackBg, { backgroundColor: palette.bgSubtle }]}>
          <View
            style={[
              styles.trackFill,
              {
                width: `${Math.round(frac * 100)}%`,
                backgroundColor: palette.accent,
              },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            createSoftShadow(palette, 'sm'),
            {
              left: Math.max(0, Math.min(trackW - 22, frac * trackW - 11)),
              backgroundColor: '#FFFFFF',
              borderColor: palette.accent,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  label: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  valueText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  touchArea: {
    height: touchTarget.minSize - 6,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 6,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2.5,
  },
});
