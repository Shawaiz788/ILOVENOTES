/**
 * Clean, zero-dependency, touch-friendly slider for "I Love Notes".
 * Built with responder capture + `onResponderTerminationRequest={() => false}` plus
 * `onSlidingStart` / `onSlidingEnd` hooks so parent `ScrollView`s NEVER steal
 * horizontal slider drags when the user's finger moves slightly up or down!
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
  onSlidingStart?: () => void;
  onSlidingEnd?: () => void;
}

export function StudioSlider({
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
  onSlidingStart,
  onSlidingEnd,
}: StudioSliderProps) {
  const { palette } = useTheme();
  const [trackW, setTrackW] = useState(200);
  const trackLeftRef = useRef<number | null>(null);
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);

  const clampedVal = Math.max(min, Math.min(max, value));
  const frac = max > min ? (clampedVal - min) / (max - min) : 0;

  const updateFromOffsetX = (offsetX: number) => {
    const ratio = Math.max(0, Math.min(1, offsetX / Math.max(trackW, 1)));
    const raw = min + ratio * (max - min);
    const snapped = Math.round(raw / step) * step;
    const bounded = Math.max(min, Math.min(max, Number(snapped.toFixed(2))));
    if (bounded !== value) {
      onChange(bounded);
    }
  };

  const handleGrant = (e: GestureResponderEvent) => {
    onSlidingStart?.();
    const initialLocX = e.nativeEvent.locationX;
    const pageX = e.nativeEvent.pageX;
    // Immediately infer trackLeft from pageX - locationX so the very first move frame is 100% accurate!
    trackLeftRef.current = pageX - initialLocX;
    updateFromOffsetX(initialLocX);
    trackRef.current?.measureInWindow((wx: number) => {
      if (Number.isFinite(wx)) {
        trackLeftRef.current = wx;
      }
    });
  };

  const handleMove = (e: GestureResponderEvent) => {
    if (trackLeftRef.current !== null) {
      updateFromOffsetX(e.nativeEvent.pageX - trackLeftRef.current);
    } else {
      updateFromOffsetX(e.nativeEvent.locationX);
    }
  };

  const handleEnd = () => {
    onSlidingEnd?.();
  };

  const onTrackLayout = (e: LayoutChangeEvent) => {
    setTrackW(Math.max(e.nativeEvent.layout.width, 1));
    trackRef.current?.measureInWindow((wx: number) => {
      if (Number.isFinite(wx)) {
        trackLeftRef.current = wx;
      }
    });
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
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponder={() => true}
        onMoveShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleEnd}
        onResponderTerminate={handleEnd}
        style={styles.touchArea}
      >
        <View pointerEvents="none" style={[styles.trackBg, { backgroundColor: palette.bgSubtle }]}>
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
              left: Math.max(0, Math.min(trackW - 24, frac * trackW - 12)),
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
    height: touchTarget.minSize,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 7,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  thumb: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2.5,
  },
});
