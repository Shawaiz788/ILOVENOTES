/**
 * Settings screen for "I Love Notes":
 * - Appearance: Light / Dark / System theme, default Paper Tone (including Dark Paper)
 * - Writing & Input: Stylus-Only Palm Rejection, Auto-Detect Stylus, Highlighter Straight Assist, Left-Handed mode
 * - Tactile Feedback: Haptics toggle
 * - Architecture status: Local-First Storage & Feature Flags overview
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import type { PaperBackgroundId, ViewMode } from '../../data/models/types';
import { HeartLogo } from '../../ui/components/HeartLogo';
import { IconButton } from '../../ui/components/IconButton';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  PAPER_PALETTES,
  radii,
  spacing,
  touchTarget,
  typography,
  type ThemeMode,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import { useSettingsStore } from './settingsStore';

const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const PAPER_TONES: PaperBackgroundId[] = ['cream', 'white', 'dark'];
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'vertical', label: 'Vertical' },
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'single', label: 'Single' },
];

export function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const { palette, themeMode, setThemeMode } = useTheme();

  const {
    stylusOnlyMode,
    autoDetectStylus,
    leftHandedMode,
    hapticsEnabled,
    strokeSmoothingEnabled,
    holdToSmoothEnabled,
    scribbleToEraseEnabled,
    highlighterStraightAssist,
    defaultPaperBackground,
    defaultViewMode,
    showFavoriteDock,
    setStylusOnlyMode,
    setAutoDetectStylus,
    setLeftHandedMode,
    setHapticsEnabled,
    setStrokeSmoothingEnabled,
    setHoldToSmoothEnabled,
    setScribbleToEraseEnabled,
    setHighlighterStraightAssist,
    setDefaultPaperBackground,
    setDefaultViewMode,
    setShowFavoriteDock,
  } = useSettingsStore();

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
          onPress={() => router.back()}
          accessibilityLabel="Back"
        />
        <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: layout.screenPadding,
            paddingBottom: insets.bottom + spacing.xxl,
          },
        ]}
      >
        <View style={styles.innerColumn}>
          {/* Brand summary */}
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
                Phase 1 MVP · Local-first GPU handwriting engine
              </Text>
            </View>
          </View>

          {/* Appearance */}
          <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>APPEARANCE</Text>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.rowTitle, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
              App Theme
            </Text>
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

            <Text
              style={[
                styles.rowTitle,
                { color: palette.textPrimary, marginTop: spacing.lg, marginBottom: spacing.xs },
              ]}
            >
              Default Paper Tone
            </Text>
            <View style={styles.segmentedRow}>
              {PAPER_TONES.map((bgId) => {
                const paper = PAPER_PALETTES[bgId];
                const active = defaultPaperBackground === bgId;
                return (
                  <Pressable
                    key={bgId}
                    onPress={() => {
                      void hapticSelection();
                      setDefaultPaperBackground(bgId);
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
                        { backgroundColor: paper.fill, borderColor: palette.border },
                      ]}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? palette.accent : palette.textPrimary },
                      ]}
                    >
                      {paper.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text
              style={[
                styles.rowTitle,
                { color: palette.textPrimary, marginTop: spacing.lg, marginBottom: spacing.xs },
              ]}
            >
              Page Scroll Direction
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
                        { color: active ? palette.accent : palette.textPrimary },
                      ]}
                    >
                      {vm.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Writing & Stylus */}
          <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
            WRITING ENGINE & PALM REJECTION
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <ToggleRow
              title="Stroke Smoothing"
              subtitle="Turn off to keep 100% raw strokes; turn on for gentle anti-jitter"
              value={strokeSmoothingEnabled}
              onChange={setStrokeSmoothingEnabled}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Hold to Snap Shapes"
              subtitle="Pause pen at stroke end to snap lines, circles, rectangles & triangles (leaves text untouched)"
              value={holdToSmoothEnabled}
              onChange={setHoldToSmoothEnabled}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
            <ToggleRow
              title="Scribble to Erase"
              subtitle="Scratch back-and-forth over ink to erase it automatically"
              value={scribbleToEraseEnabled}
              onChange={setScribbleToEraseEnabled}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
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
              title="Straight-Line Highlighter"
              subtitle="Snap highlighter strokes cleanly along text lines"
              value={highlighterStraightAssist}
              onChange={setHighlighterStraightAssist}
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
        </View>
      </ScrollView>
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
        onValueChange={onChange}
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
  content: {
    paddingTop: spacing.lg,
  },
  innerColumn: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  brandCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg,
  },
  brandName: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  brandSub: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.8,
    marginBottom: spacing.xs,
    marginTop: spacing.md,
    paddingHorizontal: spacing.xxs,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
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
  segmentText: {
    fontSize: typography.size.caption,
  },
  toneSwatch: {
    width: 12,
    height: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginRight: spacing.xxs,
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
    marginVertical: spacing.xs,
  },
});
