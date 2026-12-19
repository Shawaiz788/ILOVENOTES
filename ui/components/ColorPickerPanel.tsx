/**
 * Interactive full-spectrum HSV Color Selector for Pen, Highlighter, and Lasso Recolor.
 * Built with react-native-svg gradients + native Responder events (zero extra native
 * modules, React Compiler compliant, buttery-smooth dragging on iOS, Android, and Web).
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { hexToHsv, hsvToHex } from '../theme/colorMath';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

interface ColorPickerPanelProps {
  color: string;
  onChangeColor: (hex: string) => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export { hexToHsv, hsvToHex };

export function ColorPickerPanel({ color, onChangeColor }: ColorPickerPanelProps) {
  const { palette } = useTheme();
  const initial = useMemo(() => hexToHsv(color), [color]);
  const [hsv, setHsv] = useState(initial);
  const [hexDraft, setHexDraft] = useState(color.toUpperCase());

  const svSizeRef = useRef({ width: 260, height: 128 });
  const hueWidthRef = useRef(260);

  const commitHsv = (next: { h: number; s: number; v: number }) => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(hex);
    onChangeColor(hex);
  };

  const handleSvTouch = (evt: GestureResponderEvent) => {
    const { locationX, locationY } = evt.nativeEvent;
    const s = clamp01(locationX / Math.max(svSizeRef.current.width, 1));
    const v = clamp01(1 - locationY / Math.max(svSizeRef.current.height, 1));
    commitHsv({ h: hsv.h, s, v });
  };

  const handleHueTouch = (evt: GestureResponderEvent) => {
    const { locationX } = evt.nativeEvent;
    const h = clamp01(locationX / Math.max(hueWidthRef.current, 1)) * 360;
    commitHsv({ h, s: hsv.s, v: hsv.v });
  };

  const pureHueHex = hsvToHex(hsv.h, 1, 1);
  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  const onSvLayout = (e: LayoutChangeEvent) => {
    svSizeRef.current = {
      width: e.nativeEvent.layout.width,
      height: e.nativeEvent.layout.height,
    };
  };

  const onHueLayout = (e: LayoutChangeEvent) => {
    hueWidthRef.current = e.nativeEvent.layout.width;
  };

  const handleHexChange = (txt: string) => {
    const cleaned = txt.startsWith('#') ? txt.toUpperCase() : `#${txt.toUpperCase()}`;
    setHexDraft(cleaned);
    if (/^#[0-9A-F]{6}$/.test(cleaned)) {
      setHsv(hexToHsv(cleaned));
      onChangeColor(cleaned);
    }
  };

  return (
    <View style={styles.container}>
      {/* 2D Saturation / Brightness square */}
      <View
        style={[styles.svBox, { borderColor: palette.border }]}
        onLayout={onSvLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleSvTouch}
        onResponderMove={handleSvTouch}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="satGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="100%" stopColor={pureHueHex} />
            </LinearGradient>
            <LinearGradient id="valGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#000000" stopOpacity={0} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width="100%" height="100%" fill="url(#satGrad)" />
          <Rect x={0} y={0} width="100%" height="100%" fill="url(#valGrad)" />
        </Svg>
        <View
          pointerEvents="none"
          style={[
            styles.svThumb,
            {
              left: `${hsv.s * 100}%`,
              top: `${(1 - hsv.v) * 100}%`,
              backgroundColor: currentHex,
            },
          ]}
        />
      </View>

      {/* Rainbow Hue slider bar */}
      <View
        style={[styles.hueBar, { borderColor: palette.border }]}
        onLayout={onHueLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleHueTouch}
        onResponderMove={handleHueTouch}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="hueGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#FF0000" />
              <Stop offset="17%" stopColor="#FFFF00" />
              <Stop offset="33%" stopColor="#00FF00" />
              <Stop offset="50%" stopColor="#00FFFF" />
              <Stop offset="67%" stopColor="#0000FF" />
              <Stop offset="83%" stopColor="#FF00FF" />
              <Stop offset="100%" stopColor="#FF0000" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width="100%" height="100%" rx={8} fill="url(#hueGrad)" />
        </Svg>
        <View
          pointerEvents="none"
          style={[
            styles.hueThumb,
            {
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: pureHueHex,
            },
          ]}
        />
      </View>

      {/* Preview swatch + Hex text input */}
      <View style={styles.hexRow}>
        <View
          style={[
            styles.previewChip,
            { backgroundColor: currentHex, borderColor: palette.border },
          ]}
        />
        <Text style={[styles.hexLabel, { color: palette.textSecondary }]}>HEX</Text>
        <TextInput
          value={hexDraft}
          onChangeText={handleHexChange}
          maxLength={7}
          autoCapitalize="characters"
          autoCorrect={false}
          style={[
            styles.hexInput,
            {
              backgroundColor: palette.bgCanvas,
              borderColor: palette.border,
              color: palette.textPrimary,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.xs,
  },
  svBox: {
    width: '100%',
    height: 128,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  svThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    marginTop: -9,
    borderRadius: radii.pill,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  hueBar: {
    width: '100%',
    height: 24,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: spacing.sm,
    position: 'relative',
    justifyContent: 'center',
  },
  hueThumb: {
    position: 'absolute',
    width: 16,
    height: 20,
    marginLeft: -8,
    borderRadius: radii.xs,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  hexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  previewChip: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  hexLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  hexInput: {
    flex: 1,
    height: 34,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    fontSize: typography.size.caption,
    fontVariant: ['tabular-nums'],
  },
});
