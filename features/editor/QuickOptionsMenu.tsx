/**
 * Top-Left Quick Options Popover Menu for the Editor screen.
 * Gives instant 1-tap access to Smart Dark Mode, Focus Mode, Palm Rejection,
 * Writing Engine assists, Floating Favorites Dock, and Full Settings.
 */

import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  ChevronRight,
  Eraser,
  Maximize2,
  MoonStar,
  PenTool,
  Settings,
  Shapes,
  Sparkles,
  Star,
} from 'lucide-react-native';
import { STABILIZER_PRESETS } from '../../engine/ink/smoothing';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

export interface QuickOptionsMenuProps {
  visible: boolean;
  topOffset: number;
  smartDarkMode: boolean;
  focusMode: boolean;
  stylusOnlyMode: boolean;
  strokeSmoothingEnabled: boolean;
  stabilizerLevel?: number;
  holdToSmoothEnabled: boolean;
  holdToSnapDelayMs?: number;
  scribbleToEraseEnabled: boolean;
  showFavoriteDock: boolean;
  onClose: () => void;
  onToggleSmartDarkMode: (val: boolean) => void;
  onToggleFocusMode: (val: boolean) => void;
  onToggleStylusOnly: (val: boolean) => void;
  onToggleStrokeSmoothing: (val: boolean) => void;
  onToggleHoldToSnap: (val: boolean) => void;
  onToggleScribbleToErase: (val: boolean) => void;
  onToggleFavoriteDock: (val: boolean) => void;
  onOpenSettings: () => void;
}

export function QuickOptionsMenu({
  visible,
  topOffset,
  smartDarkMode,
  focusMode,
  stylusOnlyMode,
  strokeSmoothingEnabled,
  stabilizerLevel = 35,
  holdToSmoothEnabled,
  holdToSnapDelayMs = 460,
  scribbleToEraseEnabled,
  showFavoriteDock,
  onClose,
  onToggleSmartDarkMode,
  onToggleFocusMode,
  onToggleStylusOnly,
  onToggleStrokeSmoothing,
  onToggleHoldToSnap,
  onToggleScribbleToErase,
  onToggleFavoriteDock,
  onOpenSettings,
}: QuickOptionsMenuProps) {
  const { palette, isDark, setThemeMode } = useTheme();
  const stabilizerPresetLabel =
    stabilizerLevel <= 0
      ? 'Off'
      : STABILIZER_PRESETS.reduce((best, p) =>
          Math.abs(p.value - stabilizerLevel) < Math.abs(best.value - stabilizerLevel) ? p : best,
        ).label;
  const stabilizerSub = strokeSmoothingEnabled
    ? `Stabilizer · ${stabilizerPresetLabel} (${stabilizerLevel}%)`
    : 'Stabilizer · Off (raw pointer input)';
  const holdSnapSub =
    holdToSmoothEnabled && holdToSnapDelayMs > 0
      ? `Hold to Snap · ${(holdToSnapDelayMs / 1000).toFixed(2)}s`
      : 'Hold to Snap · Off';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close quick options menu"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.popover,
            createSoftShadow(palette, 'lg'),
            {
              top: topOffset,
              backgroundColor: palette.bgElevated,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
              Quick Options
            </Text>
            <Text style={[styles.headerSub, { color: palette.textSecondary }]}>
              Instant canvas &amp; writing controls
            </Text>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          >
            <QuickToggleRow
              icon={<MoonStar size={16} color={palette.textSecondary} />}
              title="Dark interface"
              subtitle="Change menus and toolbars. Paper stays the same."
              value={isDark}
              onChange={(dark) => setThemeMode(dark ? 'dark' : 'light')}
            />
            <View
              style={[
                styles.heroRow,
                {
                  backgroundColor: smartDarkMode ? palette.accentSoft : palette.bgCanvas,
                  borderColor: smartDarkMode ? palette.accentBorder : palette.borderSubtle,
                },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: palette.accentSoft }]}>
                <MoonStar size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>
                  Dark paper
                </Text>
                <Text style={[styles.rowSub, { color: palette.textSecondary }]}>
                  Inverts light paper &amp; dark ink on-screen (keeps PDF normal)
                </Text>
              </View>
              <Switch
                value={smartDarkMode}
                onValueChange={(v) => {
                  void hapticSelection();
                  onToggleSmartDarkMode(v);
                }}
                trackColor={{ false: palette.bgSubtle, true: palette.accent }}
              />
            </View>

            <QuickToggleRow
              icon={<Maximize2 size={16} color={palette.textSecondary} />}
              title="Focus Mode"
              subtitle="Hide floating dock & bottom page controls"
              value={focusMode}
              onChange={onToggleFocusMode}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <QuickToggleRow
              icon={<PenTool size={16} color={palette.textSecondary} />}
              title="Stylus Only"
              subtitle="Palm rejection — fingers scroll & zoom"
              value={stylusOnlyMode}
              onChange={onToggleStylusOnly}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <QuickToggleRow
              icon={<Sparkles size={16} color={palette.textSecondary} />}
              title="Stroke Smoothing"
              subtitle={stabilizerSub}
              value={strokeSmoothingEnabled}
              onChange={onToggleStrokeSmoothing}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <QuickToggleRow
              icon={<Shapes size={16} color={palette.textSecondary} />}
              title="Hold to Snap Shapes"
              subtitle={holdSnapSub}
              value={holdToSmoothEnabled}
              onChange={onToggleHoldToSnap}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <QuickToggleRow
              icon={<Eraser size={16} color={palette.textSecondary} />}
              title="Scribble to Erase"
              subtitle="Scratch over ink to remove it quickly"
              value={scribbleToEraseEnabled}
              onChange={onToggleScribbleToErase}
            />
            <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

            <QuickToggleRow
              icon={<Star size={16} color={palette.textSecondary} />}
              title="Floating Favorites Dock"
              subtitle="Show pinned quick pen presets"
              value={showFavoriteDock}
              onChange={onToggleFavoriteDock}
            />
          </ScrollView>

          <Pressable
            onPress={() => {
              void hapticSelection();
              onClose();
              onOpenSettings();
            }}
            style={({ pressed }) => [
              styles.settingsLink,
              {
                borderTopColor: palette.borderSubtle,
                backgroundColor: pressed ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Settings size={16} color={palette.accent} />
            <Text style={[styles.settingsLinkText, { color: palette.accent }]}>
              Open Full Settings
            </Text>
            <ChevronRight size={16} color={palette.accent} />
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function QuickToggleRow({
  icon,
  title,
  subtitle,
  value,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  value: boolean;
  onChange: (val: boolean) => void;
}) {
  const { palette } = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={[styles.smallIconBox, { backgroundColor: palette.bgCanvas }]}>{icon}</View>
      <View style={styles.rowTextWrap}>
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 19, 24, 0.16)',
  },
  popover: {
    position: 'absolute',
    left: spacing.sm,
    width: 320,
    maxWidth: '92%',
    maxHeight: '76%',
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  headerSub: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
  listContent: {
    padding: spacing.sm,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    marginBottom: spacing.xs,
    gap: spacing.xs,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallIconBox: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xxs,
    gap: spacing.xs,
  },
  rowTextWrap: {
    flex: 1,
    marginRight: spacing.xs,
  },
  rowTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  rowSub: {
    fontSize: 11,
    marginTop: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2,
  },
  settingsLink: {
    minHeight: touchTarget.minSize + 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  settingsLinkText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
    flex: 1,
  },
});
