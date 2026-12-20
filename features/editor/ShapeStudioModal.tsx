/**
 * Customizable Predefined Shapes Studio Modal for "I Love Notes".
 * Used for both inserting a new shape and editing an already-placed shape's
 * kind, stroke width, stroke style (solid/dashed/dotted), stroke color,
 * fill color, fill opacity, and size.
 */

import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path as SvgPath } from 'react-native-svg';
import { Ban, Check, Palette, Shapes, X } from 'lucide-react-native';
import type {
  ShapeKind,
  ShapeObjectPayload,
  StrokeStyleKind,
} from '../../data/models/types';
import { buildShapeSvgPath, SHAPE_CATALOG } from '../../engine/ink/shapes';
import { ColorPickerPanel } from '../../ui/components/ColorPickerPanel';
import { StudioSlider } from '../../ui/components/StudioSlider';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  PEN_COLOR_SWATCHES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';

export interface ShapeStudioModalProps {
  visible: boolean;
  mode: 'insert' | 'edit';
  initialPayload?: ShapeObjectPayload | null;
  initialSize?: { width: number; height: number } | null;
  onClose: () => void;
  onConfirm: (payload: ShapeObjectPayload, size: { width: number; height: number }) => void;
}

const SIZE_PRESETS = [
  { id: 'sm', label: 'Small', scale: 0.65 },
  { id: 'md', label: 'Medium', scale: 1.0 },
  { id: 'lg', label: 'Large', scale: 1.45 },
] as const;

const STROKE_STYLES: { id: StrokeStyleKind; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
];

const FILL_SWATCHES = [
  '#E2556E',
  '#3B6CC9',
  '#3E7D63',
  '#F5B942',
  '#8B66B8',
  '#E67E51',
  '#1A1B20',
];

function ShapeStudioBody({
  mode,
  initialPayload,
  initialSize,
  onClose,
  onConfirm,
}: Omit<ShapeStudioModalProps, 'visible'>) {
  const { palette } = useTheme();
  const [kind, setKind] = useState<ShapeKind>(initialPayload?.kind ?? 'rectangle');
  const [strokeColor, setStrokeColor] = useState<string>(
    initialPayload?.strokeColor ?? '#1A1B20',
  );
  const [strokeWidth, setStrokeWidth] = useState<number>(initialPayload?.strokeWidth ?? 3);
  const [strokeStyle, setStrokeStyle] = useState<StrokeStyleKind>(
    initialPayload?.strokeStyle ?? 'solid',
  );
  const [fillColor, setFillColor] = useState<string | null>(
    initialPayload?.fillColor ?? null,
  );
  const [fillOpacity, setFillOpacity] = useState<number>(
    initialPayload?.fillOpacity ?? 0.22,
  );
  const [width, setWidth] = useState<number>(Math.round(initialSize?.width ?? 180));
  const [height, setHeight] = useState<number>(Math.round(initialSize?.height ?? 130));
  const [pickerTarget, setPickerTarget] = useState<'stroke' | 'fill' | null>(null);
  const [isSliding, setIsSliding] = useState(false);

  const isOpenShape = kind === 'line' || kind === 'arrow';

  const handleSelectKind = (nextKind: ShapeKind) => {
    void hapticSelection();
    setKind(nextKind);
    if (mode === 'insert') {
      const spec = SHAPE_CATALOG.find((s) => s.id === nextKind);
      if (spec) {
        setWidth(spec.defaultWidth);
        setHeight(spec.defaultHeight);
      }
    }
  };

  const applySizePreset = (scale: number) => {
    void hapticSelection();
    const spec = SHAPE_CATALOG.find((s) => s.id === kind);
    const baseW = spec?.defaultWidth ?? 160;
    const baseH = spec?.defaultHeight ?? 140;
    setWidth(Math.round(baseW * scale));
    setHeight(Math.round(baseH * scale));
  };

  // Compute preview SVG geometry fitted inside 240x92 preview box
  const prevBoxW = 240;
  const prevBoxH = 92;
  const ratio = Math.min((prevBoxW - 36) / Math.max(width, 20), (prevBoxH - 22) / Math.max(height, 20));
  const drawW = Math.max(24, width * ratio);
  const drawH = Math.max(14, height * ratio);
  const drawX = (prevBoxW - drawW) * 0.5;
  const drawY = (prevBoxH - drawH) * 0.5;
  const previewPath = buildShapeSvgPath(kind, drawX, drawY, drawW, drawH, 12);
  const previewDash =
    strokeStyle === 'dashed'
      ? `${strokeWidth * 3} ${strokeWidth * 2}`
      : strokeStyle === 'dotted'
        ? `1 ${strokeWidth * 2.2}`
        : undefined;

  return (
    <View
      style={[
        styles.card,
        createSoftShadow(palette, 'lg'),
        { backgroundColor: palette.bgElevated, borderColor: palette.border },
      ]}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
        <View style={styles.headerLeft}>
          <View style={[styles.headerIcon, { backgroundColor: palette.accentSoft }]}>
            <Shapes size={18} color={palette.accent} />
          </View>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {mode === 'edit' ? 'Customize Shape' : 'Insert Shape'}
          </Text>
        </View>
        <Pressable
          onPress={onClose}
          style={[styles.closeBtn, { backgroundColor: palette.bgSubtle }]}
          accessibilityLabel="Close shape studio"
        >
          <X size={18} color={palette.textSecondary} />
        </Pressable>
      </View>

      <ScrollView
        scrollEnabled={!isSliding}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {/* Live Preview Box */}
        <View
          style={[
            styles.previewBox,
            { backgroundColor: '#FCF9F2', borderColor: palette.border },
          ]}
        >
          <Svg width={prevBoxW} height={prevBoxH} viewBox={`0 0 ${prevBoxW} ${prevBoxH}`}>
            <SvgPath
              d={previewPath}
              fill={!isOpenShape && fillColor ? fillColor : 'none'}
              fillOpacity={!isOpenShape && fillColor ? fillOpacity : 0}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={previewDash}
            />
          </Svg>
          <Text style={styles.previewDimTag}>
            {width} × {height} pt
          </Text>
        </View>

        {/* Shape Catalog Grid */}
        <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>SHAPE</Text>
        <View style={styles.shapeGrid}>
          {SHAPE_CATALOG.map((item) => {
            const active = item.id === kind;
            const iconPath = buildShapeSvgPath(item.id, 6, 6, 24, 24, 5);
            return (
              <Pressable
                key={item.id}
                onPress={() => handleSelectKind(item.id)}
                style={[
                  styles.shapeTile,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.bgSurface,
                    borderColor: active ? palette.accent : palette.border,
                    borderWidth: active ? 1.6 : 1,
                  },
                ]}
              >
                <Svg width={36} height={36} viewBox="0 0 36 36">
                  <SvgPath
                    d={iconPath}
                    fill={active ? `${palette.accent}22` : 'none'}
                    stroke={active ? palette.accent : palette.textPrimary}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.shapeTileLabel,
                    {
                      color: active ? palette.accent : palette.textSecondary,
                      fontWeight: active ? typography.weight.semibold : typography.weight.regular,
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Stroke Color */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>STROKE COLOR</Text>
          <Pressable
            onPress={() => setPickerTarget((v) => (v === 'stroke' ? null : 'stroke'))}
            style={styles.inlineLink}
          >
            <Palette size={13} color={palette.accent} />
            <Text style={[styles.inlineLinkText, { color: palette.accent }]}>
              {pickerTarget === 'stroke' ? 'Hide Picker' : 'Custom'}
            </Text>
          </Pressable>
        </View>
        <View style={styles.swatchRow}>
          {PEN_COLOR_SWATCHES.map((hex) => {
            const active = strokeColor.toLowerCase() === hex.toLowerCase();
            return (
              <Pressable
                key={`st_${hex}`}
                onPress={() => {
                  void hapticSelection();
                  setStrokeColor(hex);
                }}
                style={[
                  styles.swatchDot,
                  {
                    backgroundColor: hex,
                    borderColor: active ? palette.accent : palette.border,
                    borderWidth: active ? 3 : 1,
                  },
                ]}
              />
            );
          })}
        </View>
        {pickerTarget === 'stroke' ? (
          <ColorPickerPanel color={strokeColor} onChangeColor={setStrokeColor} />
        ) : null}

        {/* Stroke Width & Style */}
        <View style={{ marginTop: spacing.sm }}>
          <StudioSlider
            label="STROKE WIDTH"
            valueLabel={`${strokeWidth.toFixed(1)} pt`}
            min={1}
            max={12}
            step={0.5}
            value={strokeWidth}
            onChange={setStrokeWidth}
            onSlidingStart={() => setIsSliding(true)}
            onSlidingEnd={() => setIsSliding(false)}
          />
        </View>

        <View style={styles.pillRow}>
          {STROKE_STYLES.map((st) => {
            const active = strokeStyle === st.id;
            return (
              <Pressable
                key={st.id}
                onPress={() => {
                  void hapticSelection();
                  setStrokeStyle(st.id);
                }}
                style={[
                  styles.pillBtn,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.bgSurface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    {
                      color: active ? palette.accent : palette.textBody,
                      fontWeight: active ? typography.weight.semibold : typography.weight.regular,
                    },
                  ]}
                >
                  {st.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Fill Color & Opacity (for closed shapes) */}
        {!isOpenShape ? (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>FILL COLOR</Text>
              <Pressable
                onPress={() => setPickerTarget((v) => (v === 'fill' ? null : 'fill'))}
                style={styles.inlineLink}
              >
                <Palette size={13} color={palette.accent} />
                <Text style={[styles.inlineLinkText, { color: palette.accent }]}>
                  {pickerTarget === 'fill' ? 'Hide Picker' : 'Custom'}
                </Text>
              </Pressable>
            </View>
            <View style={styles.swatchRow}>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  setFillColor(null);
                }}
                accessibilityLabel="No fill"
                style={[
                  styles.swatchDot,
                  {
                    backgroundColor: palette.bgSurface,
                    borderColor: fillColor === null ? palette.accent : palette.border,
                    borderWidth: fillColor === null ? 2.5 : 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                ]}
              >
                <Ban size={14} color={palette.textSecondary} />
              </Pressable>
              {FILL_SWATCHES.map((hex) => {
                const active = fillColor?.toLowerCase() === hex.toLowerCase();
                return (
                  <Pressable
                    key={`fl_${hex}`}
                    onPress={() => {
                      void hapticSelection();
                      setFillColor(hex);
                    }}
                    style={[
                      styles.swatchDot,
                      {
                        backgroundColor: hex,
                        borderColor: active ? palette.accent : palette.border,
                        borderWidth: active ? 3 : 1,
                      },
                    ]}
                  />
                );
              })}
            </View>
            {pickerTarget === 'fill' ? (
              <ColorPickerPanel
                color={fillColor ?? '#E2556E'}
                onChangeColor={(hex) => setFillColor(hex)}
              />
            ) : null}

            {fillColor ? (
              <View style={{ marginTop: spacing.xs }}>
                <StudioSlider
                  label="FILL OPACITY"
                  valueLabel={`${Math.round(fillOpacity * 100)}%`}
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={fillOpacity}
                  onChange={setFillOpacity}
                  onSlidingStart={() => setIsSliding(true)}
                  onSlidingEnd={() => setIsSliding(false)}
                />
              </View>
            ) : null}
          </>
        ) : null}

        {/* Size Presets & Fine Width/Height */}
        <Text style={[styles.sectionLabel, { color: palette.textSecondary, marginTop: spacing.md }]}>
          SHAPE SIZE
        </Text>
        <View style={styles.pillRow}>
          {SIZE_PRESETS.map((sz) => (
            <Pressable
              key={sz.id}
              onPress={() => applySizePreset(sz.scale)}
              style={[
                styles.pillBtn,
                { backgroundColor: palette.bgSurface, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.pillText, { color: palette.textBody }]}>{sz.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.dimSlidersRow}>
          <View style={{ flex: 1 }}>
            <StudioSlider
              label="Width"
              valueLabel={`${width}pt`}
              min={40}
              max={460}
              step={10}
              value={width}
              onChange={(w) => {
                setWidth(w);
                if (kind === 'square' || kind === 'circle') setHeight(w);
              }}
              onSlidingStart={() => setIsSliding(true)}
              onSlidingEnd={() => setIsSliding(false)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <StudioSlider
              label="Height"
              valueLabel={`${height}pt`}
              min={24}
              max={460}
              step={10}
              value={height}
              onChange={(h) => {
                setHeight(h);
                if (kind === 'square' || kind === 'circle') setWidth(h);
              }}
              onSlidingStart={() => setIsSliding(true)}
              onSlidingEnd={() => setIsSliding(false)}
            />
          </View>
        </View>
      </ScrollView>

      {/* Primary Action */}
      <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
        <Pressable
          onPress={() => {
            void hapticImpact('light');
            onConfirm(
              {
                kind,
                strokeColor,
                strokeWidth,
                strokeStyle,
                fillColor: isOpenShape ? null : fillColor,
                fillOpacity,
                cornerRadius: 14,
              },
              { width, height },
            );
            onClose();
          }}
          style={[
            styles.confirmBtn,
            { backgroundColor: palette.accent },
            createSoftShadow(palette, 'accent'),
          ]}
        >
          <Check size={18} color="#FFFFFF" strokeWidth={2.5} />
          <Text style={styles.confirmBtnText}>
            {mode === 'edit' ? 'Apply Shape Style' : 'Add Shape to Page'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ShapeStudioModal(props: ShapeStudioModalProps) {
  const { visible, onClose, mode, initialPayload, initialSize } = props;
  const { palette } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={styles.dialogWrap}>
          {visible ? (
            <ShapeStudioBody
              key={`shape_${mode}_${initialPayload?.kind ?? 'new'}_${initialSize?.width ?? 0}`}
              mode={mode}
              initialPayload={initialPayload}
              initialSize={initialSize}
              onClose={onClose}
              onConfirm={props.onConfirm}
            />
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  dialogWrap: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
  },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: spacing.md,
  },
  previewBox: {
    height: 100,
    borderRadius: radii.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    position: 'relative',
  },
  previewDimTag: {
    position: 'absolute',
    bottom: 6,
    right: 10,
    fontSize: 10,
    color: 'rgba(26, 27, 32, 0.52)',
    fontVariant: ['tabular-nums'],
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  sectionLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
    marginBottom: spacing.xs,
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  inlineLinkText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  shapeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  shapeTile: {
    width: '18.2%',
    minWidth: 66,
    paddingVertical: 6,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  shapeTileLabel: {
    fontSize: 10,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatchDot: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
  },
  pillRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  pillBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: typography.size.caption,
  },
  dimSlidersRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  footer: {
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  confirmBtn: {
    minHeight: touchTarget.minSize + 4,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
});
