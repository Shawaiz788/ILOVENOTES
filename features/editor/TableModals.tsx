/**
 * Insert Table & Edit Table Cell Modals for "I Love Notes".
 * Lets users insert customizable tables (rows, columns, header row, border theme)
 * and edit cell contents or add/remove rows & columns anytime!
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Minus, Plus, Table as TableIcon, Trash2, X } from 'lucide-react-native';
import type { CanvasObject, TableObjectPayload } from '../../data/models/types';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

const TABLE_STYLES = [
  { id: 'rose', label: 'Rose', borderColor: '#D67C8E', headerFill: '#FCE8EC' },
  { id: 'cobalt', label: 'Cobalt', borderColor: '#6D8EC9', headerFill: '#E6EFFC' },
  { id: 'sage', label: 'Sage', borderColor: '#699B84', headerFill: '#E4F3EC' },
  { id: 'slate', label: 'Graphite', borderColor: '#7C8496', headerFill: '#ECEEF3' },
] as const;

interface InsertTableModalProps {
  visible: boolean;
  onClose: () => void;
  onInsert: (config: {
    rows: number;
    cols: number;
    headerRow: boolean;
    borderColor: string;
    headerFill: string;
  }) => void;
}

export function InsertTableModal({ visible, onClose, onInsert }: InsertTableModalProps) {
  const { palette } = useTheme();
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(3);
  const [headerRow, setHeaderRow] = useState(true);
  const [styleIdx, setStyleIdx] = useState(0);

  if (!visible) return null;

  const activeStyle = TABLE_STYLES[styleIdx] ?? TABLE_STYLES[0];
  const previewRows = Math.min(rows, 5);
  const previewCols = Math.min(cols, 5);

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
            <Text style={[styles.title, { color: palette.textPrimary }]}>Insert Table</Text>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close insert table dialog"
            />
          </View>

          <View style={styles.body}>
            {/* Live Mini Table Preview */}
            <View
              style={[
                styles.tablePreviewBox,
                { backgroundColor: palette.bgCanvas, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={[styles.previewGrid, { borderColor: activeStyle.borderColor }]}>
                {Array.from({ length: previewRows }).map((_, rIdx) => (
                  <View key={rIdx} style={styles.previewRow}>
                    {Array.from({ length: previewCols }).map((__, cIdx) => (
                      <View
                        key={cIdx}
                        style={[
                          styles.previewCell,
                          {
                            borderColor: activeStyle.borderColor,
                            backgroundColor:
                              headerRow && rIdx === 0 ? activeStyle.headerFill : '#FFFFFF',
                          },
                        ]}
                      />
                    ))}
                  </View>
                ))}
              </View>
              <Text style={[styles.previewMeta, { color: palette.textSecondary }]}>
                {rows} rows × {cols} columns · {activeStyle.label}
                {rows > 5 || cols > 5 ? ' (scaled preview)' : ''}
              </Text>
            </View>
            <View style={styles.stepperRow}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>Rows</Text>
              <View style={styles.stepperControls}>
                <IconButton
                  icon={<Minus size={16} color={palette.textPrimary} />}
                  onPress={() => setRows((r) => Math.max(2, r - 1))}
                  accessibilityLabel="Decrease rows"
                />
                <Text style={[styles.stepperVal, { color: palette.textPrimary }]}>{rows}</Text>
                <IconButton
                  icon={<Plus size={16} color={palette.textPrimary} />}
                  onPress={() => setRows((r) => Math.min(12, r + 1))}
                  accessibilityLabel="Increase rows"
                />
              </View>
            </View>

            <View style={styles.stepperRow}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>Columns</Text>
              <View style={styles.stepperControls}>
                <IconButton
                  icon={<Minus size={16} color={palette.textPrimary} />}
                  onPress={() => setCols((c) => Math.max(2, c - 1))}
                  accessibilityLabel="Decrease columns"
                />
                <Text style={[styles.stepperVal, { color: palette.textPrimary }]}>{cols}</Text>
                <IconButton
                  icon={<Plus size={16} color={palette.textPrimary} />}
                  onPress={() => setCols((c) => Math.min(8, c + 1))}
                  accessibilityLabel="Increase columns"
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>Shaded Header Row</Text>
              <Switch
                value={headerRow}
                onValueChange={setHeaderRow}
                trackColor={{ false: palette.bgSubtle, true: palette.accent }}
              />
            </View>

            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>TABLE THEME</Text>
            <View style={styles.themeRow}>
              {TABLE_STYLES.map((st, idx) => {
                const selected = idx === styleIdx;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => {
                      void hapticSelection();
                      setStyleIdx(idx);
                    }}
                    style={[
                      styles.themeChip,
                      {
                        backgroundColor: selected ? palette.accentSoft : palette.bgCanvas,
                        borderColor: selected ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.themeDot,
                        { backgroundColor: st.headerFill, borderColor: st.borderColor },
                      ]}
                    />
                    <Text style={[styles.themeChipText, { color: palette.textPrimary }]}>
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
            <AppButton label="Cancel" variant="ghost" onPress={onClose} />
            <AppButton
              label={`Insert ${rows}×${cols} Table`}
              icon={<TableIcon size={16} color={palette.textOnAccent} />}
              onPress={() => {
                onInsert({
                  rows,
                  cols,
                  headerRow,
                  borderColor: activeStyle.borderColor,
                  headerFill: activeStyle.headerFill,
                });
                onClose();
              }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

interface EditTableModalProps {
  visible: boolean;
  pageId: string;
  tableObject: CanvasObject | null;
  onClose: () => void;
  onUpdateCell: (pageId: string, objectId: string, row: number, col: number, text: string) => void;
  onUpdateStructure: (
    pageId: string,
    objectId: string,
    action: 'add_row' | 'remove_row' | 'add_col' | 'remove_col',
  ) => void;
  onDelete: (pageId: string, objectId: string) => void;
}

// Keep keystrokes local to the active input. A burst of typing creates one
// page history entry, without rebuilding the editor and every other cell.
function TableCellInput({ value, onChangeText, ...props }: React.ComponentProps<typeof TextInput>) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const save = pending.current;
    pending.current = null;
    save?.();
  }, []);
  useEffect(() => flush, [flush]);
  const commit = () => {
    flush();
    setDraft(null);
  };
  const editing = draft !== null;
  useEffect(() => {
    if (!editing) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => subscription.remove();
  }, [editing, flush]);
  return (
    <TextInput
      {...props}
      value={draft ?? value}
      onBlur={commit}
      onChangeText={(text) => {
        setDraft(text);
        if (timer.current !== null) clearTimeout(timer.current);
        pending.current = () => onChangeText?.(text);
        timer.current = setTimeout(commit, 250);
      }}
    />
  );
}

export function EditTableModal({
  visible,
  pageId,
  tableObject,
  onClose,
  onUpdateCell,
  onUpdateStructure,
  onDelete,
}: EditTableModalProps) {
  const { palette } = useTheme();
  if (!visible || !tableObject || tableObject.type !== 'table') return null;

  const payload = tableObject.payload as unknown as TableObjectPayload;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
      >
        <View
          style={[
            styles.editCard,
            createSoftShadow(palette, 'lg'),
            { backgroundColor: palette.bgSurface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              Edit Table ({payload.rows}×{payload.cols})
            </Text>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close table editor"
            />
          </View>

          <View style={styles.structBar}>
            <AppButton
              label="+ Row"
              variant="secondary"
              onPress={() => onUpdateStructure(pageId, tableObject.id, 'add_row')}
            />
            <AppButton
              label="- Row"
              variant="secondary"
              disabled={payload.rows <= 2}
              onPress={() => onUpdateStructure(pageId, tableObject.id, 'remove_row')}
            />
            <AppButton
              label="+ Col"
              variant="secondary"
              onPress={() => onUpdateStructure(pageId, tableObject.id, 'add_col')}
            />
            <AppButton
              label="- Col"
              variant="secondary"
              disabled={payload.cols <= 2}
              onPress={() => onUpdateStructure(pageId, tableObject.id, 'remove_col')}
            />
          </View>

          <ScrollView style={styles.cellScroll} contentContainerStyle={styles.cellGridPad}>
            {payload.cells.map((row, rIdx) => (
              <View key={rIdx} style={styles.editRow}>
                {row.map((val, cIdx) => (
                  <TableCellInput
                    key={tableObject.id + '-' + cIdx}
                    value={val}
                    onChangeText={(txt) => onUpdateCell(pageId, tableObject.id, rIdx, cIdx, txt)}
                    placeholder={payload.headerRow && rIdx === 0 ? `Col ${cIdx + 1}` : ''}
                    placeholderTextColor={palette.textMuted}
                    style={[
                      styles.cellInput,
                      {
                        backgroundColor:
                          payload.headerRow && rIdx === 0 ? palette.accentSoft : palette.bgCanvas,
                        borderColor: palette.border,
                        color: palette.textPrimary,
                        fontWeight:
                          payload.headerRow && rIdx === 0
                            ? typography.weight.semibold
                            : typography.weight.regular,
                      },
                    ]}
                  />
                ))}
              </View>
            ))}
          </ScrollView>

          <View style={[styles.footerSpread, { borderTopColor: palette.borderSubtle }]}>
            <AppButton
              label="Delete"
              variant="danger"
              icon={<Trash2 size={16} color={palette.danger} />}
              onPress={() => {
                onDelete(pageId, tableObject.id);
                onClose();
              }}
            />
            <AppButton label="Done" onPress={onClose} />
          </View>
        </View>
      </KeyboardAvoidingView>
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
    maxWidth: 420,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  editCard: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '85%',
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
  tablePreviewBox: {
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.sm,
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  previewGrid: {
    width: '100%',
    borderWidth: 1,
    borderRadius: radii.xs,
    overflow: 'hidden',
  },
  previewRow: {
    flexDirection: 'row',
  },
  previewCell: {
    flex: 1,
    height: 15,
    borderWidth: 0.5,
  },
  previewMeta: {
    fontSize: 11,
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  rowLabel: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepperVal: {
    minWidth: 32,
    textAlign: 'center',
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.sm,
  },
  sectionLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  themeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  themeChip: {
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  themeDot: {
    width: 16,
    height: 16,
    borderRadius: radii.xs,
    borderWidth: 1.5,
  },
  themeChipText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerSpread: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  structBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  cellScroll: {
    maxHeight: 320,
  },
  cellGridPad: {
    padding: spacing.md,
    gap: spacing.xs,
  },
  editRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  cellInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    fontSize: typography.size.caption,
  },
});
