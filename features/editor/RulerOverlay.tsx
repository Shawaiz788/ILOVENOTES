/**
 * Interactive Magnetic Studio Ruler Overlay for "I Love Notes".
 *
 * - Translucent frosted stationery ruler with crisp millimeter & centimeter SVG ticks
 *   along both straight edges.
 * - Drag anywhere on the ruler body to reposition; drag the rotate knob to spin smoothly
 *   (magnetically clicks at multiples of 15° with subtle haptic feedback); tap 0°/45°/90°
 *   quick pills for instant angles.
 * - Outer wrapper uses `pointerEvents="box-none"` so drawing right along either edge
 *   passes straight through to `SkiaPageCanvas` for razor-straight magnetic line snapping!
 */

import React, { useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { RotateCw, X } from 'lucide-react-native';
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
  const moveStartRef = useRef<{ pageX: number; pageY: number; cx: number; cy: number } | null>(
    null,
  );
  const rotStartRef = useRef<{ startAngle: number; startPointerAngle: number } | null>(null);
  const lastSnappedDegRef = useRef<number>(ruler.angleDeg);

  if (!ruler.visible) return null;

  const handleMoveGrant = (e: GestureResponderEvent) => {
    moveStartRef.current = {
      pageX: e.nativeEvent.pageX,
      pageY: e.nativeEvent.pageY,
      cx: ruler.cx,
      cy: ruler.cy,
    };
  };

  const handleMoveDrag = (e: GestureResponderEvent) => {
    const st = moveStartRef.current;
    if (!st) return;
    const dx = e.nativeEvent.pageX - st.pageX;
    const dy = e.nativeEvent.pageY - st.pageY;
    onChange({
      ...ruler,
      cx: Math.max(20, Math.min(viewport.width - 20, st.cx + dx)),
      cy: Math.max(20, Math.min(viewport.height - 20, st.cy + dy)),
    });
  };

  const handleMoveEnd = () => {
    moveStartRef.current = null;
  };

  const handleRotGrant = (e: GestureResponderEvent) => {
    const startPointerAngle =
      (Math.atan2(e.nativeEvent.pageY - ruler.cy, e.nativeEvent.pageX - ruler.cx) * 180) / Math.PI;
    rotStartRef.current = {
      startAngle: ruler.angleDeg,
      startPointerAngle,
    };
    lastSnappedDegRef.current = ruler.angleDeg;
  };

  const handleRotDrag = (e: GestureResponderEvent) => {
    const st = rotStartRef.current;
    if (!st) return;
    const currPointerAngle =
      (Math.atan2(e.nativeEvent.pageY - ruler.cy, e.nativeEvent.pageX - ruler.cx) * 180) / Math.PI;
    const delta = currPointerAngle - st.startPointerAngle;
    const nextAngle = snapRulerAngle(st.startAngle + delta);
    if (nextAngle !== lastSnappedDegRef.current && nextAngle % 15 === 0) {
      void hapticSelection();
    }
    lastSnappedDegRef.current = nextAngle;
    onChange({ ...ruler, angleDeg: nextAngle });
  };

  const handleRotEnd = () => {
    rotStartRef.current = null;
  };

  const tickCount = Math.floor(ruler.length / 8);
  const tickColor = isDark ? 'rgba(245, 243, 238, 0.55)' : 'rgba(26, 27, 32, 0.48)';
  const rulerBg = isDark ? 'rgba(32, 36, 46, 0.84)' : 'rgba(255, 253, 248, 0.88)';

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Rotated Ruler Body */}
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleMoveGrant}
        onResponderMove={handleMoveDrag}
        onResponderRelease={handleMoveEnd}
        onResponderTerminate={handleMoveEnd}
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

        {/* Center Angle Readout & Quick Controls */}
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

          {/* Dedicated 1-Finger Rotate Knob */}
          <View
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={handleRotGrant}
            onResponderMove={handleRotDrag}
            onResponderRelease={handleRotEnd}
            onResponderTerminate={handleRotEnd}
            style={[
              styles.rotateKnob,
              { backgroundColor: palette.accent },
            ]}
            accessibilityLabel="Drag to rotate ruler"
          >
            <RotateCw size={14} color="#FFFFFF" />
          </View>

          <Pressable
            onPress={() => {
              void hapticSelection();
              onClose();
            }}
            style={[styles.closeKnob, { backgroundColor: palette.bgSurface, borderColor: palette.border }]}
            accessibilityLabel="Hide ruler"
          >
            <X size={14} color={palette.textSecondary} />
          </Pressable>
        </View>
      </View>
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
    minWidth: 46,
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
  rotateKnob: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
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
