/**
 * Custom Page-Range PDF Export Modal for "I Love Notes".
 * Lets users export All Pages, Current Page, or a Custom Page Range
 * (synced text field like "1-3, 5" + tappable visual page chips).
 */

import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, FileDown, X } from 'lucide-react-native';
import { ExportPreview } from './ExportPreview';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import { formatPageIndices, parsePageRange } from './pageRange';

export interface ExportPdfModalProps {
  visible: boolean;
  notebookTitle: string;
  totalPages: number;
  currentPageIndex: number;
  exporting: boolean;
  onClose: () => void;
  onExport: (pageIndices: number[] | undefined) => void;
}

type ExportScope = 'all' | 'current' | 'custom';

function ExportPdfModalBody({
  notebookTitle,
  totalPages,
  currentPageIndex,
  exporting,
  onClose,
  onExport,
}: Omit<ExportPdfModalProps, 'visible'>) {
  const { palette } = useTheme();
  const [scope, setScope] = useState<ExportScope>('all');
  const [rangeText, setRangeText] = useState<string>(
    totalPages > 1 ? `1-${totalPages}` : '1',
  );

  const parsedCustom = useMemo(
    () => parsePageRange(rangeText, totalPages),
    [rangeText, totalPages],
  );

  const selectedCustomSet = useMemo(
    () => new Set(parsedCustom.indices),
    [parsedCustom.indices],
  );

  const togglePageChip = (idx: number) => {
    void hapticSelection();
    const next = new Set(parsedCustom.indices);
    if (next.has(idx)) {
      next.delete(idx);
    } else {
      next.add(idx);
    }
    const sorted = Array.from(next).sort((a, b) => a - b);
    setRangeText(formatPageIndices(sorted));
  };

  const resolvedIndices: number[] | undefined = useMemo(() => {
    if (scope === 'all') return undefined;
    if (scope === 'current') return [Math.min(Math.max(currentPageIndex, 0), Math.max(totalPages - 1, 0))];
    return parsedCustom.indices;
  }, [scope, currentPageIndex, totalPages, parsedCustom.indices]);

  const exportCount =
    scope === 'all' ? totalPages : scope === 'current' ? 1 : parsedCustom.indices.length;

  const previewIndex = resolvedIndices === undefined ? 0 : resolvedIndices[0];
  const canExport =
    !exporting &&
    totalPages > 0 &&
    (scope !== 'custom' || (parsedCustom.error === null && parsedCustom.indices.length > 0));

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.bgElevated,
          borderColor: palette.border,
        },
        createSoftShadow(palette, 'lg'),
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.headerIcon, { backgroundColor: palette.accentSoft }]}>
            <FileDown size={18} color={palette.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Export Vector PDF</Text>
            <Text numberOfLines={1} style={[styles.subtitle, { color: palette.textSecondary }]}>
              {notebookTitle} · {totalPages} {totalPages === 1 ? 'page' : 'pages'}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={onClose}
          disabled={exporting}
          style={[styles.closeBtn, { backgroundColor: palette.bgSubtle }]}
          accessibilityLabel="Close PDF export modal"
        >
          <X size={18} color={palette.textSecondary} />
        </Pressable>
      </View>

      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: spacing.md }}
        keyboardShouldPersistTaps="handled">
        {/* Scope selector */}
        <View style={[styles.scopeTrack, { backgroundColor: palette.bgSubtle }]}>
          {(
            [
              { id: 'all', label: `All (${totalPages})` },
              { id: 'current', label: `Current (P.${currentPageIndex + 1})` },
              { id: 'custom', label: 'Custom Range' },
            ] as const
          ).map((item) => {
            const active = scope === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  void hapticSelection();
                  setScope(item.id);
                }}
                style={[
                  styles.scopeTab,
                  active && {
                    backgroundColor: palette.bgSurface,
                    borderColor: palette.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.scopeTabText,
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

        {totalPages > 0 && previewIndex !== undefined && !(scope === 'custom' && parsedCustom.error) && (
          <ExportPreview key={previewIndex} index={previewIndex} />
        )}

        {/* Custom page range controls */}
        {scope === 'custom' ? (
          <View style={styles.customSection}>
            <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
              Page range (e.g. 1-3, 5)
            </Text>
            <TextInput
              value={rangeText}
              onChangeText={setRangeText}
              placeholder={`1-${totalPages}`}
              placeholderTextColor={palette.textMuted}
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              style={[
                styles.rangeInput,
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: parsedCustom.error ? palette.danger : palette.border,
                  color: palette.textPrimary,
                },
              ]}
            />
            {parsedCustom.error ? (
              <Text style={[styles.errorText, { color: palette.danger }]}>
                {parsedCustom.error}
              </Text>
            ) : (
              <Text style={[styles.helperText, { color: palette.textSecondary }]}>
                Tap page numbers below to toggle them quickly:
              </Text>
            )}

            <ScrollView
              nestedScrollEnabled
              style={styles.chipsScroll}
              contentContainerStyle={styles.chipsWrap}
              showsVerticalScrollIndicator={false}
            >
              {Array.from({ length: totalPages }).map((_, idx) => {
                const selected = selectedCustomSet.has(idx);
                return (
                  <Pressable
                    key={idx}
                    onPress={() => togglePageChip(idx)}
                    style={[
                      styles.pageChip,
                      {
                        backgroundColor: selected ? palette.accent : palette.bgSurface,
                        borderColor: selected ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    {selected ? <Check size={12} color="#FFFFFF" strokeWidth={2.8} /> : null}
                    <Text
                      style={[
                        styles.pageChipText,
                        {
                          color: selected ? '#FFFFFF' : palette.textBody,
                          fontWeight: selected ? typography.weight.semibold : typography.weight.regular,
                        },
                      ]}
                    >
                      {idx + 1}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

      </ScrollView>

      {/* Summary & Primary CTA */}
      <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
        <Text style={[styles.summaryText, { color: palette.textSecondary }]}>
          {canExport
            ? `Exporting ${exportCount} ${exportCount === 1 ? 'page' : 'pages'} at crisp vector quality`
            : 'Select at least one valid page'}
        </Text>
        <Pressable
          disabled={!canExport}
          onPress={() => onExport(resolvedIndices)}
          style={[
            styles.exportBtn,
            {
              backgroundColor: canExport ? palette.accent : palette.bgSubtle,
              opacity: exporting ? 0.75 : 1,
            },
            canExport && createSoftShadow(palette, 'accent'),
          ]}
        >
          {exporting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <FileDown size={18} color={canExport ? '#FFFFFF' : palette.textMuted} />
          )}
          <Text
            style={[
              styles.exportBtnText,
              { color: canExport ? '#FFFFFF' : palette.textMuted },
            ]}
          >
            {exporting ? 'Generating PDF…' : 'Export Vector PDF'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ExportPdfModal(props: ExportPdfModalProps) {
  const { visible, onClose, totalPages, currentPageIndex } = props;
  const { palette } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={props.exporting ? undefined : onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={styles.dialogWrap}>
          {visible ? (
            <ExportPdfModalBody
              key={`pdf_${totalPages}_${currentPageIndex}`}
              notebookTitle={props.notebookTitle}
              totalPages={totalPages}
              currentPageIndex={currentPageIndex}
              exporting={props.exporting}
              onClose={onClose}
              onExport={props.onExport}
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
    maxWidth: 440,
    maxHeight: '100%',
  },
  card: {
    maxHeight: '100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  subtitle: {
    fontSize: typography.size.caption,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.md,
    gap: 4,
  },
  scopeTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  scopeTabText: {
    fontSize: typography.size.caption,
  },
  customSection: {
    gap: spacing.xs,
  },
  fieldLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  rangeInput: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    fontSize: typography.size.body,
  },
  errorText: {
    fontSize: typography.size.caption,
  },
  helperText: {
    fontSize: typography.size.caption,
  },
  chipsScroll: {
    maxHeight: 140,
    marginTop: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  pageChip: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pageChipText: {
    fontSize: typography.size.caption,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  summaryText: {
    fontSize: typography.size.caption,
    textAlign: 'center',
  },
  exportBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  exportBtnText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
});
