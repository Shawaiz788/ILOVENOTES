/**
 * Redesigned Settings screen for "I Love Notes":
 * - Live Visual Studio Preview Card reflecting Theme, Accent Color, Paper Tone,
 *   Template, Smart Dark Mode, Desk Tone, and Toolbar Placement in real time.
 * - Cleanly separated grouped sections with visual hierarchy (8pt grid, 28px
 *   section gaps, rounded icon headers, subtle row dividers):
 *   1. Appearance & Customization (Theme, 6 Accent Colors, 3 Desk Tones, Toolbar Placement, Smart Dark Mode)
 *   2. Paper & Page Defaults (Visual PaperPreviewCard templates & tones, Scroll Direction)
 *   3. Writing Engine & Gestures (Smoothing, Hold-to-Snap, Scribble-to-Erase, Straight Highlighter)
 *   4. Stylus, Dock & Ergonomics (Favorites Dock, Stylus-Only, Auto-Detect, Left-Handed, Haptics)
 *   5. About I Love Notes
 */

import React, { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { BrowserBackup } from './BrowserBackup';
import { version } from '../../package.json';
import { sections, supportEmail } from './privacy.json';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path as SvgPath, Rect } from 'react-native-svg';
import {
  Check,
  ChevronLeft,
  FileText,
  Hand,
  Palette,
  PenTool,
  RotateCcw,
} from 'lucide-react-native';
import {
  PAPER_TEMPLATES,
  type PaperBackgroundId,
  type ViewMode,
} from '../../data/models/types';
import {
  HOLD_SNAP_PRESETS,
  STABILIZER_PRESETS,
} from '../../engine/ink/smoothing';
import {
  adaptStrokeColorForSmartDark,
  getEffectivePaperPalette,
} from '../../engine/rendering/smartDarkMode';
import { HeartLogo } from '../../ui/components/HeartLogo';
import { IconButton } from '../../ui/components/IconButton';
import { PaperPreviewCard } from '../../ui/components/PaperPreviewCard';
import { ScribbleOptions, LaserOptions } from '../editor/ToolOptions';
import { StudioSlider } from '../../ui/components/StudioSlider';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  ACCENT_PRESETS,
  createSoftShadow,
  DESK_TONES,
  PAPER_PALETTES,
  radii,
  spacing,
  touchTarget,
  typography,
  type AccentColorId,
  type DeskToneId,
  type ThemeMode,
  type ToolbarPlacement,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import { useSettingsStore } from './settingsStore';

const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const ACCENT_IDS: AccentColorId[] = ['rose', 'sage', 'cobalt', 'plum', 'amber', 'graphite'];
const DESK_TONE_IDS: DeskToneId[] = ['linen', 'slate', 'sand'];
const TOOLBAR_PLACEMENTS: { id: ToolbarPlacement; label: string; detail: string }[] = [
  { id: 'fixed', label: 'Fixed header', detail: 'Keep tools centered in the top bar.' },
  {
    id: 'collapsible',
    label: 'Collapsible row',
    detail: 'Show or hide a separate row below the title.',
  },
  {
    id: 'floating',
    label: 'Floating dock',
    detail: 'Keep tools at the side on tablets or near the bottom on phones.',
  },
];

const PAPER_TONES: PaperBackgroundId[] = ['cream', 'white', 'dark'];
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'vertical', label: 'Vertical' },
  { id: 'horizontal', label: 'Horizontal' },
];

export function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const sidePreview = layout.width >= 650 && layout.height >= 520;
  const { palette, resolvedTheme, themeMode, setThemeMode } = useTheme();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [isSliding, setIsSliding] = useState(false);

  const {
    accentColorId,
    deskToneId,
    toolbarPlacement,
    smartDarkMode,
    stylusOnlyMode,
    autoDetectStylus,
    leftHandedMode,
    hapticsEnabled,
    stabilizerLevel,
    holdToSnapDelayMs,
    laserDurationMs,
    scribbleToEraseEnabled,
    highlighterStraightAssist,
    defaultTemplateId,
    defaultPaperBackground,
    defaultViewMode,
    showFavoriteDock,
    setAccentColorId,
    setDeskToneId,
    setToolbarPlacement,
    setSmartDarkMode,
    setStylusOnlyMode,
    setAutoDetectStylus,
    setLeftHandedMode,
    setHapticsEnabled,
    setStabilizerLevel,
    setHoldToSnapDelayMs,
    setLaserDurationMs,
    setScribbleToEraseEnabled,
    setHighlighterStraightAssist,
    setDefaultTemplateId,
    setDefaultPaperBackground,
    setDefaultViewMode,
    setShowFavoriteDock,
    resetToDefaults,
  } = useSettingsStore();

  const handleConfirmReset = () => {
    Alert.alert(
      'Reset to Recommended Defaults?',
      'This will restore default theme, paper template, writing stabilizer, and favorite pens.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            void hapticSelection();
            resetToDefaults();
          },
        },
      ],
    );
  };

  const deskPreset = DESK_TONES[deskToneId] ?? DESK_TONES.linen;
  const previewDeskBg =
    resolvedTheme === 'dark' || smartDarkMode ? deskPreset.darkBg : deskPreset.lightBg;
  const previewPaper = getEffectivePaperPalette(defaultPaperBackground, smartDarkMode);
  const previewInkColor = adaptStrokeColorForSmartDark(
    '#1A1B20',
    defaultPaperBackground,
    smartDarkMode,
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.xs,
            paddingHorizontal: layout.screenPadding,
            backgroundColor: palette.bgSurface,
            borderBottomColor: palette.borderSubtle,
          },
        ]}
      >
        <IconButton
          icon={<ChevronLeft size={22} color={palette.textPrimary} />}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
          accessibilityLabel="Back"
        />
        <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>Settings</Text>
      </View>

      <ScrollView
        scrollEnabled={!isSliding}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: layout.screenPadding,
            paddingBottom: insets.bottom + spacing.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerColumn}>
          {/* LIVE VISUAL STUDIO PREVIEW */}
          <View
            style={[
              styles.studioPreviewCard,
              createSoftShadow(palette, 'md'),
              {
                backgroundColor: palette.bgSurface,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.previewCaptionRow}>
              <Text style={[styles.previewTitle, { color: palette.textPrimary }]}>
                Live Studio Preview
              </Text>
              <View
                style={[
                  styles.previewBadge,
                  { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
                ]}
              >
                <Text style={[styles.previewBadgeText, { color: palette.accent }]}>
                  {smartDarkMode ? 'Smart Dark' : resolvedTheme === 'dark' ? 'Dark UI' : 'Light UI'}
                </Text>
              </View>
            </View>

            {/* Miniature Editor Window Mockup */}
            <View
              style={[
                styles.miniEditorShell,
                {
                  backgroundColor: previewDeskBg,
                  borderColor: palette.border,
                },
              ]}
            >
              {/* Mini Top Header */}
              <View
                style={[
                  styles.miniHeader,
                  {
                    backgroundColor: palette.bgSurface,
                    borderBottomColor: palette.borderSubtle,
                  },
                ]}
              >
                <View style={[styles.miniDot, { backgroundColor: palette.accent }]} />
                <View style={[styles.miniTitleBar, { backgroundColor: palette.border }]} />
                {toolbarPlacement === 'fixed' && (
                  <View
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      flexDirection: 'row',
                      justifyContent: 'center',
                      gap: 7,
                    }}
                  >
                    {[0, 1, 2, 3].map((i) => (
                      <View
                        key={i}
                        style={[
                          styles.miniToolDot,
                          { backgroundColor: i ? palette.border : palette.accent },
                        ]}
                      />
                    ))}
                  </View>
                )}
                <View style={[styles.miniPill, { backgroundColor: palette.accentSoft }]} />
              </View>

              {/* Collapsible row preview */}
              {toolbarPlacement === 'collapsible' ? (
                <View
                  style={[
                    styles.miniTopToolbar,
                    {
                      backgroundColor: palette.bgSurface,
                      borderBottomColor: palette.borderSubtle,
                    },
                  ]}
                >
                  <View style={[styles.miniToolActive, { backgroundColor: palette.accent }]} />
                  <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                  <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                  <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                </View>
              ) : null}

              {/* Mini Paper Sheet with live template & ink stroke */}
              <View style={styles.miniDeskArea}>
                <View style={styles.miniSheetWrap}>
                  <Svg width={118} height={82} viewBox="0 0 118 82">
                    <Rect
                      x={1}
                      y={1}
                      width={116}
                      height={80}
                      rx={4}
                      fill={previewPaper.fill}
                      stroke={previewPaper.borderColor}
                      strokeWidth={1.1}
                    />
                    {defaultTemplateId === 'lined' ? (
                      <>
                        <Line
                          x1={18}
                          y1={8}
                          x2={18}
                          y2={74}
                          stroke={previewPaper.marginColor}
                          strokeWidth={0.9}
                        />
                        {[20, 32, 44, 56, 68].map((y) => (
                          <Line
                            key={y}
                            x1={8}
                            y1={y}
                            x2={110}
                            y2={y}
                            stroke={previewPaper.lineColor}
                            strokeWidth={0.8}
                          />
                        ))}
                      </>
                    ) : null}
                    {defaultTemplateId === 'cornell' ? (
                      <>
                        <Line
                          x1={8}
                          y1={16}
                          x2={110}
                          y2={16}
                          stroke={previewPaper.marginColor}
                          strokeWidth={0.9}
                        />
                        <Line
                          x1={36}
                          y1={16}
                          x2={36}
                          y2={66}
                          stroke={previewPaper.marginColor}
                          strokeWidth={0.9}
                        />
                        <Line
                          x1={8}
                          y1={66}
                          x2={110}
                          y2={66}
                          stroke={previewPaper.marginColor}
                          strokeWidth={0.9}
                        />
                        {[28, 40, 52].map((y) => (
                          <Line
                            key={y}
                            x1={40}
                            y1={y}
                            x2={110}
                            y2={y}
                            stroke={previewPaper.lineColor}
                            strokeWidth={0.8}
                          />
                        ))}
                      </>
                    ) : null}
                    {defaultTemplateId === 'grid' ? (
                      <>
                        {[22, 42, 62, 82, 102].map((x) => (
                          <Line
                            key={`mgx_${x}`}
                            x1={x}
                            y1={8}
                            x2={x}
                            y2={74}
                            stroke={previewPaper.lineColor}
                            strokeWidth={0.7}
                          />
                        ))}
                        {[20, 36, 52, 68].map((y) => (
                          <Line
                            key={`mgy_${y}`}
                            x1={8}
                            y1={y}
                            x2={110}
                            y2={y}
                            stroke={previewPaper.lineColor}
                            strokeWidth={0.7}
                          />
                        ))}
                      </>
                    ) : null}
                    {defaultTemplateId === 'dotted'
                      ? [18, 34, 50, 66].flatMap((y) =>
                          [18, 36, 54, 72, 90, 104].map((x) => (
                            <Circle
                              key={`md_${x}_${y}`}
                              cx={x}
                              cy={y}
                              r={1.15}
                              fill={previewPaper.lineColor}
                            />
                          )),
                        )
                      : null}
                    {defaultTemplateId === 'todo'
                      ? [20, 36, 52, 68].map((y) => (
                          <React.Fragment key={`mtd_${y}`}>
                            <Rect
                              x={12}
                              y={y - 4.5}
                              width={6.5}
                              height={6.5}
                              rx={1.4}
                              fill="none"
                              stroke={previewPaper.marginColor}
                              strokeWidth={0.9}
                            />
                            <Line
                              x1={24}
                              y1={y}
                              x2={106}
                              y2={y}
                              stroke={previewPaper.lineColor}
                              strokeWidth={0.8}
                            />
                          </React.Fragment>
                        ))
                      : null}
                    {/* Sample calligraphic handwriting wave + accent highlight */}
                    <SvgPath
                      d="M 18 44 Q 34 30 48 44 T 78 40 T 100 44"
                      fill="none"
                      stroke={palette.accent}
                      strokeWidth={6}
                      strokeOpacity={0.25}
                      strokeLinecap="round"
                    />
                    <SvgPath
                      d="M 18 44 Q 34 30 48 44 T 78 40 T 100 44"
                      fill="none"
                      stroke={previewInkColor}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>
              </View>

              {/* Floating toolbar preview */}
              {toolbarPlacement === 'floating' ? (
                <View
                  style={
                    sidePreview
                      ? { position: 'absolute', left: 10, top: 38 }
                      : styles.miniBottomBarWrap
                  }
                >
                  <View
                    style={[
                      styles.miniBottomToolbar,
                      sidePreview && {
                        flexDirection: 'column',
                        height: 76,
                        width: 20,
                        paddingHorizontal: 0,
                        justifyContent: 'center',
                      },
                      {
                        backgroundColor: palette.bgSurface,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <View style={[styles.miniToolActive, { backgroundColor: palette.accent }]} />
                    <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                    <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                    <View style={[styles.miniToolDot, { backgroundColor: palette.border }]} />
                  </View>
                </View>
              ) : null}
            </View>
          </View>

          {/* GROUP 1: PERSONALISATION */}
          <SectionHeader
            icon={<Palette size={15} color={palette.accent} />}
            title="PERSONALISATION"
          />
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>App Theme</Text>
            <View style={styles.segmentedRow}>
              {THEME_MODES.map((m) => {
                const active = themeMode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => {
                      void hapticSelection();
                      setThemeMode(m.id);
                    }}
                    style={[
                      styles.segment,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            {/* Curated Safe Accent Colors */}
            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Accent Color
            </Text>
            <View style={styles.accentRow}>
              {ACCENT_IDS.map((id) => {
                const preset = ACCENT_PRESETS[id];
                const swatchColor =
                  resolvedTheme === 'dark' ? preset.dark.accent : preset.light.accent;
                const active = accentColorId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      void hapticSelection();
                      setAccentColorId(id);
                    }}
                    accessibilityLabel={`${preset.label} accent color`}
                    style={styles.accentItem}
                  >
                    <View
                      style={[
                        styles.accentCircle,
                        {
                          backgroundColor: swatchColor,
                          borderColor: active ? palette.textPrimary : 'transparent',
                        },
                      ]}
                    >
                      {active ? <Check size={15} color="#FFFFFF" strokeWidth={2.8} /> : null}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.accentLabel,
                        {
                          color: active ? palette.accent : palette.textSecondary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {preset.label.split(' ')[1] ?? preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            {/* Canvas Desk Tone */}
            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Canvas Desk Tone
            </Text>
            <View style={styles.segmentedRow}>
              {DESK_TONE_IDS.map((id) => {
                const tone = DESK_TONES[id];
                const active = deskToneId === id;
                const dotColor = resolvedTheme === 'dark' ? tone.darkBg : tone.lightBg;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      void hapticSelection();
                      setDeskToneId(id);
                    }}
                    style={[
                      styles.segment,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.toneSwatch,
                        { backgroundColor: dotColor, borderColor: palette.border },
                      ]}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {tone.label.split(' ')[1] ?? tone.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Editor toolbar
            </Text>
            <View style={{ gap: 8 }}>
              {TOOLBAR_PLACEMENTS.map(({ id, label, detail }) => {
                const active = toolbarPlacement === id;
                return (
                  <Pressable
                    key={id}
                    testID={`toolbar-layout-${id}`}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    aria-checked={active}
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      void hapticSelection();
                      setToolbarPlacement(id);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderRadius: 12,
                      backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                      borderColor: active ? palette.accent : palette.border,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: '600',
                        }}
                      >
                        {label}
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 13, marginTop: 3 }}>
                        {detail}
                      </Text>
                    </View>
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        padding: 3,
                        borderWidth: 2,
                        borderColor: active ? palette.accent : palette.border,
                      }}
                    >
                      {active && (
                        <View
                          style={{ flex: 1, borderRadius: 6, backgroundColor: palette.accent }}
                        />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <ToggleRow
              title="Smart Dark Mode"
              subtitle="Renders light sheets & dark ink in night mode on-screen without altering exported PDFs"
              value={smartDarkMode}
              onChange={setSmartDarkMode}
            />
          </View>

          {/* GROUP 2: PAPER & PAGE DEFAULTS */}
          <SectionHeader
            icon={<FileText size={15} color={palette.accent} />}
            title="PAPER & PAGE DEFAULTS"
          />
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Default Paper Template
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.paperPreviewRow}
            >
              {PAPER_TEMPLATES.map((tpl) => (
                <PaperPreviewCard
                  key={tpl.id}
                  templateId={tpl.id}
                  background={defaultPaperBackground}
                  label={tpl.label}
                  selected={tpl.id === defaultTemplateId}
                  onPress={() => {
                    void hapticSelection();
                    setDefaultTemplateId(tpl.id);
                  }}
                />
              ))}
            </ScrollView>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Default Paper Tone
            </Text>
            <View style={styles.paperPreviewRow}>
              {PAPER_TONES.map((bgId) => {
                const paper = PAPER_PALETTES[bgId];
                return (
                  <PaperPreviewCard
                    key={bgId}
                    templateId={defaultTemplateId}
                    background={bgId}
                    label={paper.label}
                    selected={defaultPaperBackground === bgId}
                    width={96}
                    onPress={() => {
                      void hapticSelection();
                      setDefaultPaperBackground(bgId);
                    }}
                  />
                );
              })}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <Text style={[styles.groupFieldLabel, { color: palette.textPrimary }]}>
              Default Page Scroll Direction
            </Text>
            <View style={styles.segmentedRow}>
              {VIEW_MODES.map((vm) => {
                const active = defaultViewMode === vm.id;
                return (
                  <Pressable
                    key={vm.id}
                    onPress={() => {
                      void hapticSelection();
                      setDefaultViewMode(vm.id);
                    }}
                    style={[
                      styles.segment,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {vm.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* GROUP 3: WRITING ENGINE & GESTURES */}
          <SectionHeader
            icon={<PenTool size={15} color={palette.accent} />}
            title="WRITING ENGINE & GESTURES"
          />
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <StudioSlider
              label="Pen Stabilizer"
              valueLabel={
                stabilizerLevel === 0
                  ? 'Off (Raw)'
                  : `${
                      STABILIZER_PRESETS.reduce((best, p) =>
                        Math.abs(p.value - stabilizerLevel) < Math.abs(best.value - stabilizerLevel)
                          ? p
                          : best,
                      ).label
                    } · ${stabilizerLevel}%`
              }
              min={0}
              max={100}
              step={5}
              value={stabilizerLevel}
              onChange={setStabilizerLevel}
              onSlidingStart={() => setIsSliding(true)}
              onSlidingEnd={() => setIsSliding(false)}
            />
            <View style={styles.segmentedRow}>
              {STABILIZER_PRESETS.map((p) => {
                const active = Math.abs(stabilizerLevel - p.value) <= 5;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      void hapticSelection();
                      setStabilizerLevel(p.value);
                    }}
                    style={[
                      styles.compactSegment,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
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
            <Text style={[styles.helperCaption, { color: palette.textSecondary }]}>
              0% raw instant · 35% natural handwriting · 70–100% silky calligraphy
            </Text>

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <StudioSlider
              label="Hold to Draw Shape Delay"
              valueLabel={
                holdToSnapDelayMs <= 0 ? 'Disabled' : `${(holdToSnapDelayMs / 1000).toFixed(2)}s`
              }
              min={0}
              max={950}
              step={50}
              value={holdToSnapDelayMs}
              onChange={(v) => setHoldToSnapDelayMs(v < 180 ? 0 : v)}
              onSlidingStart={() => setIsSliding(true)}
              onSlidingEnd={() => setIsSliding(false)}
            />
            <View style={styles.segmentedRow}>
              {HOLD_SNAP_PRESETS.map((p) => {
                const active =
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
                      styles.compactSegment,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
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

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <LaserOptions setIsSliding={setIsSliding} />
            <StudioSlider
              label="Laser Pointer Fade Time"
              valueLabel={`${(laserDurationMs / 1000).toFixed(1)}s`}
              min={400}
              max={1800}
              step={100}
              value={laserDurationMs}
              onChange={setLaserDurationMs}
              onSlidingStart={() => setIsSliding(true)}
              onSlidingEnd={() => setIsSliding(false)}
            />

            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Scribble to Erase"
              subtitle="Scratch back-and-forth over ink to erase it automatically"
              value={scribbleToEraseEnabled}
              onChange={setScribbleToEraseEnabled}
            />
            <ScribbleOptions setIsSliding={setIsSliding} />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Straight-Line Highlighter"
              subtitle="Snap highlighter strokes cleanly along text lines"
              value={highlighterStraightAssist}
              onChange={setHighlighterStraightAssist}
            />
          </View>

          {/* GROUP 4: STYLUS, DOCK & ERGONOMICS */}
          <SectionHeader
            icon={<Hand size={15} color={palette.accent} />}
            title="STYLUS, DOCK & ERGONOMICS"
          />
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <ToggleRow
              title="Floating Favorite Pens Dock"
              subtitle="Keep your saved quick-preset pens floating on every note"
              value={showFavoriteDock}
              onChange={setShowFavoriteDock}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Stylus Only Mode"
              subtitle="Ignore finger touches for drawing so fingers always pan and zoom"
              value={stylusOnlyMode}
              onChange={setStylusOnlyMode}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Auto-Detect Apple Pencil / S Pen"
              subtitle="Automatically enable palm rejection when a stylus touches the page"
              value={autoDetectStylus}
              onChange={setAutoDetectStylus}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Left-Handed Layout Hints"
              subtitle="Optimize writing ergonomics for left-handed note-takers"
              value={leftHandedMode}
              onChange={setLeftHandedMode}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Haptic Feedback"
              subtitle="Subtle tactile taps when switching pens or completing exports"
              value={hapticsEnabled}
              onChange={setHapticsEnabled}
            />
          </View>

          <BrowserBackup />
          {/* GROUP 5: ABOUT */}
          <View
            style={[
              styles.brandCard,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <HeartLogo size={42} />
            <View style={{ marginLeft: spacing.md, flex: 1 }}>
              <Text style={[styles.brandName, { color: palette.textPrimary }]}>I Love Notes</Text>
              <Text style={[styles.brandSub, { color: palette.textSecondary }]}>
                Created by Shawaiz Ali Rehman · v{version}
              </Text>
            </View>
          </View>

          <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: privacyOpen }}
              onPress={() => setPrivacyOpen(!privacyOpen)}
              style={{ minHeight: 48, justifyContent: 'center' }}>
              <Text style={{ color: palette.accent, fontSize: 17, fontWeight: '600' }}>
                {privacyOpen ? 'Hide privacy policy' : 'Privacy policy'}
              </Text>
            </Pressable>
            {privacyOpen && sections.map(([heading, body]) => (
              <View key={heading} style={{ gap: spacing.xs }}>
                <Text accessibilityRole="header" style={{ color: palette.textPrimary, fontWeight: '700' }}>{heading}</Text>
                <Text selectable style={{ color: palette.textSecondary, lineHeight: 21 }}>{body}</Text>
              </View>
            ))}
            <Text style={{ color: palette.textPrimary, lineHeight: 22 }}>Hi, I’m Shawaiz. I built I Love Notes for people who think on paper. If you have an idea, need help or want to report a problem, I’d love to hear from you.</Text>
            <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() => void Linking.openURL('mailto:' + supportEmail + '?subject=' + encodeURIComponent('I Love Notes feedback · ' + version)).catch(() => Alert.alert('Feedback', supportEmail))}>
              <Text style={{ color: palette.accent, fontWeight: '600' }}>Send feedback</Text>
            </Pressable>
            <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>Support, safety and privacy</Text>
            <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() => void Linking.openURL('mailto:' + supportEmail).catch(() => Alert.alert('Email support', supportEmail))}>
              <Text selectable style={{ color: palette.accent }}>{supportEmail}</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleConfirmReset}
            accessibilityRole="button"
            accessibilityLabel="Reset settings to recommended defaults"
            style={({ pressed }) => [
              styles.resetBtn,
              {
                backgroundColor: pressed ? palette.dangerSoft : palette.bgSurface,
                borderColor: palette.border,
              },
            ]}
          >
            <RotateCcw size={16} color={palette.danger} />
            <Text style={[styles.resetBtnText, { color: palette.danger }]}>
              Reset to Recommended Defaults
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  const { palette } = useTheme();
  return (
    <View style={styles.sectionHeaderRow}>
      <View style={[styles.sectionIconPill, { backgroundColor: palette.accentSoft }]}>{icon}</View>
      <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>{title}</Text>
    </View>
  );
}

function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  onChange: (val: boolean) => void;
}) {
  const { palette } = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1, marginRight: spacing.md }}>
        <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          void hapticSelection();
          onChange(v);
        }}
        trackColor={{ false: palette.bgSubtle, true: palette.accent }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
    marginLeft: spacing.xs,
  },
  helperCaption: {
    fontSize: 11,
    marginTop: spacing.xs,
  },
  resetBtn: {
    marginTop: spacing.md,
    minHeight: touchTarget.minSize,
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  resetBtnText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  content: {
    paddingTop: spacing.lg,
  },
  innerColumn: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
  },
  studioPreviewCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  previewCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  previewBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  previewBadgeText: {
    fontSize: 11,
    fontWeight: typography.weight.semibold,
  },
  miniEditorShell: {
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  miniHeader: {
    height: 24,
    paddingHorizontal: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  miniDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  miniTitleBar: {
    width: 58,
    height: 6,
    borderRadius: 3,
  },
  miniPill: {
    marginLeft: 'auto',
    width: 28,
    height: 10,
    borderRadius: 5,
  },
  miniTopToolbar: {
    height: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  miniDeskArea: {
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSheetWrap: {
    borderRadius: 4,
    overflow: 'hidden',
  },
  miniBottomBarWrap: {
    paddingBottom: 6,
    alignItems: 'center',
  },
  miniBottomToolbar: {
    height: 20,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniToolActive: {
    width: 14,
    height: 10,
    borderRadius: 5,
  },
  miniToolDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 28,
    marginBottom: spacing.xs,
    paddingHorizontal: 2,
  },
  sectionIconPill: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.8,
  },
  card: {
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  groupFieldLabel: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
    marginBottom: spacing.xs,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  compactSegment: {
    flex: 1,
    minHeight: 36,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  segmentText: {
    fontSize: typography.size.caption,
  },
  accentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  accentItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  accentCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentLabel: {
    fontSize: 11,
  },
  toneSwatch: {
    width: 13,
    height: 13,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginRight: spacing.xxs,
  },
  paperPreviewRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  rowTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  rowSub: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.sm,
  },
  brandCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 28,
  },
  brandName: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  brandSub: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
});
