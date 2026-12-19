/**
 * Page, View Mode & Export Options modal sheet for the Editor screen:
 * - Switch Vertical / Horizontal / Single-Page view modes
 * - Change current page template & paper tone
 * - Rotate page 90°, Duplicate page, Add page
 * - Toggle Stylus-Only & Floating Favorite Pens Dock
 * - Export notebook to vector PDF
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
  Copy,
  FileDown,
  Plus,
  RotateCw,
  X,
} from 'lucide-react-native';
import {
  PAPER_TEMPLATES,
  type PageMetadata,
  type PaperBackgroundId,
  type PaperTemplateId,
  type ViewMode,
} from '../../data/models/types';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  PAPER_PALETTES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

interface PageOptionsSheetProps {
  visible: boolean;
  page: PageMetadata | null;
  viewMode: ViewMode;
  stylusOnlyMode: boolean;
  showFavoriteDock: boolean;
  isExporting: boolean;
  onClose: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeTemplate: (templateId: PaperTemplateId) => void;
  onChangeBackground: (bg: PaperBackgroundId) => void;
  onRotatePage: () => void;
  onDuplicatePage: () => void;
  onAddPage: () => void;
  onToggleStylusOnly: (val: boolean) => void;
  onToggleFavoriteDock: (val: boolean) => void;
  onExportPdf: () => void;
}

const PAPER_BG_KEYS: PaperBackgroundId[] = ['cream', 'white', 'dark'];
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'vertical', label: 'Vertical' },
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'single', label: 'Single' },
];

export function PageOptionsSheet({
  visible,
  page,
  viewMode,
  stylusOnlyMode,
  showFavoriteDock,
  isExporting,
  onClose,
  onChangeViewMode,
  onChangeTemplate,
  onChangeBackground,
  onRotatePage,
  onDuplicatePage,
  onAddPage,
  onToggleStylusOnly,
  onToggleFavoriteDock,
  onExportPdf,
}: PageOptionsSheetProps) {
  const { palette } = useTheme();
  if (!page) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.card,
            createSoftShadow(palette, 'lg'),
            { backgroundColor: palette.bgSurface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Page & View Options</Text>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close page options"
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* Scroll Direction / Page Layout Mode */}
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              PAGE SCROLL DIRECTION
            </Text>
            <View style={styles.chipRow}>
              {VIEW_MODES.map((vm) => {
                const active = vm.id === viewMode;
                return (
                  <Pressable
                    key={vm.id}
                    onPress={() => {
                      void hapticSelection();
                      onChangeViewMode(vm.id);
                    }}
                    style={[
                      styles.chip,
                      {
                        flex: 1,
                        justifyContent: 'center',
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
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

            {/* Paper template */}
            <Text style={[styles.label, { color: palette.textSecondary, marginTop: spacing.md }]}>
              PAPER TEMPLATE
            </Text>
            <View style={styles.chipRow}>
              {PAPER_TEMPLATES.map((tpl) => {
                const active = tpl.id === page.templateId;
                return (
                  <Pressable
                    key={tpl.id}
                    onPress={() => {
                      void hapticSelection();
                      onChangeTemplate(tpl.id);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {tpl.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Paper tone */}
            <Text style={[styles.label, { color: palette.textSecondary, marginTop: spacing.md }]}>
              PAPER TONE
            </Text>
            <View style={styles.chipRow}>
              {PAPER_BG_KEYS.map((bgId) => {
                const bg = PAPER_PALETTES[bgId];
                const active = bgId === page.background;
                return (
                  <Pressable
                    key={bgId}
                    onPress={() => {
                      void hapticSelection();
                      onChangeBackground(bgId);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.toneDot,
                        { backgroundColor: bg.fill, borderColor: palette.border },
                      ]}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? palette.accent : palette.textPrimary },
                      ]}
                    >
                      {bg.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Page actions */}
            <Text style={[styles.label, { color: palette.textSecondary, marginTop: spacing.md }]}>
              PAGE ACTIONS
            </Text>
            <View style={styles.actionGrid}>
              <AppButton
                label="Add Page"
                variant="secondary"
                icon={<Plus size={16} color={palette.textPrimary} />}
                onPress={() => {
                  onAddPage();
                  onClose();
                }}
              />
              <AppButton
                label="Duplicate"
                variant="secondary"
                icon={<Copy size={16} color={palette.textPrimary} />}
                onPress={() => {
                  onDuplicatePage();
                  onClose();
                }}
              />
              <AppButton
                label="Rotate 90°"
                variant="secondary"
                icon={<RotateCw size={16} color={palette.textPrimary} />}
                onPress={onRotatePage}
              />
            </View>

            {/* Floating Favorites Dock toggle */}
            <View
              style={[
                styles.switchCard,
                { backgroundColor: palette.bgCanvas, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <Text style={[styles.switchTitle, { color: palette.textPrimary }]}>
                  Floating Favorite Pens Dock
                </Text>
                <Text style={[styles.switchSub, { color: palette.textSecondary }]}>
                  Quick preset pens pinned to your chosen screen corner
                </Text>
              </View>
              <Switch
                value={showFavoriteDock}
                onValueChange={onToggleFavoriteDock}
                trackColor={{ false: palette.bgSubtle, true: palette.accent }}
              />
            </View>

            {/* Palm rejection toggle */}
            <View
              style={[
                styles.switchCard,
                { backgroundColor: palette.bgCanvas, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <Text style={[styles.switchTitle, { color: palette.textPrimary }]}>
                  Stylus Only (Palm Rejection)
                </Text>
                <Text style={[styles.switchSub, { color: palette.textSecondary }]}>
                  Fingers scroll and zoom while Apple Pencil / S Pen draws
                </Text>
              </View>
              <Switch
                value={stylusOnlyMode}
                onValueChange={onToggleStylusOnly}
                trackColor={{ false: palette.bgSubtle, true: palette.accent }}
              />
            </View>

            {/* Export PDF CTA */}
            <View style={{ marginTop: spacing.lg }}>
              <AppButton
                testID="export-pdf-button"
                label={isExporting ? 'Generating Vector PDF...' : 'Export Notebook as PDF'}
                loading={isExporting}
                fullWidth
                onPress={onExportPdf}
                icon={<FileDown size={18} color={palette.textOnAccent} />}
              />
            </View>
          </ScrollView>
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
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '88%',
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  body: {
    padding: spacing.lg,
  },
  label: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
    marginBottom: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipText: {
    fontSize: typography.size.body,
  },
  toneDot: {
    width: 14,
    height: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginRight: spacing.xs,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  switchCard: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  switchTitle: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  switchSub: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
});
