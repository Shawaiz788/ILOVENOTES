/**
 * Adaptive Editor Toolbar for "I Love Notes".
 * - Compact screens (<600dp): ergonomic thumb-zone bottom bar + upward floating options popover.
 * - Medium / Expanded tablets (>=600dp): sleek floating top toolbar pill + downward popover.
 * Supports Fountain, Ballpoint, Brush, Pencil, Highlighter, Stroke/Precision Eraser,
 * Pan/Hand tool, customizable color swatches + favorites, thickness selector, and palm-rejection toggle.
 */

import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  Brush,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  PenTool,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react-native';
import type { PenToolType } from '../../data/models/types';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  HIGHLIGHTER_SWATCHES,
  PEN_COLOR_SWATCHES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';
import { useSettingsStore } from '../settings/settingsStore';
import { useEditorStore } from './editorStore';

interface EditorToolbarProps {
  mode: 'bottom' | 'floating-top';
  bottomInset?: number;
}

const PEN_STYLES: { id: PenToolType; label: string }[] = [
  { id: 'fountain', label: 'Fountain' },
  { id: 'ballpoint', label: 'Ballpoint' },
  { id: 'brush', label: 'Brush' },
  { id: 'pencil', label: 'Pencil' },
];

const PEN_WIDTH_PRESETS = [1.8, 3.0, 4.8, 7.5];
const HIGHLIGHTER_WIDTH_PRESETS = [14, 22, 32, 44];
const ERASER_SIZE_PRESETS = [
  { label: 'Small', radius: 10 },
  { label: 'Medium', radius: 18 },
  { label: 'Large', radius: 32 },
];

export function EditorToolbar({ mode, bottomInset = 0 }: EditorToolbarProps) {
  const { palette } = useTheme();
  const [popover, setPopover] = useState<'pen' | 'highlighter' | 'eraser' | null>(null);

  const {
    activeTool,
    lastPenTool,
    toolSettings,
    recentColors,
    favoritePens,
    eraserRadius,
    eraserHighlighterOnly,
    setActiveTool,
    setActiveColor,
    setActiveWidth,
    setEraserRadius,
    setEraserHighlighterOnly,
    applyFavoritePen,
    saveCurrentAsFavoritePen,
    clearCurrentPage,
  } = useEditorStore();

  const { highlighterStraightAssist, setHighlighterStraightAssist } = useSettingsStore();

  const isPenActive =
    activeTool === 'fountain' ||
    activeTool === 'ballpoint' ||
    activeTool === 'brush' ||
    activeTool === 'pencil';
  const isHighlighterActive = activeTool === 'highlighter';
  const isEraserActive = activeTool === 'eraser_stroke' || activeTool === 'eraser_pixel';
  const isPanActive = activeTool === 'pan';

  const currentPenKey: PenToolType = isPenActive
    ? activeTool
    : lastPenTool === 'highlighter'
      ? 'fountain'
      : lastPenTool;
  const activePenColor = toolSettings[currentPenKey].color;
  const activePenWidth = toolSettings[currentPenKey].width;
  const activeHiColor = toolSettings.highlighter.color;
  const activeHiWidth = toolSettings.highlighter.width;

  const handleTapPen = () => {
    void hapticSelection();
    if (isPenActive) {
      setPopover((prev) => (prev === 'pen' ? null : 'pen'));
    } else {
      setActiveTool(currentPenKey);
      setPopover(null);
    }
  };

  const handleTapHighlighter = () => {
    void hapticSelection();
    if (isHighlighterActive) {
      setPopover((prev) => (prev === 'highlighter' ? null : 'highlighter'));
    } else {
      setActiveTool('highlighter');
      setPopover(null);
    }
  };

  const handleTapEraser = () => {
    void hapticSelection();
    if (isEraserActive) {
      setPopover((prev) => (prev === 'eraser' ? null : 'eraser'));
    } else {
      setActiveTool('eraser_stroke');
      setPopover(null);
    }
  };

  const handleTapPan = () => {
    void hapticSelection();
    setActiveTool('pan');
    setPopover(null);
  };

  const quickSwatches = isHighlighterActive
    ? HIGHLIGHTER_SWATCHES.slice(0, 4)
    : recentColors.slice(0, 4);

  const activeColor = isHighlighterActive ? activeHiColor : activePenColor;
  const activeWidth = isHighlighterActive ? activeHiWidth : activePenWidth;

  const popoverCard = popover ? (
    <View
      style={[
        styles.popover,
        mode === 'bottom' ? styles.popoverAbove : styles.popoverBelow,
        createSoftShadow(palette, 'lg'),
        {
          backgroundColor: palette.bgSurface,
          borderColor: palette.border,
        },
      ]}
    >
      {popover === 'pen' ? (
        <View>
          {/* Pen types */}
          <Text style={[styles.popLabel, { color: palette.textSecondary }]}>PEN TYPE</Text>
          <View style={styles.pillRow}>
            {PEN_STYLES.map((st) => {
              const selected = activeTool === st.id;
              return (
                <Pressable
                  key={st.id}
                  onPress={() => {
                    void hapticSelection();
                    setActiveTool(st.id);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: selected ? palette.accent : palette.textPrimary,
                        fontWeight: selected
                          ? typography.weight.semibold
                          : typography.weight.regular,
                      },
                    ]}
                  >
                    {st.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Colors */}
          <Text style={[styles.popLabel, { color: palette.textSecondary, marginTop: spacing.md }]}>
            INK COLOR
          </Text>
          <View style={styles.swatchGrid}>
            {PEN_COLOR_SWATCHES.map((hex) => {
              const selected = activePenColor === hex;
              return (
                <Pressable
                  key={hex}
                  onPress={() => {
                    void hapticSelection();
                    setActiveColor(hex);
                  }}
                  accessibilityLabel={`Select ink color ${hex}`}
                  style={[
                    styles.colorCircle,
                    {
                      backgroundColor: hex,
                      borderColor: selected ? palette.accent : palette.border,
                      borderWidth: selected ? 3 : 1,
                    },
                  ]}
                />
              );
            })}
          </View>

          {/* Thickness */}
          <View style={styles.widthHeader}>
            <Text style={[styles.popLabel, { color: palette.textSecondary }]}>THICKNESS</Text>
            <Text style={[styles.monoVal, { color: palette.textPrimary }]}>
              {activePenWidth.toFixed(1)} pt
            </Text>
          </View>
          <View style={styles.widthRow}>
            <IconButton
              icon={<Minus size={16} color={palette.textPrimary} />}
              onPress={() => setActiveWidth(Math.max(1.0, Number((activePenWidth - 0.6).toFixed(1))))}
              accessibilityLabel="Decrease pen thickness"
            />
            {PEN_WIDTH_PRESETS.map((w) => {
              const selected = Math.abs(activePenWidth - w) < 0.35;
              return (
                <Pressable
                  key={w}
                  onPress={() => {
                    void hapticSelection();
                    setActiveWidth(w);
                  }}
                  style={[
                    styles.widthDotBtn,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: Math.min(20, Math.max(4, w * 2.1)),
                      height: Math.min(20, Math.max(4, w * 2.1)),
                      borderRadius: radii.pill,
                      backgroundColor: activePenColor,
                    }}
                  />
                </Pressable>
              );
            })}
            <IconButton
              icon={<Plus size={16} color={palette.textPrimary} />}
              onPress={() => setActiveWidth(Math.min(16, Number((activePenWidth + 0.6).toFixed(1))))}
              accessibilityLabel="Increase pen thickness"
            />
          </View>

          {/* Favorite Pens */}
          <View style={styles.widthHeader}>
            <Text style={[styles.popLabel, { color: palette.textSecondary }]}>FAVORITE PENS</Text>
            <Pressable
              onPress={() => {
                void hapticImpact('light');
                saveCurrentAsFavoritePen();
              }}
              style={styles.saveFavBtn}
            >
              <Star size={13} color={palette.accent} />
              <Text style={[styles.saveFavText, { color: palette.accent }]}>Save Current</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.favRow}>
              {favoritePens.map((fav) => (
                <Pressable
                  key={fav.id}
                  onPress={() => {
                    void hapticSelection();
                    applyFavoritePen(fav);
                    setPopover(null);
                  }}
                  style={[
                    styles.favChip,
                    { backgroundColor: palette.bgCanvas, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.favDot, { backgroundColor: fav.color }]} />
                  <Text style={[styles.favText, { color: palette.textPrimary }]}>{fav.label}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : popover === 'highlighter' ? (
        <View>
          <Text style={[styles.popLabel, { color: palette.textSecondary }]}>HIGHLIGHTER COLOR</Text>
          <View style={styles.swatchGrid}>
            {HIGHLIGHTER_SWATCHES.map((hex) => {
              const selected = activeHiColor === hex;
              return (
                <Pressable
                  key={hex}
                  onPress={() => {
                    void hapticSelection();
                    setActiveColor(hex);
                  }}
                  style={[
                    styles.colorCircle,
                    {
                      backgroundColor: hex,
                      borderColor: selected ? palette.accent : palette.border,
                      borderWidth: selected ? 3 : 1,
                    },
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.widthHeader}>
            <Text style={[styles.popLabel, { color: palette.textSecondary }]}>WIDTH</Text>
            <Text style={[styles.monoVal, { color: palette.textPrimary }]}>
              {Math.round(activeHiWidth)} pt
            </Text>
          </View>
          <View style={styles.pillRow}>
            {HIGHLIGHTER_WIDTH_PRESETS.map((w) => {
              const selected = Math.abs(activeHiWidth - w) < 2;
              return (
                <Pressable
                  key={w}
                  onPress={() => {
                    void hapticSelection();
                    setActiveWidth(w);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: selected ? palette.accent : palette.textPrimary }]}>
                    {w}pt
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1, marginRight: spacing.sm }}>
              <Text style={[styles.switchTitle, { color: palette.textPrimary }]}>
                Draw in Straight Line
              </Text>
              <Text style={[styles.switchSub, { color: palette.textSecondary }]}>
                Snaps highlighter neatly to ruled text lines
              </Text>
            </View>
            <Switch
              value={highlighterStraightAssist}
              onValueChange={setHighlighterStraightAssist}
              trackColor={{ false: palette.bgSubtle, true: palette.accent }}
            />
          </View>
        </View>
      ) : (
        <View>
          <Text style={[styles.popLabel, { color: palette.textSecondary }]}>ERASER MODE</Text>
          <View style={styles.pillRow}>
            <Pressable
              onPress={() => {
                void hapticSelection();
                setActiveTool('eraser_stroke');
              }}
              style={[
                styles.pill,
                {
                  backgroundColor:
                    activeTool === 'eraser_stroke' ? palette.accentSoft : palette.bgCanvas,
                  borderColor:
                    activeTool === 'eraser_stroke' ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  {
                    color:
                      activeTool === 'eraser_stroke' ? palette.accent : palette.textPrimary,
                  },
                ]}
              >
                Stroke Eraser
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void hapticSelection();
                setActiveTool('eraser_pixel');
              }}
              style={[
                styles.pill,
                {
                  backgroundColor:
                    activeTool === 'eraser_pixel' ? palette.accentSoft : palette.bgCanvas,
                  borderColor:
                    activeTool === 'eraser_pixel' ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  {
                    color:
                      activeTool === 'eraser_pixel' ? palette.accent : palette.textPrimary,
                  },
                ]}
              >
                Precision Eraser
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.popLabel, { color: palette.textSecondary, marginTop: spacing.md }]}>
            ERASER SIZE
          </Text>
          <View style={styles.pillRow}>
            {ERASER_SIZE_PRESETS.map((sz) => {
              const selected = eraserRadius === sz.radius;
              return (
                <Pressable
                  key={sz.label}
                  onPress={() => {
                    void hapticSelection();
                    setEraserRadius(sz.radius);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: selected ? palette.accent : palette.textPrimary }]}>
                    {sz.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchTitle, { color: palette.textPrimary, flex: 1 }]}>
              Erase Highlighter Only
            </Text>
            <Switch
              value={eraserHighlighterOnly}
              onValueChange={setEraserHighlighterOnly}
              trackColor={{ false: palette.bgSubtle, true: palette.accent }}
            />
          </View>

          <Pressable
            onPress={() => {
              void hapticImpact('medium');
              clearCurrentPage();
              setPopover(null);
            }}
            style={[
              styles.clearPageBtn,
              { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
            ]}
          >
            <Trash2 size={16} color={palette.danger} />
            <Text style={[styles.clearPageText, { color: palette.danger }]}>Clear Page</Text>
          </Pressable>
        </View>
      )}
    </View>
  ) : null;

  const PenIcon =
    currentPenKey === 'brush'
      ? Brush
      : currentPenKey === 'pencil'
        ? Pencil
        : PenTool;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        mode === 'bottom'
          ? { paddingBottom: Math.max(bottomInset, spacing.xs) }
          : styles.wrapperFloatingTop,
      ]}
    >
      {mode === 'bottom' ? popoverCard : null}

      <View
        style={[
          styles.bar,
          mode === 'floating-top' ? styles.barFloating : styles.barBottom,
          createSoftShadow(palette, 'md'),
          {
            backgroundColor: palette.bgSurface,
            borderColor: palette.border,
          },
        ]}
      >
        {/* Primary tool buttons */}
        <View style={styles.toolGroup}>
          <IconButton
            testID="tool-pen"
            active={isPenActive}
            onPress={handleTapPen}
            accessibilityLabel="Pen tool (tap again for options)"
            icon={
              <PenIcon
                size={20}
                color={isPenActive ? palette.accent : palette.textPrimary}
              />
            }
          />
          <IconButton
            testID="tool-highlighter"
            active={isHighlighterActive}
            onPress={handleTapHighlighter}
            accessibilityLabel="Highlighter tool (tap again for options)"
            icon={
              <Highlighter
                size={20}
                color={isHighlighterActive ? palette.accent : palette.textPrimary}
              />
            }
          />
          <IconButton
            testID="tool-eraser"
            active={isEraserActive}
            onPress={handleTapEraser}
            accessibilityLabel="Eraser tool (tap again for options)"
            icon={
              <Eraser
                size={20}
                color={isEraserActive ? palette.accent : palette.textPrimary}
              />
            }
          />
          <IconButton
            testID="tool-pan"
            active={isPanActive}
            onPress={handleTapPan}
            accessibilityLabel="Hand pan tool"
            icon={
              <Hand
                size={20}
                color={isPanActive ? palette.accent : palette.textPrimary}
              />
            }
          />
        </View>

        <View style={[styles.vertDivider, { backgroundColor: palette.border }]} />

        {/* Quick color swatches + thickness badge */}
        <View style={styles.swatchBar}>
          {quickSwatches.map((hex) => {
            const selected = (isPenActive || isHighlighterActive) && activeColor === hex;
            return (
              <Pressable
                key={hex}
                onPress={() => {
                  void hapticSelection();
                  if (!isPenActive && !isHighlighterActive) {
                    setActiveTool(currentPenKey);
                  }
                  setActiveColor(hex);
                }}
                accessibilityLabel={`Quick color ${hex}`}
                style={styles.quickSwatchHit}
              >
                <View
                  style={[
                    styles.quickSwatchDot,
                    {
                      backgroundColor: hex,
                      borderColor: selected ? palette.accent : palette.border,
                      borderWidth: selected ? 2.5 : 1,
                      transform: [{ scale: selected ? 1.15 : 1 }],
                    },
                  ]}
                />
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => {
              void hapticSelection();
              if (isEraserActive) {
                setPopover((p) => (p === 'eraser' ? null : 'eraser'));
              } else if (isHighlighterActive) {
                setPopover((p) => (p === 'highlighter' ? null : 'highlighter'));
              } else {
                setPopover((p) => (p === 'pen' ? null : 'pen'));
              }
            }}
            accessibilityLabel="Tool options and thickness"
            style={[
              styles.optionsTrigger,
              {
                backgroundColor: popover ? palette.accentSoft : palette.bgCanvas,
                borderColor: popover ? palette.accentBorder : palette.border,
              },
            ]}
          >
            <Sparkles size={14} color={palette.accent} />
            <Text style={[styles.optionsText, { color: palette.textPrimary }]}>
              {isEraserActive ? `${eraserRadius}pt` : `${activeWidth.toFixed(0)}pt`}
            </Text>
          </Pressable>
        </View>
      </View>

      {mode === 'floating-top' ? popoverCard : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    zIndex: 20,
  },
  wrapperFloatingTop: {
    position: 'absolute',
    top: spacing.sm,
    left: 0,
    right: 0,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
  },
  barFloating: {
    borderRadius: radii.xl,
  },
  barBottom: {
    width: '96%',
    maxWidth: 520,
    borderRadius: radii.xl,
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  toolGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  vertDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    marginHorizontal: spacing.xs,
  },
  swatchBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  quickSwatchHit: {
    width: 34,
    height: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSwatchDot: {
    width: 20,
    height: 20,
    borderRadius: radii.pill,
  },
  optionsTrigger: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginLeft: spacing.xxs,
  },
  optionsText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  popover: {
    width: '92%',
    maxWidth: 380,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  popoverAbove: {
    marginBottom: spacing.xs,
  },
  popoverBelow: {
    marginTop: spacing.xs,
  },
  popLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
    marginBottom: spacing.xs,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  pill: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: typography.size.caption,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  colorCircle: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
  },
  widthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  monoVal: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  widthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  widthDotBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveFavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  saveFavText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  favRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  favChip: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  favDot: {
    width: 12,
    height: 12,
    borderRadius: radii.pill,
  },
  favText: {
    fontSize: typography.size.caption,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  switchTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  switchSub: {
    fontSize: typography.size.caption,
  },
  clearPageBtn: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  clearPageText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
});
