/**
 * Adaptive Editor Toolbar for "I Love Notes".
 *
 * Key upgrades:
 * - Tap ANY empty space outside a popover to dismiss it automatically!
 * - Distinct stationery nib SVG symbols for Fountain, Ballpoint, Brush, Pencil, Highlighter, Lasso.
 * - Full HSV Color Selector right inside Pen & Highlighter popovers.
 * - Smoothing ON/OFF toggle, Hold-to-Smooth/Snap toggle, and Scribble-to-Erase toggle.
 * - Direct toolbar buttons for Lasso, Insert Image, and Insert Table!
 */

import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  Path as SvgPath,
  Stop,
} from 'react-native-svg';
import {
  Eraser,
  Hand,
  ImagePlus,
  Minus,
  Palette,
  Plus,
  Ruler,
  Shapes,
  Star,
  Table as TableIcon,
  Trash2,
} from 'lucide-react-native';
import type { InkEffectId, PenToolType, StrokePoint } from '../../data/models/types';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  HOLD_SNAP_PRESETS,
  outlineToSvgPath,
  STABILIZER_PRESETS,
  TOOL_DEFAULTS,
} from '../../engine/ink/smoothing';
import { ColorPickerPanel } from '../../ui/components/ColorPickerPanel';
import { IconButton } from '../../ui/components/IconButton';
import { StudioSlider } from '../../ui/components/StudioSlider';
import {
  HighlighterNibIcon,
  LaserPointerIcon,
  LassoLoopIcon,
  PenToolSymbol,
  StylusOnlyIcon,
  TouchWriteIcon,
} from '../../ui/components/ToolIcons';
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
  mode: 'bottom' | 'docked-top';
  bottomInset?: number;
  rulerVisible: boolean;
  onToggleRuler: () => void;
  onInsertShape: () => void;
  onInsertImage: () => void;
  onInsertTable: () => void;
  onToggleStylusOnly?: (nextValue: boolean) => void;
  onFavoritePinResult?: (added: boolean) => void;
}

const INK_EFFECT_OPTIONS: { id: InkEffectId; label: string; accentDot?: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'rainbow', label: 'Rainbow', accentDot: '#FF4D9D' },
  { id: 'neon', label: 'Neon', accentDot: '#00E5FF' },
  { id: 'glitter', label: 'Glitter', accentDot: '#FFD426' },
  { id: 'shadow', label: '3D Shadow', accentDot: '#5A6170' },
  { id: 'outline', label: 'Outline', accentDot: '#7D5BA6' },
  { id: 'gradient', label: 'Gradient', accentDot: '#FF8A2B' },
];

const LASER_SWATCHES = ['#FF2E54', '#2F80FF', '#1AD17A', '#FFB800', '#A855F7'];
const LASER_DURATION_PRESETS = [
  { label: '0.5s', ms: 500 },
  { label: '0.9s', ms: 900 },
  { label: '1.5s', ms: 1500 },
];

const PEN_STYLES: { id: PenToolType; label: string }[] = [
  { id: 'fountain', label: 'Fountain' },
  { id: 'ballpoint', label: 'Ballpoint' },
  { id: 'brush', label: 'Brush' },
  { id: 'pencil', label: 'Pencil' },
];

const PEN_WIDTH_PRESETS = [1.6, 2.8, 4.5, 7.2];
const HIGHLIGHTER_WIDTH_PRESETS = [14, 22, 32, 44];
const ERASER_SIZE_PRESETS = [
  { label: 'Small', radius: 10 },
  { label: 'Medium', radius: 18 },
  { label: 'Large', radius: 32 },
];

const PREVIEW_SAMPLE_POINTS: StrokePoint[] = Array.from({ length: 24 }, (_, i) => {
  const frac = i / 23;
  return {
    x: 20 + frac * 260,
    y: 26 + Math.sin(frac * Math.PI * 2.2) * 11,
    pressure: 0.35 + 0.55 * Math.sin(frac * Math.PI),
    tilt: 0.1,
    t: i * 16,
  };
});

export function EditorToolbar({
  mode,
  bottomInset = 0,
  rulerVisible,
  onToggleRuler,
  onInsertShape,
  onInsertImage,
  onInsertTable,
  onToggleStylusOnly,
  onFavoritePinResult,
}: EditorToolbarProps) {
  const { palette } = useTheme();
  const [popover, setPopover] = useState<'pen' | 'highlighter' | 'eraser' | 'laser' | null>(null);
  const [showColorWheel, setShowColorWheel] = useState(false);
  const [isSliding, setIsSliding] = useState(false);

  const {
    activeTool,
    lastPenTool,
    toolSettings,
    recentColors,
    eraserRadius,
    eraserHighlighterOnly,
    setActiveTool,
    setActiveColor,
    setActiveWidth,
    setActiveInkEffect,
    setEraserRadius,
    setEraserHighlighterOnly,
    clearCurrentPage,
  } = useEditorStore();

  const {
    stabilizerLevel,
    holdToSnapDelayMs,
    laserColor,
    laserDurationMs,
    stylusOnlyMode,
    scribbleToEraseEnabled,
    highlighterStraightAssist,
    setStabilizerLevel,
    setHoldToSnapDelayMs,
    setLaserColor,
    setLaserDurationMs,
    setStylusOnlyMode,
    setAutoDetectStylus,
    setScribbleToEraseEnabled,
    setHighlighterStraightAssist,
    addFavoritePen,
  } = useSettingsStore();

  const isPenActive =
    activeTool === 'fountain' ||
    activeTool === 'ballpoint' ||
    activeTool === 'brush' ||
    activeTool === 'pencil';
  const isHighlighterActive = activeTool === 'highlighter';
  const isEraserActive = activeTool === 'eraser_stroke' || activeTool === 'eraser_pixel';
  const isLassoActive = activeTool === 'lasso';
  const isLaserActive = activeTool === 'laser';
  const isPanActive = activeTool === 'pan';

  const currentPenKey: PenToolType = isPenActive
    ? activeTool
    : lastPenTool === 'highlighter'
      ? 'fountain'
      : lastPenTool;
  const activePenColor = toolSettings[currentPenKey].color;
  const activePenWidth = toolSettings[currentPenKey].width;
  const activePenEffect: InkEffectId = toolSettings[currentPenKey].inkEffect ?? 'solid';
  const activeHiColor = toolSettings.highlighter.color;
  const activeHiWidth = toolSettings.highlighter.width;

  const handleTapPen = () => {
    void hapticSelection();
    if (isPenActive) {
      setPopover((prev) => (prev === 'pen' ? null : 'pen'));
      setShowColorWheel(false);
    } else {
      setActiveTool(currentPenKey);
      setPopover(null);
    }
  };

  const handleTapHighlighter = () => {
    void hapticSelection();
    if (isHighlighterActive) {
      setPopover((prev) => (prev === 'highlighter' ? null : 'highlighter'));
      setShowColorWheel(false);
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

  const handleTapLaser = () => {
    void hapticSelection();
    if (isLaserActive) {
      setPopover((prev) => (prev === 'laser' ? null : 'laser'));
    } else {
      setActiveTool('laser');
      setPopover(null);
    }
  };

  const quickSwatches = isHighlighterActive
    ? HIGHLIGHTER_SWATCHES.slice(0, 3)
    : recentColors.slice(0, 3);
  const activeColor = isHighlighterActive ? activeHiColor : activePenColor;

  const livePreviewStroke = useMemo(() => {
    const profile = TOOL_DEFAULTS[currentPenKey];
    if (profile.usesVariableWidth) {
      return {
        isFilled: true,
        d: outlineToSvgPath(
          buildVariableWidthOutline(PREVIEW_SAMPLE_POINTS, activePenWidth, currentPenKey),
        ),
        opacity: profile.opacity,
      };
    }
    return {
      isFilled: false,
      d: buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS),
      opacity: profile.opacity,
    };
  }, [currentPenKey, activePenWidth]);

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[
          styles.wrapper,
          mode === 'bottom'
            ? { paddingBottom: Math.max(bottomInset, spacing.xs) }
            : styles.wrapperDockedTop,
        ]}
      >
        <View
          style={[
            mode === 'docked-top' ? styles.barDockedTop : styles.bar,
            mode === 'bottom' ? [styles.barBottom, createSoftShadow(palette, 'md')] : null,
            {
              backgroundColor: palette.bgSurface,
              borderColor: palette.border,
              borderBottomColor: palette.borderSubtle,
            },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.barScroll}
          >
            {/* Primary writing & editing tools */}
            <IconButton
              testID="tool-pen"
              active={isPenActive}
              onPress={handleTapPen}
              accessibilityLabel="Pen tool (tap again for nib & color options)"
              icon={
                <View style={styles.iconWithDot}>
                  <PenToolSymbol
                    tool={currentPenKey}
                    size={20}
                    color={isPenActive ? palette.accent : palette.textPrimary}
                    inkColor={activePenColor}
                  />
                  <View
                    style={[
                      styles.toolColorDot,
                      { backgroundColor: activePenColor, borderColor: palette.bgSurface },
                    ]}
                  />
                </View>
              }
            />
            <IconButton
              testID="tool-highlighter"
              active={isHighlighterActive}
              onPress={handleTapHighlighter}
              accessibilityLabel="Highlighter tool (tap again for options)"
              icon={
                <View style={styles.iconWithDot}>
                  <HighlighterNibIcon
                    size={20}
                    color={isHighlighterActive ? palette.accent : palette.textPrimary}
                    inkColor={activeHiColor}
                  />
                  <View
                    style={[
                      styles.toolColorDot,
                      { backgroundColor: activeHiColor, borderColor: palette.bgSurface },
                    ]}
                  />
                </View>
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
              testID="tool-lasso"
              active={isLassoActive}
              onPress={() => {
                setActiveTool('lasso');
                setPopover(null);
              }}
              accessibilityLabel="Lasso selection tool"
              icon={
                <LassoLoopIcon
                  size={20}
                  color={isLassoActive ? palette.accent : palette.textPrimary}
                />
              }
            />
            <IconButton
              testID="tool-laser"
              active={isLaserActive}
              onPress={handleTapLaser}
              accessibilityLabel="Laser pointer tool (tap again for color & fade options)"
              icon={
                <LaserPointerIcon
                  size={20}
                  color={isLaserActive ? palette.accent : palette.textPrimary}
                  beamColor={laserColor}
                />
              }
            />

            <View style={[styles.vertDivider, { backgroundColor: palette.border }]} />

            {/* Insert objects & studio tools: Shapes, Ruler, Image, Table, Touch/Pen Toggle, Pan */}
            <IconButton
              testID="tool-shapes"
              onPress={() => {
                setPopover(null);
                onInsertShape();
              }}
              accessibilityLabel="Insert customizable shape"
              icon={<Shapes size={19} color={palette.textPrimary} />}
            />
            <IconButton
              testID="tool-ruler"
              active={rulerVisible}
              onPress={() => {
                void hapticSelection();
                setPopover(null);
                onToggleRuler();
              }}
              accessibilityLabel={rulerVisible ? 'Hide ruler' : 'Show magnetic ruler'}
              icon={<Ruler size={19} color={rulerVisible ? palette.accent : palette.textPrimary} />}
            />
            <IconButton
              testID="tool-image"
              onPress={() => {
                setPopover(null);
                onInsertImage();
              }}
              accessibilityLabel="Insert image"
              icon={<ImagePlus size={19} color={palette.textPrimary} />}
            />
            <IconButton
              testID="tool-table"
              onPress={() => {
                setPopover(null);
                onInsertTable();
              }}
              accessibilityLabel="Insert table"
              icon={<TableIcon size={19} color={palette.textPrimary} />}
            />
            <IconButton
              testID="tool-stylus-toggle"
              active={stylusOnlyMode}
              onPress={() => {
                void hapticSelection();
                const next = !stylusOnlyMode;
                setStylusOnlyMode(next);
                if (!next) {
                  // Explicitly allow finger touch writing even if Apple Pencil/S Pen was used earlier!
                  setAutoDetectStylus(false);
                }
                onToggleStylusOnly?.(next);
              }}
              accessibilityLabel={
                stylusOnlyMode
                  ? 'Pen Only writing active (tap to allow finger touch writing)'
                  : 'Touch + Pen writing active (tap to switch to Pen Only mode)'
              }
              icon={
                stylusOnlyMode ? (
                  <StylusOnlyIcon size={19} color={palette.accent} />
                ) : (
                  <TouchWriteIcon size={19} color={palette.textPrimary} />
                )
              }
            />
            <IconButton
              testID="tool-pan"
              active={isPanActive}
              onPress={() => {
                setActiveTool('pan');
                setPopover(null);
              }}
              accessibilityLabel="Hand pan tool"
              icon={<Hand size={19} color={isPanActive ? palette.accent : palette.textPrimary} />}
            />

            <View style={[styles.vertDivider, { backgroundColor: palette.border }]} />

            {/* Quick color dots + full color selector shortcut */}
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

            <IconButton
              onPress={() => {
                const target = isHighlighterActive ? 'highlighter' : 'pen';
                if (!isPenActive && !isHighlighterActive) {
                  setActiveTool(currentPenKey);
                }
                setPopover(target);
                setShowColorWheel(true);
              }}
              accessibilityLabel="Open full color picker"
              icon={<Palette size={19} color={palette.accent} />}
            />
          </ScrollView>
        </View>
      </View>

      {/* Transparent backdrop modal so tapping ANY outside space collapses the popover cleanly! */}
      <Modal
        visible={popover !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPopover(null)}
      >
        <Pressable
          style={[
            styles.popoverBackdrop,
            mode === 'bottom' ? styles.popoverAlignBottom : styles.popoverAlignTop,
          ]}
          onPress={() => setPopover(null)}
          accessibilityLabel="Tap outside to close tool menu"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.popoverCard,
              createSoftShadow(palette, 'lg'),
              {
                backgroundColor: palette.bgSurface,
                borderColor: palette.border,
                marginBottom: mode === 'bottom' ? Math.max(bottomInset, 12) + 64 : 0,
                marginTop: mode === 'docked-top' ? 116 : 0,
              },
            ]}
          >
            <ScrollView
              scrollEnabled={!isSliding}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {popover === 'pen' ? (
                <View>
                  {/* Live Calligraphic & Fancy Ink Preview Banner */}
                  <View
                    style={[
                      styles.previewBanner,
                      {
                        backgroundColor:
                          activePenEffect === 'neon' ||
                          activePenColor.toUpperCase() === '#F5F4F0' ||
                          activePenColor.toUpperCase() === '#FFFFFF'
                            ? '#1C1F26'
                            : '#FCF9F2',
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Svg width="100%" height={52} viewBox="0 0 300 52">
                      <Defs>
                        <LinearGradient id="rainbowPreview" x1="0%" y1="0%" x2="100%" y2="0%">
                          <Stop offset="0%" stopColor="#FF3B5C" />
                          <Stop offset="20%" stopColor="#FF8A2B" />
                          <Stop offset="40%" stopColor="#FFD426" />
                          <Stop offset="60%" stopColor="#2AD17E" />
                          <Stop offset="80%" stopColor="#2E90FF" />
                          <Stop offset="100%" stopColor="#8B5CF6" />
                        </LinearGradient>
                      </Defs>
                      {activePenEffect === 'neon' ? (
                        <>
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke={activePenColor}
                            strokeWidth={activePenWidth * 2.4}
                            strokeOpacity={0.35}
                            strokeLinecap="round"
                          />
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke="#FFFFFF"
                            strokeWidth={Math.max(1.4, activePenWidth * 0.55)}
                            strokeLinecap="round"
                          />
                        </>
                      ) : activePenEffect === 'outline' ? (
                        <>
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke={activePenColor}
                            strokeWidth={Math.max(activePenWidth * 1.9, activePenWidth + 3.2)}
                            strokeLinecap="round"
                          />
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke="#FCF9F2"
                            strokeWidth={Math.max(1.2, activePenWidth * 1.05)}
                            strokeLinecap="round"
                          />
                        </>
                      ) : activePenEffect === 'dotted' || activePenEffect === 'dashed' ? (
                        <SvgPath
                          d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                          fill="none"
                          stroke={activePenColor}
                          strokeWidth={activePenWidth}
                          strokeDasharray={
                            activePenEffect === 'dotted'
                              ? `0.5 ${Math.max(activePenWidth * 2.25, 4)}`
                              : `${Math.max(activePenWidth * 3.2, 7)} ${Math.max(activePenWidth * 2, 5)}`
                          }
                          strokeLinecap="round"
                        />
                      ) : livePreviewStroke.isFilled ? (
                        <SvgPath
                          d={livePreviewStroke.d}
                          fill={
                            activePenEffect === 'rainbow'
                              ? 'url(#rainbowPreview)'
                              : activePenColor
                          }
                          opacity={livePreviewStroke.opacity}
                        />
                      ) : (
                        <SvgPath
                          d={livePreviewStroke.d}
                          fill="none"
                          stroke={
                            activePenEffect === 'rainbow'
                              ? 'url(#rainbowPreview)'
                              : activePenColor
                          }
                          strokeWidth={activePenWidth}
                          strokeOpacity={livePreviewStroke.opacity}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </Svg>
                  </View>

                  <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                    PEN NIB STYLE
                  </Text>
                  <View style={styles.nibRow}>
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
                            styles.nibCard,
                            {
                              backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                              borderColor: selected ? palette.accent : palette.border,
                            },
                          ]}
                        >
                          <PenToolSymbol
                            tool={st.id}
                            size={22}
                            color={selected ? palette.accent : palette.textPrimary}
                            inkColor={activePenColor}
                          />
                          <Text
                            style={[
                              styles.nibText,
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

                  {/* Fancy Ink Styles (Goodnotes 6 Dotted/Dashed + CollaNote Rainbow/Neon/Glitter/3D Shadow/Outline/Gradient) */}
                  <Text style={[styles.popLabel, { color: palette.textSecondary, marginTop: spacing.md }]}>
                    INK STYLE &amp; EFFECTS
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.effectStrip}
                  >
                    {INK_EFFECT_OPTIONS.map((opt) => {
                      const selected = activePenEffect === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => {
                            void hapticSelection();
                            setActiveInkEffect(opt.id);
                          }}
                          style={[
                            styles.effectChip,
                            {
                              backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                              borderColor: selected ? palette.accent : palette.border,
                            },
                          ]}
                        >
                          {opt.accentDot ? (
                            <View
                              style={[styles.effectDot, { backgroundColor: opt.accentDot }]}
                            />
                          ) : null}
                          <Text
                            style={[
                              styles.effectChipText,
                              {
                                color: selected ? palette.accent : palette.textPrimary,
                                fontWeight: selected
                                  ? typography.weight.semibold
                                  : typography.weight.regular,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {/* Swatches + Full HSV Color Picker toggle */}
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                      INK COLOR
                    </Text>
                    <Pressable
                      onPress={() => {
                        void hapticSelection();
                        setShowColorWheel((v) => !v);
                      }}
                      style={styles.inlineAction}
                    >
                      <Palette size={14} color={palette.accent} />
                      <Text style={[styles.inlineActionText, { color: palette.accent }]}>
                        {showColorWheel ? 'Hide Color Picker' : 'Custom Color Picker'}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.swatchGrid}>
                    {PEN_COLOR_SWATCHES.map((hex) => {
                      const selected = activePenColor.toLowerCase() === hex.toLowerCase();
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

                  {showColorWheel ? (
                    <ColorPickerPanel color={activePenColor} onChangeColor={setActiveColor} />
                  ) : null}

                  {/* Thickness */}
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                      THICKNESS
                    </Text>
                    <Text style={[styles.monoVal, { color: palette.textPrimary }]}>
                      {activePenWidth.toFixed(1)} pt
                    </Text>
                  </View>
                  <View style={styles.widthRow}>
                    <IconButton
                      icon={<Minus size={16} color={palette.textPrimary} />}
                      onPress={() =>
                        setActiveWidth(Math.max(0.8, Number((activePenWidth - 0.5).toFixed(1))))
                      }
                      accessibilityLabel="Decrease pen width"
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
                      onPress={() =>
                        setActiveWidth(Math.min(18, Number((activePenWidth + 0.5).toFixed(1))))
                      }
                      accessibilityLabel="Increase pen width"
                    />
                  </View>

                  {/* Advanced Pen Controls: Stabilizer & Hold-to-Draw-Shape Timing */}
                  <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

                  <View style={{ marginTop: spacing.sm }}>
                    <StudioSlider
                      label="STABILIZER"
                      valueLabel={
                        stabilizerLevel === 0
                          ? 'Off'
                          : `${
                              STABILIZER_PRESETS.reduce((best, p) =>
                                Math.abs(p.value - stabilizerLevel) < Math.abs(best.value - stabilizerLevel)
                                  ? p
                                  : best,
                              ).label
                            } (${stabilizerLevel}%)`
                      }
                      min={0}
                      max={100}
                      step={5}
                      value={stabilizerLevel}
                      onChange={setStabilizerLevel}
                      onSlidingStart={() => setIsSliding(true)}
                      onSlidingEnd={() => setIsSliding(false)}
                    />
                    <View style={styles.pillRow}>
                      {STABILIZER_PRESETS.map((p) => {
                        const selected = Math.abs(stabilizerLevel - p.value) <= 5;
                        return (
                          <Pressable
                            key={p.id}
                            onPress={() => {
                              void hapticSelection();
                              setStabilizerLevel(p.value);
                            }}
                            style={[
                              styles.miniPresetPill,
                              {
                                backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                                borderColor: selected ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniPresetText,
                                {
                                  color: selected ? palette.accent : palette.textPrimary,
                                  fontWeight: selected
                                    ? typography.weight.semibold
                                    : typography.weight.regular,
                                },
                              ]}
                            >
                              {p.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={{ marginTop: spacing.md }}>
                    <StudioSlider
                      label="HOLD TO DRAW SHAPE"
                      valueLabel={
                        holdToSnapDelayMs <= 0
                          ? 'Disabled'
                          : `${(holdToSnapDelayMs / 1000).toFixed(2)}s`
                      }
                      min={0}
                      max={950}
                      step={50}
                      value={holdToSnapDelayMs}
                      onChange={(v) => setHoldToSnapDelayMs(v < 180 ? 0 : v)}
                      onSlidingStart={() => setIsSliding(true)}
                      onSlidingEnd={() => setIsSliding(false)}
                    />
                    <View style={styles.pillRow}>
                      {HOLD_SNAP_PRESETS.map((p) => {
                        const selected =
                          p.delayMs === 0
                            ? holdToSnapDelayMs === 0
                            : Math.abs(holdToSnapDelayMs - p.delayMs) <= 60;
                        return (
                          <Pressable
                            key={p.id}
                            onPress={() => {
                              void hapticSelection();
                              setHoldToSnapDelayMs(p.delayMs);
                            }}
                            style={[
                              styles.miniPresetPill,
                              {
                                backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                                borderColor: selected ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniPresetText,
                                {
                                  color: selected ? palette.accent : palette.textPrimary,
                                  fontWeight: selected
                                    ? typography.weight.semibold
                                    : typography.weight.regular,
                                },
                              ]}
                            >
                              {p.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, marginRight: spacing.sm }}>
                      <Text style={[styles.switchTitle, { color: palette.textPrimary }]}>
                        Scribble to Erase
                      </Text>
                      <Text style={[styles.switchSub, { color: palette.textSecondary }]}>
                        Scratch back-and-forth over ink to erase it quickly
                      </Text>
                    </View>
                    <Switch
                      value={scribbleToEraseEnabled}
                      onValueChange={setScribbleToEraseEnabled}
                      trackColor={{ false: palette.bgSubtle, true: palette.accent }}
                    />
                  </View>

                  {/* Save to Global Favorite Pens Dock */}
                  <Pressable
                    onPress={() => {
                      void hapticImpact('light');
                      const added = addFavoritePen(
                        currentPenKey,
                        activePenColor,
                        activePenWidth,
                        undefined,
                        activePenEffect,
                      );
                      onFavoritePinResult?.(added);
                      setPopover(null);
                    }}
                    style={[
                      styles.saveFavWideBtn,
                      { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
                    ]}
                  >
                    <Star size={16} color={palette.accent} fill={palette.accent} />
                    <Text style={[styles.saveFavWideText, { color: palette.accent }]}>
                      Pin Pen to Global Favorites Dock
                    </Text>
                  </Pressable>
                </View>
              ) : popover === 'highlighter' ? (
                <View>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                      HIGHLIGHTER COLOR
                    </Text>
                    <Pressable
                      onPress={() => setShowColorWheel((v) => !v)}
                      style={styles.inlineAction}
                    >
                      <Palette size={14} color={palette.accent} />
                      <Text style={[styles.inlineActionText, { color: palette.accent }]}>
                        {showColorWheel ? 'Hide Picker' : 'Color Picker'}
                      </Text>
                    </Pressable>
                  </View>
                  <View style={styles.swatchGrid}>
                    {HIGHLIGHTER_SWATCHES.map((hex) => {
                      const selected = activeHiColor.toLowerCase() === hex.toLowerCase();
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

                  {showColorWheel ? (
                    <ColorPickerPanel color={activeHiColor} onChangeColor={setActiveColor} />
                  ) : null}

                  <View style={styles.sectionHeaderRow}>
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
                          <Text
                            style={[
                              styles.pillText,
                              { color: selected ? palette.accent : palette.textPrimary },
                            ]}
                          >
                            {w}pt
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, marginRight: spacing.sm }}>
                      <Text style={[styles.switchTitle, { color: palette.textPrimary }]}>
                        Straight-Line Assist
                      </Text>
                      <Text style={[styles.switchSub, { color: palette.textSecondary }]}>
                        Snaps highlighter neatly along ruled lines
                      </Text>
                    </View>
                    <Switch
                      value={highlighterStraightAssist}
                      onValueChange={setHighlighterStraightAssist}
                      trackColor={{ false: palette.bgSubtle, true: palette.accent }}
                    />
                  </View>

                  <Pressable
                    onPress={() => {
                      void hapticImpact('light');
                      const added = addFavoritePen('highlighter', activeHiColor, activeHiWidth);
                      onFavoritePinResult?.(added);
                      setPopover(null);
                    }}
                    style={[
                      styles.saveFavWideBtn,
                      { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
                    ]}
                  >
                    <Star size={16} color={palette.accent} fill={palette.accent} />
                    <Text style={[styles.saveFavWideText, { color: palette.accent }]}>
                      Pin Highlighter to Favorites Dock
                    </Text>
                  </Pressable>
                </View>
              ) : popover === 'eraser' ? (
                <View>
                  <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                    ERASER MODE
                  </Text>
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
                              activeTool === 'eraser_stroke'
                                ? palette.accent
                                : palette.textPrimary,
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

                  <Text
                    style={[
                      styles.popLabel,
                      { color: palette.textSecondary, marginTop: spacing.md },
                    ]}
                  >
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
                          <Text
                            style={[
                              styles.pillText,
                              { color: selected ? palette.accent : palette.textPrimary },
                            ]}
                          >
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
              ) : null}
              {popover === 'laser' ? (
                <View>
                  <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                    LASER POINTER COLOR
                  </Text>
                  <View style={styles.swatchGrid}>
                    {LASER_SWATCHES.map((hex) => {
                      const selected = laserColor.toLowerCase() === hex.toLowerCase();
                      return (
                        <Pressable
                          key={hex}
                          onPress={() => {
                            void hapticSelection();
                            setLaserColor(hex);
                          }}
                          style={[
                            styles.colorCircle,
                            {
                              backgroundColor: hex,
                              borderColor: selected ? palette.textPrimary : palette.border,
                              borderWidth: selected ? 3 : 1,
                            },
                          ]}
                        />
                      );
                    })}
                  </View>

                  <Text
                    style={[
                      styles.popLabel,
                      { color: palette.textSecondary, marginTop: spacing.md },
                    ]}
                  >
                    TRAIL FADE TIME
                  </Text>
                  <View style={styles.pillRow}>
                    {LASER_DURATION_PRESETS.map((opt) => {
                      const selected = Math.abs(laserDurationMs - opt.ms) <= 120;
                      return (
                        <Pressable
                          key={opt.ms}
                          onPress={() => {
                            void hapticSelection();
                            setLaserDurationMs(opt.ms);
                          }}
                          style={[
                            styles.pill,
                            {
                              flex: 1,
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
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={[styles.switchSub, { color: palette.textSecondary, marginTop: spacing.sm }]}>
                    Laser trails glow on-screen and automatically vanish — nothing is saved to your page.
                  </Text>
                </View>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    zIndex: 20,
  },
  wrapperDockedTop: {
    width: '100%',
    alignItems: 'stretch',
  },
  barDockedTop: {
    width: '100%',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    alignItems: 'center',
  },
  bar: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    maxWidth: '96%',
  },
  barBottom: {
    width: '96%',
    maxWidth: 580,
    borderRadius: radii.xl,
    marginTop: spacing.xs,
  },
  barScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconWithDot: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolColorDot: {
    position: 'absolute',
    bottom: -3,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: radii.pill,
    borderWidth: 1.5,
  },
  previewBanner: {
    height: 54,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.md,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  vertDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    marginHorizontal: spacing.xxs,
  },
  quickSwatchHit: {
    width: 32,
    height: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSwatchDot: {
    width: 19,
    height: 19,
    borderRadius: radii.pill,
  },
  popoverBackdrop: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(18, 19, 24, 0.14)',
  },
  popoverAlignBottom: {
    justifyContent: 'flex-end',
  },
  popoverAlignTop: {
    justifyContent: 'flex-start',
  },
  popoverCard: {
    width: '100%',
    maxWidth: 396,
    maxHeight: '72%',
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  popLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
    marginBottom: spacing.xs,
  },
  nibRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  nibCard: {
    flex: 1,
    minHeight: 62,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    gap: 4,
  },
  nibText: {
    fontSize: 11,
  },
  effectStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  effectChip: {
    minHeight: 34,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  effectDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  effectChipText: {
    fontSize: typography.size.caption,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  inlineActionText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  colorCircle: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: spacing.md,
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
  miniPresetPill: {
    flex: 1,
    minHeight: 32,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPresetText: {
    fontSize: 11,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  switchTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  switchSub: {
    fontSize: typography.size.caption,
  },
  saveFavWideBtn: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  saveFavWideText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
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
