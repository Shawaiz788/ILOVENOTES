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

import { visibleToolCount } from '../../ui/responsive/editorToolbar';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Svg, {
  Circle as SvgCircle,
  Defs,
  LinearGradient,
  Path as SvgPath,
  Stop,
} from 'react-native-svg';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleEllipsis,
  X,
  Eraser,
  Hand,
  ImagePlus,
  Minus,
  Palette,
  Plus,
  Ruler,
  Shapes,
  Star,
  Sticker,
  Table as TableIcon,
  Trash2,
} from 'lucide-react-native';
import type { InkEffectId, PenToolType, StrokePoint } from '../../data/models/types';
import {
  buildSmoothCenterlineSvgPath,
  buildVariableWidthOutline,
  HOLD_SNAP_PRESETS,
  outlineToSvgPath,
  simulatePressureFromVelocity,
  STABILIZER_PRESETS,
  TOOL_DEFAULTS,
} from '../../engine/ink/smoothing';
import { ColorPickerPanel } from '../../ui/components/ColorPickerPanel';
import { IconButton } from '../../ui/components/IconButton';
import { ScribbleOptions, LaserOptions, LassoOptions } from './ToolOptions';
import { StudioSlider } from '../../ui/components/StudioSlider';
import {
  HighlighterNibIcon,
  LaserPointerIcon,
  LassoLoopIcon,
  PenToolSymbol,
  StylusOnlyIcon,
  TouchWriteIcon,
} from '../../ui/components/ToolIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editorPalette } from './editorAppearance';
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
  mode: 'bottom' | 'side' | 'inline' | 'docked-top';
  available: number;
  modeWidth: number;
  viewButton: React.ReactNode;
  rightSide?: boolean;
  extraActions?: (close: () => void) => React.ReactNode;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  bottomInset?: number;
  rulerVisible: boolean;
  onToggleRuler: () => void;
  onInsertShape: () => void;
  onInsertSticker: () => void;
  onInsertImage: (anchor: { x: number; top: number; bottom: number }) => void;
  onInsertTable: () => void;
  onToggleStylusOnly?: (nextValue: boolean) => void;
  onFavoritePinResult?: (added: boolean) => void;
}

const INK_EFFECT_OPTIONS: { id: InkEffectId; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'rainbow', label: 'Rainbow' },
  { id: 'neon', label: 'Neon' },
  { id: 'glitter', label: 'Glitter' },
  { id: 'shadow', label: '3D Shadow' },
  { id: 'outline', label: 'Outline' },
  { id: 'gradient', label: 'Gradient' },
];

const CARD_WAVE_PATH = 'M 10 22 C 24 8, 44 32, 68 15';

function getInkGradientStops(hex: string): [string, string, string] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [hex, '#FF6B9D', '#7C5CFF'];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (rr: number, gg: number, bb: number) =>
    `#${[rr, gg, bb].map((c) => clampByte(c).toString(16).padStart(2, '0')).join('')}`;
  const mid = toHex(r * 0.72 + 70, g * 0.65 + 45, b * 0.85 + 75);
  const end = toHex(255 - r * 0.45, g * 0.55 + 95, Math.min(255, b * 0.6 + 120));
  return [hex, mid, end];
}

function InkEffectPreviewCard({
  effect,
  label,
  color,
  selected,
  accentColor,
  accentSoft,
  cardBg,
  textColor,
  onPress,
}: {
  effect: InkEffectId;
  label: string;
  color: string;
  selected: boolean;
  accentColor: string;
  accentSoft: string;
  cardBg: string;
  textColor: string;
  onPress: () => void;
}) {
  const isLightInk = color.toUpperCase() === '#FFFFFF' || color.toUpperCase() === '#F5F4F0';
  const isDarkTile = effect === 'neon' || isLightInk;
  const gradStops = getInkGradientStops(color);
  const gradId = `cardGrad_${effect}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label} ink style`}
      style={[
        styles.effectCard,
        {
          backgroundColor: selected ? accentSoft : cardBg,
        },
      ]}
    >
      <View
        style={[styles.effectPreviewWell, { backgroundColor: isDarkTile ? '#141626' : '#FCF9F2' }]}
      >
        <Svg width={78} height={34} viewBox="0 0 78 34">
          <Defs>
            <LinearGradient id={`rb_${effect}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#FF3B5C" />
              <Stop offset="20%" stopColor="#FF9500" />
              <Stop offset="40%" stopColor="#FFD60A" />
              <Stop offset="60%" stopColor="#34C759" />
              <Stop offset="80%" stopColor="#007AFF" />
              <Stop offset="100%" stopColor="#AF52DE" />
            </LinearGradient>
            <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={gradStops[0]} />
              <Stop offset="50%" stopColor={gradStops[1]} />
              <Stop offset="100%" stopColor={gradStops[2]} />
            </LinearGradient>
          </Defs>

          {effect === 'solid' ? (
            <SvgPath
              d={CARD_WAVE_PATH}
              fill="none"
              stroke={color}
              strokeWidth={4.2}
              strokeLinecap="round"
            />
          ) : effect === 'dotted' ? (
            <SvgPath
              d={CARD_WAVE_PATH}
              fill="none"
              stroke={color}
              strokeWidth={4.2}
              strokeDasharray="0.1, 7.5"
              strokeLinecap="round"
            />
          ) : effect === 'dashed' ? (
            <SvgPath
              d={CARD_WAVE_PATH}
              fill="none"
              stroke={color}
              strokeWidth={4.0}
              strokeDasharray="8, 5.5"
              strokeLinecap="round"
            />
          ) : effect === 'rainbow' ? (
            <SvgPath
              d={CARD_WAVE_PATH}
              fill="none"
              stroke={`url(#rb_${effect})`}
              strokeWidth={4.8}
              strokeLinecap="round"
            />
          ) : effect === 'neon' ? (
            <>
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={color}
                strokeWidth={11}
                strokeOpacity={0.28}
                strokeLinecap="round"
              />
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={color}
                strokeWidth={6}
                strokeOpacity={0.62}
                strokeLinecap="round"
              />
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </>
          ) : effect === 'glitter' ? (
            <>
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={color}
                strokeWidth={4.6}
                strokeLinecap="round"
              />
              <SvgCircle cx={17} cy={17} r={1.4} fill="#FFFFFF" />
              <SvgCircle cx={28} cy={14} r={1.6} fill="#FFE066" />
              <SvgCircle cx={39} cy={22} r={1.3} fill="#FFFFFF" />
              <SvgCircle cx={50} cy={24} r={1.7} fill="#FFE066" />
              <SvgCircle cx={61} cy={18} r={1.4} fill="#FFFFFF" />
            </>
          ) : effect === 'shadow' ? (
            <>
              <SvgPath
                d="M 12 25 C 26 11, 46 35, 70 18"
                fill="none"
                stroke="#0F172A"
                strokeWidth={4.4}
                strokeOpacity={0.28}
                strokeLinecap="round"
              />
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={color}
                strokeWidth={4.2}
                strokeLinecap="round"
              />
            </>
          ) : effect === 'outline' ? (
            <>
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={color}
                strokeWidth={7.4}
                strokeLinecap="round"
              />
              <SvgPath
                d={CARD_WAVE_PATH}
                fill="none"
                stroke={isDarkTile ? '#141626' : '#FCF9F2'}
                strokeWidth={3.6}
                strokeLinecap="round"
              />
            </>
          ) : (
            <SvgPath
              d={CARD_WAVE_PATH}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth={4.8}
              strokeLinecap="round"
            />
          )}
        </Svg>

        {selected ? (
          <View style={[styles.effectCheckBadge, { backgroundColor: accentColor }]}>
            <Check size={9} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        style={[
          styles.effectCardLabel,
          {
            color: selected ? accentColor : textColor,
            fontWeight: selected ? typography.weight.semibold : typography.weight.regular,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function NibCharacterLine({ tool, color }: { tool: PenToolType; color: string }) {
  return (
    <Svg width={44} height={10} viewBox="0 0 44 10">
      {tool === 'fountain' ? (
        <SvgPath d="M 4 6 C 12 2, 24 8, 40 4 C 24 5.5, 14 4.2, 4 6 Z" fill={color} opacity={0.92} />
      ) : tool === 'ballpoint' ? (
        <SvgPath
          d="M 4 5 Q 22 3 40 5"
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      ) : tool === 'brush' ? (
        <SvgPath
          d="M 4 6.5 C 14 1, 28 9.5, 40 3.5 C 28 6.5, 16 4, 4 6.5 Z"
          fill={color}
          opacity={0.95}
        />
      ) : (
        <SvgPath
          d="M 4 5.5 Q 22 3.5 40 5.5"
          fill="none"
          stroke={color}
          strokeWidth={2.1}
          strokeOpacity={0.62}
          strokeDasharray="2.5, 1.4"
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}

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

// A connected handwriting sample with rising hairlines and slower downstrokes.
function previewHandwriting(): StrokePoint[] {
  const points: StrokePoint[] = [];
  for (let i = 0; i <= 120; i++) {
    const u = i / 120;
    const angle = u * Math.PI * 8;
    const lift = Math.sin(angle);
    const point = {
      x: 20 + u * 260 + 8 * lift,
      y: 26 - 13 * lift,
      t: i * 6 - 12 * lift,
    };
    const previous = points[i - 1];
    const pressure = simulatePressureFromVelocity(previous ?? null, point, previous?.pressure);
    points.push({ ...point, pressure, tilt: 0 });
  }
  return points;
}

const PREVIEW_SAMPLE_POINTS = previewHandwriting();

export function EditorToolbar({
  mode,
  available,
  modeWidth,
  viewButton,
  rightSide,
  extraActions,
  collapsed,
  onToggleCollapsed,
  bottomInset = 0,
  rulerVisible,
  onToggleRuler,
  onInsertShape,
  onInsertSticker,
  onInsertImage,
  onInsertTable,
  onToggleStylusOnly,
  onFavoritePinResult,
}: EditorToolbarProps) {
  const imageAnchor = React.useRef<React.ComponentRef<typeof View>>(null);
  const palette = editorPalette(useTheme().palette);
  const insets = useSafeAreaInsets();
  const selectedTool = { borderWidth: 0, backgroundColor: palette.accentSoft };
  const [more, setMore] = useState(false);
  const [popover, setPopover] = useState<
    'pen' | 'highlighter' | 'eraser' | 'laser' | 'lasso' | null
  >(null);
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
    laserWidth,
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

  const penButton = (
    <IconButton
      testID="tool-pen"
      active={isPenActive}
      style={isPenActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        handleTapPen();
      }}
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
  );
  const markerButton = (
    <IconButton
      testID="tool-highlighter"
      active={isHighlighterActive}
      style={isHighlighterActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        handleTapHighlighter();
      }}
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
  );
  const eraserButton = (
    <IconButton
      testID="tool-eraser"
      active={isEraserActive}
      style={isEraserActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        handleTapEraser();
      }}
      accessibilityLabel="Eraser tool (tap again for options)"
      icon={<Eraser size={20} color={isEraserActive ? palette.accent : palette.textPrimary} />}
    />
  );
  const lassoButton = (
    <IconButton
      testID="tool-lasso"
      active={isLassoActive}
      style={isLassoActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        if (isLassoActive) setPopover('lasso');
        else {
          setActiveTool('lasso');
          setPopover(null);
        }
      }}
      accessibilityLabel="Lasso selection tool (tap again to choose shape)"
      icon={
        <LassoLoopIcon size={20} color={isLassoActive ? palette.accent : palette.textPrimary} />
      }
    />
  );
  const laserButton = (
    <IconButton
      testID="tool-laser"
      active={isLaserActive}
      style={isLaserActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        handleTapLaser();
      }}
      accessibilityLabel="Laser pointer tool (tap again for color & fade options)"
      icon={
        <LaserPointerIcon
          size={20}
          color={isLaserActive ? palette.accent : palette.textPrimary}
          beamColor={laserColor}
        />
      }
    />
  );
  const shapeButton = (
    <IconButton
      testID="tool-shapes"
      onPress={() => {
        setMore(false);
        setPopover(null);
        onInsertShape();
      }}
      accessibilityLabel="Insert customizable shape"
      icon={<Shapes size={19} color={palette.textPrimary} />}
    />
  );
  const stickerButton = (
    <IconButton
      testID="tool-stickers"
      onPress={() => {
        setMore(false);
        setPopover(null);
        onInsertSticker();
      }}
      accessibilityLabel="Insert sticker"
      icon={<Sticker size={19} color={palette.textPrimary} />}
    />
  );
  const rulerButton = (
    <IconButton
      testID="tool-ruler"
      active={rulerVisible}
      style={rulerVisible ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        void hapticSelection();
        setPopover(null);
        onToggleRuler();
      }}
      accessibilityLabel={rulerVisible ? 'Hide ruler' : 'Show magnetic ruler'}
      icon={<Ruler size={19} color={rulerVisible ? palette.accent : palette.textPrimary} />}
    />
  );
  const imageButton = (
    <View ref={imageAnchor} collapsable={false}>
      <IconButton
        testID="tool-image"
        onPress={() => {
          setPopover(null);
          imageAnchor.current?.measureInWindow((x, y, w, h) => {
            setMore(false);
            onInsertImage({ x: x + w / 2, top: y, bottom: y + h });
          });
        }}
        accessibilityLabel="Insert image"
        icon={<ImagePlus size={19} color={palette.textPrimary} />}
      />
    </View>
  );
  const tableButton = (
    <IconButton
      testID="tool-table"
      onPress={() => {
        setMore(false);
        setPopover(null);
        onInsertTable();
      }}
      accessibilityLabel="Insert table"
      icon={<TableIcon size={19} color={palette.textPrimary} />}
    />
  );
  const inputButton = (
    <Pressable
      testID="tool-stylus-toggle"
      onPress={() => {
        setMore(false);
        void hapticSelection();
        const next = !stylusOnlyMode;
        setStylusOnlyMode(next);
        if (!next) {
          // Explicitly allow finger touch writing even if Apple Pencil/S Pen was used earlier!
          setAutoDetectStylus(false);
        }
        onToggleStylusOnly?.(next);
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: stylusOnlyMode }}
      accessibilityLabel={
        stylusOnlyMode
          ? 'Pen Only writing active (tap to allow finger touch writing)'
          : 'Touch + Pen writing active (tap to switch to Pen Only mode)'
      }
      style={({ pressed }) => [
        styles.inputModePill,
        modeWidth === 44 && { width: 44, marginHorizontal: 0 },
        {
          backgroundColor: stylusOnlyMode
            ? palette.accentSoft
            : pressed
              ? palette.bgSubtle
              : 'transparent',
        },
      ]}
    >
      {stylusOnlyMode ? (
        <StylusOnlyIcon size={16} color={palette.accent} />
      ) : (
        <TouchWriteIcon size={16} color={palette.textPrimary} />
      )}
      {modeWidth !== 44 && (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.inputModeLabel,
            { color: stylusOnlyMode ? palette.accent : palette.textSecondary },
          ]}
        >
          {stylusOnlyMode ? 'Pen only' : 'Touch'}
        </Text>
      )}
    </Pressable>
  );
  const panButton = (
    <IconButton
      testID="tool-pan"
      active={isPanActive}
      style={isPanActive ? selectedTool : undefined}
      onPress={() => {
        setMore(false);
        setActiveTool('pan');
        setPopover(null);
      }}
      accessibilityLabel="Hand pan tool"
      icon={<Hand size={19} color={isPanActive ? palette.accent : palette.textPrimary} />}
    />
  );
  const swatchesButton = quickSwatches.map((hex) => {
    const selected =
      (isPenActive || isHighlighterActive) && activeColor.toLowerCase() === hex.toLowerCase();
    return (
      <Pressable
        key={hex}
        onPress={() => {
          setMore(false);
          void hapticSelection();
          if (!isPenActive && !isHighlighterActive) {
            setActiveTool(currentPenKey);
          }
          setActiveColor(hex);
        }}
        accessibilityLabel={`Quick color ${hex}`}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={styles.quickSwatchHit}
      >
        <View
          style={[
            styles.quickSwatchDot,
            {
              backgroundColor: hex,
              borderColor: selected ? '#ffffff' : 'transparent',
              borderWidth: selected ? 2 : 0,
              transform: [{ scale: selected ? 1.15 : 1 }],
            },
          ]}
        />
      </Pressable>
    );
  });
  const pickerButton = (
    <IconButton
      onPress={() => {
        setMore(false);
        const target = isHighlighterActive ? 'highlighter' : 'pen';
        if (!isPenActive && !isHighlighterActive) {
          setActiveTool(currentPenKey);
        }
        setPopover(target);
        setShowColorWheel(true);
      }}
      accessibilityLabel="Open full color picker"
      icon={<Palette size={19} color={palette.textPrimary} />}
    />
  );
  const vertical = mode === 'side';
  const floating = vertical || mode === 'bottom';
  const separate = mode === 'docked-top';
  const Collapse = vertical
    ? collapsed !== !!rightSide
      ? ChevronRight
      : ChevronLeft
    : collapsed !== (mode === 'bottom')
      ? ChevronDown
      : ChevronUp;
  const toggle = (
    <IconButton
      testID="toolbar-collapse"
      icon={<Collapse size={18} color={palette.textSecondary} />}
      accessibilityLabel={collapsed ? 'Show toolbar' : 'Collapse toolbar'}
      onPress={onToggleCollapsed}
    />
  );
  const common = [penButton, markerButton, eraserButton, lassoButton, laserButton];
  const inserts = [shapeButton, stickerButton, rulerButton, imageButton, tableButton];
  const colors = [...swatchesButton, pickerButton];
  const all = [...common, ...inserts, inputButton, panButton, ...colors];
  const writing = [penButton, markerButton, eraserButton, lassoButton, panButton];
  const order =
    mode === 'inline'
      ? [...writing, ...inserts, laserButton]
      : [
          ...(available < 184
            ? [penButton, eraserButton, markerButton, lassoButton, panButton]
            : writing),
          ...(available >= 600 || vertical
            ? [...inserts, ...swatchesButton.slice(0, 2), pickerButton]
            : [pickerButton, ...swatchesButton.slice(0, 2), ...inserts]),
          laserButton,
          ...swatchesButton.slice(2),
          inputButton,
        ];
  const widths = order.map((item) =>
    item === inputButton ? 100 : swatchesButton.includes(item) ? 34 : 44,
  );
  const visible = order.slice(0, visibleToolCount(available - 2 * modeWidth, mode, widths));
  if (modeWidth) visible.push(inputButton);
  const showMore = visible.length < all.length || !!extraActions;
  if (more && !showMore) setMore(false);
  // Keep the overflow control highlighted when it holds the active writing tool.
  const hiddenActiveTool = [...writing, laserButton].some(
    (button) => button.props.active && !visible.includes(button),
  );
  const expand = (
    <IconButton
      testID="toolbar-more"
      accessibilityLabel="More tools and editor controls"
      active={hiddenActiveTool}
      icon={<CircleEllipsis size={19} color={hiddenActiveTool ? palette.accent : palette.textPrimary} />}
      onPress={() => setMore(true)}
    />
  );
  const hidden = all.filter((item) => !visible.includes(item));
  const items = (nodes: React.ReactNode[]) =>
    nodes.map((node, i) => <React.Fragment key={i}>{node}</React.Fragment>);
  const group = [styles.group, { backgroundColor: palette.group }];
  return (
    <>
      {separate ? (
        <View
          style={{
            backgroundColor: palette.bgSurface,
            paddingLeft: insets.left + 4,
            paddingRight: insets.right + 4,
            paddingVertical: 4,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.barScroll}
          >
            <View style={group}>{items(common)}</View>
            <View style={group}>{items(inserts)}</View>
            <View style={group}>
              {inputButton}
              {panButton}
            </View>
            <View style={group}>{items(colors)}</View>
          </ScrollView>
          {toggle}
        </View>
      ) : (
        <View
          testID="editor-tool-strip"
          style={[
            group,
            { padding: 4, flexDirection: vertical ? 'column' : 'row' },
            floating && { borderWidth: 1, borderColor: palette.border },
          ]}
        >
          {!collapsed && items(visible)}
          {viewButton}
          {!collapsed && showMore ? expand : null}
          {floating && toggle}
        </View>
      )}
      <Modal
        transparent
        visible={more && showMore}
        animationType="none"
        onRequestClose={() => setMore(false)}
      >
        <Pressable
          style={[styles.popoverBackdrop, { justifyContent: 'center' }]}
          onPress={() => setMore(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.popoverCard,
              { backgroundColor: palette.bgElevated, borderColor: palette.border },
            ]}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ color: palette.textPrimary, fontWeight: '600', fontSize: 16 }}>
                More tools
              </Text>
              <IconButton
                icon={<X size={18} color={palette.textPrimary} />}
                accessibilityLabel="Close more tools"
                onPress={() => setMore(false)}
              />
            </View>
            <ScrollView>
              {hidden.length > 0 && (
                <View style={[group, { flexWrap: 'wrap', padding: 6 }]}>{items(hidden)}</View>
              )}
              {extraActions && (
                <View
                  style={{
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 4,
                  }}
                >
                  {extraActions(() => setMore(false))}
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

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
                marginTop: insets.top + (mode === 'docked-top' ? 116 : mode === 'bottom' ? 0 : 60),
              },
            ]}
          >
            <ScrollView
              scrollEnabled={!isSliding}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {popover === 'lasso' && <LassoOptions />}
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
                        <LinearGradient id="bannerGradPreview" x1="0%" y1="0%" x2="100%" y2="0%">
                          <Stop offset="0%" stopColor={getInkGradientStops(activePenColor)[0]} />
                          <Stop offset="50%" stopColor={getInkGradientStops(activePenColor)[1]} />
                          <Stop offset="100%" stopColor={getInkGradientStops(activePenColor)[2]} />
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
                      ) : activePenEffect === 'shadow' ? (
                        <>
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(
                              PREVIEW_SAMPLE_POINTS.map((pt) => ({
                                ...pt,
                                x: pt.x + 2.6,
                                y: pt.y + 3.2,
                              })),
                            )}
                            fill="none"
                            stroke="#0F172A"
                            strokeWidth={activePenWidth + 0.8}
                            strokeOpacity={0.28}
                            strokeLinecap="round"
                          />
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke={activePenColor}
                            strokeWidth={activePenWidth}
                            strokeLinecap="round"
                          />
                        </>
                      ) : activePenEffect === 'glitter' ? (
                        <>
                          <SvgPath
                            d={buildSmoothCenterlineSvgPath(PREVIEW_SAMPLE_POINTS)}
                            fill="none"
                            stroke={activePenColor}
                            strokeWidth={Math.max(activePenWidth, 3.2)}
                            strokeLinecap="round"
                          />
                          {PREVIEW_SAMPLE_POINTS.filter((_, i) => i % 10 === 5).map((pt, idx) => (
                            <SvgCircle
                              key={idx}
                              cx={pt.x + (idx % 2 === 0 ? 1.5 : -1.5)}
                              cy={pt.y + (idx % 3 === 0 ? -1.4 : 1.4)}
                              r={idx % 2 === 0 ? 1.8 : 1.3}
                              fill={idx % 2 === 0 ? '#FFE066' : '#FFFFFF'}
                            />
                          ))}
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
                              : activePenEffect === 'gradient'
                                ? 'url(#bannerGradPreview)'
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
                              : activePenEffect === 'gradient'
                                ? 'url(#bannerGradPreview)'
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
                            },
                          ]}
                        >
                          <PenToolSymbol
                            tool={st.id}
                            size={22}
                            color={selected ? palette.accent : palette.textPrimary}
                            inkColor={activePenColor}
                          />
                          <NibCharacterLine
                            tool={st.id}
                            color={selected ? palette.accent : palette.textSecondary}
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

                  {/* Visual Ink Style & Effects Gallery (select by live stroke preview!) */}
                  <Text
                    style={[
                      styles.popLabel,
                      { color: palette.textSecondary, marginTop: spacing.md },
                    ]}
                  >
                    INK STYLE &amp; EFFECTS
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.effectStrip}
                  >
                    {INK_EFFECT_OPTIONS.map((opt) => (
                      <InkEffectPreviewCard
                        key={opt.id}
                        effect={opt.id}
                        label={opt.label}
                        color={activePenColor}
                        selected={activePenEffect === opt.id}
                        accentColor={palette.accent}
                        accentSoft={palette.accentSoft}
                        cardBg={palette.bgCanvas}

                        textColor={palette.textPrimary}
                        onPress={() => {
                          void hapticSelection();
                          setActiveInkEffect(opt.id);
                        }}
                      />
                    ))}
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
                          hitSlop={7}
                          style={[
                            styles.colorCircle,
                            {
                              backgroundColor: hex,
                              borderColor: selected ? '#ffffff' : 'transparent',
                              borderWidth: selected ? 2 : 0,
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
                  <View style={{ marginTop: spacing.xs }}>
                    <StudioSlider
                      label=""
                      min={0.8}
                      max={18}
                      step={0.2}
                      value={activePenWidth}
                      onChange={(v) => setActiveWidth(Number(v.toFixed(1)))}
                      onSlidingStart={() => setIsSliding(true)}
                      onSlidingEnd={() => setIsSliding(false)}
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
                                Math.abs(p.value - stabilizerLevel) <
                                Math.abs(best.value - stabilizerLevel)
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

                  <ScribbleOptions setIsSliding={setIsSliding} />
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
                          hitSlop={7}
                          style={[
                            styles.colorCircle,
                            {
                              backgroundColor: hex,
                              borderColor: selected ? '#ffffff' : 'transparent',
                              borderWidth: selected ? 2 : 0,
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
                              flex: 1,
                              backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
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
                  <View style={{ marginTop: spacing.xs }}>
                    <StudioSlider
                      label=""
                      min={10}
                      max={48}
                      step={1}
                      value={activeHiWidth}
                      onChange={(v) => setActiveWidth(Math.round(v))}
                      onSlidingStart={() => setIsSliding(true)}
                      onSlidingEnd={() => setIsSliding(false)}
                    />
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

                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.popLabel, { color: palette.textSecondary }]}>
                      ERASER SIZE
                    </Text>
                    <Text style={[styles.monoVal, { color: palette.textPrimary }]}>
                      {Math.round(eraserRadius)} pt
                    </Text>
                  </View>
                  <View style={styles.pillRow}>
                    {ERASER_SIZE_PRESETS.map((sz) => {
                      const selected = Math.abs(eraserRadius - sz.radius) <= 2;
                      const dotSize = sz.radius <= 12 ? 8 : sz.radius <= 20 ? 13 : 18;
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
                              flex: 1,
                              flexDirection: 'row',
                              gap: 6,
                              backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                            },
                          ]}
                        >
                          <View
                            style={{
                              width: dotSize,
                              height: dotSize,
                              borderRadius: radii.pill,
                              borderWidth: 1.5,
                              borderColor: selected ? palette.accent : palette.textSecondary,
                              backgroundColor: selected ? `${palette.accent}24` : 'transparent',
                            }}
                          />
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
                  <View style={{ marginTop: spacing.xs }}>
                    <StudioSlider
                      label=""
                      min={1}
                      max={200}
                      step={1}
                      value={eraserRadius}
                      onChange={(v) => setEraserRadius(Math.round(v))}
                      onSlidingStart={() => setIsSliding(true)}
                      onSlidingEnd={() => setIsSliding(false)}
                    />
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
                    <Text style={[styles.clearPageText, { color: palette.danger }]}>
                      Clear Page
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {popover === 'laser' ? (
                <View>
                  {/* Live Glowing Laser Preview Banner */}
                  <View style={[styles.laserPreviewBanner, { borderColor: palette.border }]}>
                    <Svg width="100%" height={48} viewBox="0 0 300 48">
                      <SvgPath
                        d="M 22 28 C 72 8, 128 40, 184 22 C 224 10, 256 26, 282 18"
                        fill="none"
                        stroke={laserColor}
                        strokeWidth={laserWidth * 4}
                        strokeOpacity={0.22}
                        strokeLinecap="round"
                      />
                      <SvgPath
                        d="M 22 28 C 72 8, 128 40, 184 22 C 224 10, 256 26, 282 18"
                        fill="none"
                        stroke={laserColor}
                        strokeWidth={laserWidth * 1.8}
                        strokeOpacity={0.62}
                        strokeLinecap="round"
                      />
                      <SvgPath
                        d="M 22 28 C 72 8, 128 40, 184 22 C 224 10, 256 26, 282 18"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={laserWidth * 0.65}
                        strokeLinecap="round"
                      />
                      <SvgCircle
                        cx={282}
                        cy={18}
                        r={laserWidth * 1.6}
                        fill={laserColor}
                        opacity={0.5}
                      />
                      <SvgCircle cx={282} cy={18} r={laserWidth * 0.76} fill="#FFFFFF" />
                    </Svg>
                    <View style={styles.laserBadge}>
                      <Text style={styles.laserBadgeText}>
                        Fade {(laserDurationMs / 1000).toFixed(1)}s
                      </Text>
                    </View>
                  </View>

                  <LaserOptions setIsSliding={setIsSliding} />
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
                          hitSlop={7}
                          style={[
                            styles.colorCircle,
                            {
                              backgroundColor: hex,
                              borderColor: selected ? '#ffffff' : 'transparent',
                              borderWidth: selected ? 2 : 0,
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
                  <Text
                    style={[
                      styles.switchSub,
                      { color: palette.textSecondary, marginTop: spacing.sm },
                    ]}
                  >
                    Laser trails glow on-screen and automatically vanish — nothing is saved to your
                    page.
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
  barScroll: {
    flexGrow: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
  },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: 12,
    flexShrink: 0,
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
  quickSwatchHit: {
    width: 34,
    borderRadius: 12,
    height: touchTarget.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSwatchDot: {
    width: 24,
    height: 24,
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
    minHeight: 70,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    gap: 3,
  },
  nibText: {
    fontSize: 11,
  },
  effectStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  effectCard: {
    width: 84,
    height: 62,
    borderRadius: radii.md,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  effectPreviewWell: {
    width: '100%',
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  effectCheckBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  effectCardLabel: {
    fontSize: 10.5,
  },
  inputModePill: {
    width: 96,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 9,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: 2,
  },
  inputModeLabel: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: typography.weight.semibold,
  },
  laserPreviewBanner: {
    height: 52,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: '#121420',
    marginBottom: spacing.md,
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
  },
  laserBadge: {
    position: 'absolute',
    right: 8,
    top: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  laserBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: typography.weight.semibold,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  inlineAction: {
    minHeight: 44,
    borderRadius: 12,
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
    gap: 14,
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
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: typography.size.caption,
  },
  miniPresetPill: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    borderRadius: 12,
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
