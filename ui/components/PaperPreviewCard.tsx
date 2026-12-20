/**
 * Visual miniature stationery preview card for "I Love Notes".
 * Renders an actual scaled SVG paper sheet with its exact paper tone fill,
 * hairline border, and vector ruling pattern (Lined, Grid, Dotted, Cornell, To-Do, Blank).
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { Check } from 'lucide-react-native';
import type { PaperBackgroundId, PaperTemplateId } from '../../data/models/types';
import { useTheme } from '../theme/ThemeProvider';
import { PAPER_PALETTES, radii, spacing, typography } from '../theme/tokens';

export interface PaperPreviewCardProps {
  templateId: PaperTemplateId;
  background: PaperBackgroundId;
  label: string;
  selected: boolean;
  onPress: () => void;
  width?: number;
}

export function PaperPreviewCard({
  templateId,
  background,
  label,
  selected,
  onPress,
  width = 76,
}: PaperPreviewCardProps) {
  const { palette } = useTheme();
  const paper = PAPER_PALETTES[background] ?? PAPER_PALETTES.white;
  const sheetW = 60;
  const sheetH = 76;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label} paper option`}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          backgroundColor: selected ? palette.accentSoft : palette.bgSurface,
          borderColor: selected ? palette.accent : palette.border,
          borderWidth: selected ? 1.8 : 1,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.previewWrap}>
        <Svg width={sheetW} height={sheetH} viewBox={`0 0 ${sheetW} ${sheetH}`}>
          <Rect
            x={1}
            y={1}
            width={sheetW - 2}
            height={sheetH - 2}
            rx={4}
            fill={paper.fill}
            stroke={paper.borderColor}
            strokeWidth={1.1}
          />

          {templateId === 'lined' ? (
            <>
              <Line x1={7} y1={13} x2={sheetW - 7} y2={13} stroke={paper.marginColor} strokeWidth={1} />
              <Line x1={7} y1={15.5} x2={sheetW - 7} y2={15.5} stroke={paper.lineColor} strokeWidth={0.8} />
              <Line x1={14} y1={2} x2={14} y2={sheetH - 2} stroke={paper.marginColor} strokeWidth={0.85} />
              {[23, 31, 39, 47, 55, 63, 70].map((y) => (
                <Line
                  key={y}
                  x1={7}
                  y1={y}
                  x2={sheetW - 7}
                  y2={y}
                  stroke={paper.lineColor}
                  strokeWidth={0.8}
                />
              ))}
            </>
          ) : null}

          {templateId === 'grid' ? (
            <>
              {[12, 20, 28, 36, 44, 52].map((x) => (
                <Line
                  key={`gx_${x}`}
                  x1={x}
                  y1={8}
                  x2={x}
                  y2={sheetH - 8}
                  stroke={paper.lineColor}
                  strokeWidth={0.75}
                />
              ))}
              {[12, 20, 28, 36, 44, 52, 60, 68].map((y) => (
                <Line
                  key={`gy_${y}`}
                  x1={8}
                  y1={y}
                  x2={sheetW - 8}
                  y2={y}
                  stroke={paper.lineColor}
                  strokeWidth={0.75}
                />
              ))}
            </>
          ) : null}

          {templateId === 'dotted' ? (
            <>
              {[12, 21, 30, 39, 48].map((x) =>
                [12, 21, 30, 39, 48, 57, 66].map((y) => (
                  <Circle key={`d_${x}_${y}`} cx={x} cy={y} r={1.05} fill={paper.dotColor} />
                )),
              )}
            </>
          ) : null}

          {templateId === 'cornell' ? (
            <>
              <Line x1={6} y1={14} x2={sheetW - 6} y2={14} stroke={paper.marginColor} strokeWidth={1} />
              <Line x1={19} y1={14} x2={19} y2={58} stroke={paper.marginColor} strokeWidth={1} />
              <Line x1={6} y1={58} x2={sheetW - 6} y2={58} stroke={paper.marginColor} strokeWidth={1} />
              {[22, 30, 38, 46, 54].map((y) => (
                <Line
                  key={`cy_${y}`}
                  x1={22}
                  y1={y}
                  x2={sheetW - 7}
                  y2={y}
                  stroke={paper.lineColor}
                  strokeWidth={0.8}
                />
              ))}
            </>
          ) : null}

          {templateId === 'todo' ? (
            <>
              {[16, 28, 40, 52, 64].map((y) => (
                <React.Fragment key={`td_${y}`}>
                  <Rect
                    x={9}
                    y={y - 5}
                    width={6}
                    height={6}
                    rx={1.5}
                    fill="none"
                    stroke={paper.marginColor}
                    strokeWidth={0.95}
                  />
                  <Line
                    x1={19}
                    y1={y}
                    x2={sheetW - 8}
                    y2={y}
                    stroke={paper.lineColor}
                    strokeWidth={0.85}
                  />
                </React.Fragment>
              ))}
            </>
          ) : null}
        </Svg>

        {selected ? (
          <View style={[styles.checkBadge, { backgroundColor: palette.accent }]}>
            <Check size={11} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: selected ? palette.accent : palette.textBody,
            fontWeight: selected ? typography.weight.semibold : typography.weight.regular,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xxs,
    alignItems: 'center',
    gap: 6,
  },
  previewWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    textAlign: 'center',
  },
});
