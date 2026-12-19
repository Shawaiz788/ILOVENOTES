/**
 * Create Notebook modal with live stationery cover preview, cover palette
 * swatches, paper template / size / color selectors, and folder assignment.
 */

import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Sparkles, X } from 'lucide-react-native';
import {
  PAPER_SIZES,
  PAPER_TEMPLATES,
  type CoverStyleId,
  type Folder,
  type PaperBackgroundId,
  type PaperSizeId,
  type PaperTemplateId,
} from '../../data/models/types';
import type { CreateNotebookInput } from '../../data/db/database';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { NotebookCover } from '../../ui/components/NotebookCover';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  NOTEBOOK_COVERS,
  PAPER_PALETTES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import { useSettingsStore } from '../settings/settingsStore';

interface CreateNotebookModalProps {
  visible: boolean;
  folders: Folder[];
  defaultFolderId: string | null;
  onClose: () => void;
  onCreate: (input: CreateNotebookInput) => Promise<void>;
}

const COVER_KEYS = Object.keys(NOTEBOOK_COVERS) as CoverStyleId[];
const PAPER_BG_KEYS: PaperBackgroundId[] = ['cream', 'white', 'dark'];
const PAPER_SIZE_KEYS: PaperSizeId[] = ['a4', 'letter', 'a5'];

export function CreateNotebookModal(props: CreateNotebookModalProps) {
  if (!props.visible) return null;
  return <CreateNotebookModalContent {...props} />;
}

function CreateNotebookModalContent({
  visible,
  folders,
  defaultFolderId,
  onClose,
  onCreate,
}: CreateNotebookModalProps) {
  const { palette } = useTheme();
  const defaults = useSettingsStore();

  const [title, setTitle] = useState('');
  const [coverId, setCoverId] = useState<CoverStyleId>('rose_quartz');
  const [paperSize, setPaperSize] = useState<PaperSizeId>(defaults.defaultPaperSize);
  const [templateId, setTemplateId] = useState<PaperTemplateId>(defaults.defaultTemplateId);
  const [paperBg, setPaperBg] = useState<PaperBackgroundId>(defaults.defaultPaperBackground);
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim() || 'Untitled Notebook',
        coverId,
        folderId,
        paperSize,
        defaultTemplateId: templateId,
        defaultPaperBackground: paperBg,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
      >
        <View
          style={[
            styles.card,
            createSoftShadow(palette, 'lg'),
            {
              backgroundColor: palette.bgSurface,
              borderColor: palette.border,
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>New Notebook</Text>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close new notebook dialog"
            />
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Live tactile preview + title */}
            <View style={styles.previewRow}>
              <View style={styles.previewCover}>
                <NotebookCover
                  title={title.trim() || 'My Notes'}
                  coverId={coverId}
                  pageCount={1}
                  compact
                />
              </View>
              <View style={styles.titleInputWrap}>
                <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>Title</Text>
                <TextInput
                  testID="new-notebook-title-input"
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Biology Lectures, Daily Journal"
                  placeholderTextColor={palette.textMuted}
                  autoFocus={Platform.OS !== 'web'}
                  returnKeyType="done"
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.bgCanvas,
                      borderColor: palette.border,
                      color: palette.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Cover swatches */}
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>Cover</Text>
            <View style={styles.swatchRow}>
              {COVER_KEYS.map((key) => {
                const theme = NOTEBOOK_COVERS[key];
                const selected = key === coverId;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      void hapticSelection();
                      setCoverId(key);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${theme.label} cover`}
                    accessibilityState={{ selected }}
                    style={[
                      styles.coverSwatch,
                      {
                        backgroundColor: theme.primary,
                        borderColor: selected ? palette.textPrimary : 'transparent',
                      },
                    ]}
                  >
                    {selected ? <Check size={16} color="#FFFFFF" strokeWidth={2.5} /> : null}
                  </Pressable>
                );
              })}
            </View>

            {/* Paper Template */}
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>
              Paper Template
            </Text>
            <View style={styles.chipGrid}>
              {PAPER_TEMPLATES.map((tpl) => {
                const active = tpl.id === templateId;
                return (
                  <Pressable
                    key={tpl.id}
                    onPress={() => {
                      void hapticSelection();
                      setTemplateId(tpl.id);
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

            {/* Paper Color */}
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>Paper Tone</Text>
            <View style={styles.chipGrid}>
              {PAPER_BG_KEYS.map((bgId) => {
                const bg = PAPER_PALETTES[bgId];
                const active = bgId === paperBg;
                return (
                  <Pressable
                    key={bgId}
                    onPress={() => {
                      void hapticSelection();
                      setPaperBg(bgId);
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
                        styles.paperDot,
                        { backgroundColor: bg.fill, borderColor: palette.border },
                      ]}
                    />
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
                      {bg.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Paper Size */}
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>Page Size</Text>
            <View style={styles.chipGrid}>
              {PAPER_SIZE_KEYS.map((sizeKey) => {
                const spec = PAPER_SIZES[sizeKey];
                const active = sizeKey === paperSize;
                return (
                  <Pressable
                    key={sizeKey}
                    onPress={() => {
                      void hapticSelection();
                      setPaperSize(sizeKey);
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
                      {spec.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Folder assignment */}
            {folders.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>Folder</Text>
                <View style={styles.chipGrid}>
                  <Pressable
                    onPress={() => {
                      void hapticSelection();
                      setFolderId(null);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: folderId === null ? palette.accentSoft : palette.bgCanvas,
                        borderColor: folderId === null ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: folderId === null ? palette.accent : palette.textPrimary,
                        },
                      ]}
                    >
                      No Folder
                    </Text>
                  </Pressable>
                  {folders.map((f) => {
                    const active = folderId === f.id;
                    return (
                      <Pressable
                        key={f.id}
                        onPress={() => {
                          void hapticSelection();
                          setFolderId(f.id);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                            borderColor: active ? palette.accent : palette.border,
                          },
                        ]}
                      >
                        <View style={[styles.folderDot, { backgroundColor: f.color }]} />
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? palette.accent : palette.textPrimary },
                          ]}
                        >
                          {f.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </ScrollView>

          {/* Footer CTA */}
          <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
            <AppButton label="Cancel" variant="ghost" onPress={onClose} />
            <AppButton
              testID="confirm-create-notebook"
              label="Create Notebook"
              loading={submitting}
              onPress={handleSubmit}
              icon={<Sparkles size={16} color={palette.textOnAccent} />}
            />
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
    maxWidth: 540,
    maxHeight: '90%',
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
  headerTitle: {
    fontSize: typography.size.heading,
    lineHeight: typography.lineHeight.heading,
    fontWeight: typography.weight.semibold,
  },
  body: {
    padding: spacing.lg,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  previewCover: {
    width: 80,
    marginRight: spacing.md,
  },
  titleInputWrap: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    marginBottom: spacing.xxs,
  },
  input: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    fontSize: typography.size.body,
  },
  sectionLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  coverSwatch: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipGrid: {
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
  paperDot: {
    width: 14,
    height: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginRight: spacing.xs,
  },
  folderDot: {
    width: 10,
    height: 10,
    borderRadius: radii.pill,
    marginRight: spacing.xs,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
