/**
 * Interactive Magnetic Studio Ruler Overlay for "I Love Notes".
 *
 * - Translucent frosted stationery ruler with crisp millimeter & centimeter SVG ticks
 *   along both straight edges.
 * - Drag with 1 finger anywhere on the ruler body to reposition.
 * - Twist with 2 fingers directly on the ruler to rotate smoothly to any angle
 *   (magnetically clicks at multiples of 15° with subtle haptic feedback).
 * - Tap the center angle pill to quick-cycle 0° / 45° / 90°, or tap × to hide.
 * - Outer wrapper uses `pointerEvents="box-none"` so drawing right along either edge
 *   passes straight through to `SkiaPageCanvas` for razor-straight magnetic snapping!
 */

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { X } from 'lucide-react-native';
import { snapRulerAngle, type RulerState } from '../../engine/gestures/rulerMath';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { createSoftShadow, radii, spacing, typography } from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

interface RulerOverlayProps {
  ruler: RulerState;
  viewport: { width: number; height: number };
  onChange: (next: RulerState) => void;
  onClose: () => void;
}

export function RulerOverlay({ ruler, viewport, onChange, onClose }: RulerOverlayProps) {
  const { palette, isDark } = useTheme();
  const rulerRef = useRef(ruler);
  const viewportRef = useRef(viewport);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    rulerRef.current = ruler;
    viewportRef.current = viewport;
    onChangeRef.current = onChange;
  }, [ruler, viewport, onChange]);

  const panStartRef = useRef({ cx: ruler.cx, cy: ruler.cy });
  const rotStartRef = useRef({ angleDeg: ruler.angleDeg });
  const lastSnapDegRef = useRef(ruler.angleDeg);

  const handlePanBegin = useCallback(() => {
    panStartRef.current = { cx: rulerRef.current.cx, cy: rulerRef.current.cy };
  }, []);

  const handlePanUpdate = useCallback((tx: number, ty: number) => {
    const vp = viewportRef.current;
    const curr = rulerRef.current;
    onChangeRef.current({
      ...curr,
      cx: Math.max(20, Math.min(Math.max(vp.width - 20, 40), panStartRef.current.cx + tx)),
      cy: Math.max(20, Math.min(Math.max(vp.height - 20, 40), panStartRef.current.cy + ty)),
    });
  }, []);

  const handleRotBegin = useCallback(() => {
    rotStartRef.current = { angleDeg: rulerRef.current.angleDeg };
    lastSnapDegRef.current = rulerRef.current.angleDeg;
  }, []);

  const handleRotUpdate = useCallback((rotationRad: number) => {
    const deltaDeg = (rotationRad * 180) / Math.PI;
    const nextAngle = snapRulerAngle(rotStartRef.current.angleDeg + deltaDeg);
    if (nextAngle !== lastSnapDegRef.current && nextAngle % 15 === 0) {
      void hapticSelection();
    }
    lastSnapDegRef.current = nextAngle;
    onChangeRef.current({
      ...rulerRef.current,
      angleDeg: nextAngle,
    });
  }, []);

  const rulerGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minPointers(1)
      .maxPointers(2)
      .onBegin(() => {
        'worklet';
        runOnJS(handlePanBegin)();
      })
      .onUpdate((e) => {
        'worklet';
        runOnJS(handlePanUpdate)(e.translationX, e.translationY);
      });

    const rotate = Gesture.Rotation()
      .onBegin(() => {
        'worklet';
        runOnJS(handleRotBegin)();
      })
      .onUpdate((e) => {
        'worklet';
        runOnJS(handleRotUpdate)(e.rotation);
      });

    return Gesture.Simultaneous(pan, rotate);
  }, [handlePanBegin, handlePanUpdate, handleRotBegin, handleRotUpdate]);

  if (!ruler.visible) return null;

  const tickCount = Math.floor(ruler.length / 8);
  const tickColor = isDark ? 'rgba(245, 243, 238, 0.55)' : 'rgba(26, 27, 32, 0.48)';
  const rulerBg = isDark ? 'rgba(32, 36, 46, 0.86)' : 'rgba(255, 253, 248, 0.90)';

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={rulerGesture}>
        <View
          style={[
            styles.rulerBar,
            createSoftShadow(palette, 'md'),
            {
              width: ruler.length,
              height: ruler.thickness,
              left: ruler.cx - ruler.length * 0.5,
              top: ruler.cy - ruler.thickness * 0.5,
              backgroundColor: rulerBg,
              borderColor: palette.accent,
              transform: [{ rotate: `${ruler.angleDeg}deg` }],
            },
          ]}
        >
          {/* Crisp SVG tick marks along both top & bottom straight edges */}
          <Svg
            pointerEvents="none"
            width={ruler.length}
            height={ruler.thickness}
            style={StyleSheet.absoluteFill}
          >
            {Array.from({ length: tickCount }).map((_, i) => {
              const x = i * 8 + 4;
              const isMajor = i % 10 === 0;
              const isMid = i % 5 === 0;
              const h = isMajor ? 14 : isMid ? 9 : 5;
              return (
                <React.Fragment key={i}>
                  <Line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={h}
                    stroke={tickColor}
                    strokeWidth={isMajor ? 1.3 : 0.8}
                  />
                  <Line
                    x1={x}
                    y1={ruler.thickness}
                    x2={x}
                    y2={ruler.thickness - h}
                    stroke={tickColor}
                    strokeWidth={isMajor ? 1.3 : 0.8}
                  />
                </React.Fragment>
              );
            })}
          </Svg>

          {/* Center Angle Pill & Close Button (2 fingers anywhere on ruler rotates!) */}
          <View style={styles.centerControls}>
            <Pressable
              onPress={() => {
                void hapticSelection();
                const next = ruler.angleDeg === 0 ? 45 : ruler.angleDeg === 45 ? 90 : 0;
                onChange({ ...ruler, angleDeg: next });
              }}
              style={[
                styles.anglePill,
                { backgroundColor: palette.bgSurface, borderColor: palette.accentBorder },
              ]}
              accessibilityLabel={`Ruler angle ${Math.round(ruler.angleDeg)} degrees, tap to cycle 0, 45, 90`}
            >
              <Text style={[styles.angleText, { color: palette.accent }]}>
                {Math.round(ruler.angleDeg)}°
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void hapticSelection();
                onClose();
              }}
              style={[
                styles.closeKnob,
                { backgroundColor: palette.bgSurface, borderColor: palette.border },
              ]}
              accessibilityLabel="Hide ruler"
            >
              <X size={14} color={palette.textSecondary} />
            </Pressable>
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  rulerBar: {
    position: 'absolute',
    borderTopWidth: 1.8,
    borderBottomWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 19,
  },
  centerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  anglePill: {
    minWidth: 48,
    height: 30,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  angleText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  closeKnob: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
