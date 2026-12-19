/**
 * Notebook context action sheet supporting Open, Favorite, Rename, Duplicate,
 * Move to Folder, Soft Delete (Trash), Restore, and Permanent Delete.
 */

import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Copy,
  Edit3,
  FolderInput,
  Heart,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react-native';
import type { Folder, Notebook } from '../../data/models/types';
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
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';

interface NotebookActionSheetProps {
  notebook: Notebook | null;
  folders: Folder[];
  isTrashMode: boolean;
  onClose: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;
  onToggleFavorite: (id: string) => Promise<void>;
  onMove: (id: string, folderId: string | null) => Promise<void>;
  onSoftDelete: (id: string) => Promise<void>;
  onRestore: (id: string) => Promise<void>;
  onDeleteForever: (id: string) => Promise<void>;
}

export function NotebookActionSheet(props: NotebookActionSheetProps) {
  if (!props.notebook) return null;
  return (
    <NotebookActionSheetContent
      key={props.notebook.id}
      {...props}
      notebook={props.notebook}
    />
  );
}

function NotebookActionSheetContent({
  notebook,
  folders,
  isTrashMode,
  onClose,
  onRename,
  onDuplicate,
  onToggleFavorite,
  onMove,
  onSoftDelete,
  onRestore,
  onDeleteForever,
}: Omit<NotebookActionSheetProps, 'notebook'> & { notebook: Notebook }) {
  const { palette } = useTheme();
  const [mode, setMode] = useState<'actions' | 'rename' | 'move'>('actions');
  const [draftTitle, setDraftTitle] = useState(notebook.title);

  const handleConfirmRename = async () => {
    await onRename(notebook.id, draftTitle.trim() || notebook.title);
    onClose();
  };

  return (
    <Modal visible={Boolean(notebook)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            createSoftShadow(palette, 'lg'),
            { backgroundColor: palette.bgSurface, borderColor: palette.border },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <Text numberOfLines={1} style={[styles.title, { color: palette.textPrimary }]}>
              {mode === 'rename'
                ? 'Rename Notebook'
                : mode === 'move'
                  ? 'Move to Folder'
                  : notebook.title}
            </Text>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close actions"
            />
          </View>

          {mode === 'rename' ? (
            <View style={styles.sectionPad}>
              <TextInput
                value={draftTitle}
                onChangeText={setDraftTitle}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleConfirmRename}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.bgCanvas,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                  },
                ]}
              />
              <View style={styles.rowEnd}>
                <AppButton label="Back" variant="ghost" onPress={() => setMode('actions')} />
                <AppButton label="Save Name" onPress={handleConfirmRename} />
              </View>
            </View>
          ) : mode === 'move' ? (
            <View style={styles.sectionPad}>
              <ScrollView style={styles.folderList}>
                <ActionRow
                  label="Library Root (No Folder)"
                  active={notebook.folderId === null}
                  icon={<FolderInput size={18} color={palette.textSecondary} />}
                  onPress={async () => {
                    await onMove(notebook.id, null);
                    onClose();
                  }}
                />
                {folders.map((folder) => (
                  <ActionRow
                    key={folder.id}
                    label={folder.name}
                    active={notebook.folderId === folder.id}
                    icon={<FolderInput size={18} color={folder.color} />}
                    onPress={async () => {
                      await onMove(notebook.id, folder.id);
                      onClose();
                    }}
                  />
                ))}
              </ScrollView>
              <View style={styles.rowEnd}>
                <AppButton label="Back" variant="ghost" onPress={() => setMode('actions')} />
              </View>
            </View>
          ) : isTrashMode ? (
            <View style={styles.listPad}>
              <ActionRow
                label="Restore Notebook"
                icon={<RotateCcw size={18} color={palette.success} />}
                onPress={async () => {
                  await onRestore(notebook.id);
                  onClose();
                }}
              />
              <ActionRow
                label="Delete Permanently"
                destructive
                icon={<Trash2 size={18} color={palette.danger} />}
                onPress={async () => {
                  await onDeleteForever(notebook.id);
                  onClose();
                }}
              />
            </View>
          ) : (
            <View style={styles.listPad}>
              <ActionRow
                label={notebook.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                icon={
                  <Heart
                    size={18}
                    color={palette.accent}
                    fill={notebook.isFavorite ? palette.accent : 'transparent'}
                  />
                }
                onPress={async () => {
                  await onToggleFavorite(notebook.id);
                  onClose();
                }}
              />
              <ActionRow
                label="Rename"
                icon={<Edit3 size={18} color={palette.textSecondary} />}
                onPress={() => setMode('rename')}
              />
              <ActionRow
                label="Duplicate Notebook"
                icon={<Copy size={18} color={palette.textSecondary} />}
                onPress={async () => {
                  await onDuplicate(notebook.id);
                  onClose();
                }}
              />
              <ActionRow
                label="Move to Folder"
                icon={<FolderInput size={18} color={palette.textSecondary} />}
                onPress={() => setMode('move')}
              />
              <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />
              <ActionRow
                label="Move to Trash"
                destructive
                icon={<Trash2 size={18} color={palette.danger} />}
                onPress={async () => {
                  await onSoftDelete(notebook.id);
                  onClose();
                }}
              />
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ActionRow({
  label,
  icon,
  destructive = false,
  active = false,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  destructive?: boolean;
  active?: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  return (
    <Pressable
      onPress={() => {
        if (destructive) {
          void hapticImpact('medium');
        } else {
          void hapticSelection();
        }
        onPress();
      }}
      accessibilityRole="button"
      style={(state) => {
        const hovered = 'hovered' in state && Boolean(state.hovered);
        return [
          styles.actionRow,
          {
            backgroundColor: active
              ? palette.accentSoft
              : state.pressed || hovered
                ? palette.bgSubtle
                : 'transparent',
          },
        ];
      }}
    >
      {icon}
      <Text
        style={[
          styles.actionLabel,
          {
            color: destructive
              ? palette.danger
              : active
                ? palette.accent
                : palette.textPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheet: {
    width: '100%',
    maxWidth: 400,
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
    flex: 1,
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
    marginRight: spacing.sm,
  },
  listPad: {
    padding: spacing.xs,
  },
  sectionPad: {
    padding: spacing.lg,
  },
  folderList: {
    maxHeight: 260,
  },
  actionRow: {
    minHeight: touchTarget.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  actionLabel: {
    fontSize: typography.size.body,
    marginLeft: spacing.sm,
    fontWeight: typography.weight.regular,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
    marginHorizontal: spacing.sm,
  },
  input: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    fontSize: typography.size.body,
    marginBottom: spacing.md,
  },
  rowEnd: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
