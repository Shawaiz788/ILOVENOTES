/**
 * Adaptive Library Sidebar:
 * - Rendered persistently on expanded (>840dp) tablets and desktops.
 * - Rendered inside a slide-over drawer on compact (<600dp) and medium (600–840dp) screens.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Folder as FolderIcon,
  Plus,
  Heart,
  Settings,
  Trash2,
} from 'lucide-react-native';
import type { Folder, Notebook } from '../../data/models/types';
import { HeartLogo } from '../../ui/components/HeartLogo';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { NOTEBOOK_COVERS, radii, spacing, touchTarget, typography } from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import { libraryPalette } from './libraryAppearance';
import type { LibrarySection } from './libraryStore';

interface LibrarySidebarProps {
  activeSection: LibrarySection;
  activeFolderId: string | null;
  folders: Folder[];
  notebooks: Notebook[];
  collapsedFolderIds: Record<string, boolean>;
  totalNotesCount: number;
  favoritesCount: number;
  trashCount: number;
  onSelectSection: (section: LibrarySection, folderId?: string | null) => void;
  onToggleFolderCollapse: (folderId: string) => void;
  onSetAllFoldersCollapsed: (collapsed: boolean) => void;
  onOpenNotebook: (notebook: Notebook) => void;
  onCreateFolder: () => void;
  onOpenSettings: () => void;
  topInset?: number;
  bottomInset?: number;
}

export function LibrarySidebar({
  activeSection,
  activeFolderId,
  folders,
  notebooks,
  collapsedFolderIds,
  totalNotesCount,
  favoritesCount,
  trashCount,
  onSelectSection,
  onToggleFolderCollapse,
  onSetAllFoldersCollapsed,
  onOpenNotebook,
  onCreateFolder,
  onOpenSettings,
  topInset = 0,
  bottomInset = 0,
}: LibrarySidebarProps) {
  const palette = libraryPalette(useTheme().palette);

  const rootFolders = folders.filter((f) => f.parentId === null);
  const childrenByParent = new Map<string, Folder[]>();
  for (const f of folders) {
    if (f.parentId) {
      const list = childrenByParent.get(f.parentId) ?? [];
      list.push(f);
      childrenByParent.set(f.parentId, list);
    }
  }

  const notebooksByFolder = new Map<string, Notebook[]>();
  for (const nb of notebooks) {
    if (nb.folderId) {
      const list = notebooksByFolder.get(nb.folderId) ?? [];
      list.push(nb);
      notebooksByFolder.set(nb.folderId, list);
    }
  }

  const collapsibleFolderIds = folders
    .filter(
      (f) =>
        (childrenByParent.get(f.id)?.length ?? 0) > 0 ||
        (notebooksByFolder.get(f.id)?.length ?? 0) > 0,
    )
    .map((f) => f.id);
  const hasCollapsibleFolders = collapsibleFolderIds.length > 0;
  const allCollapsibleCollapsed =
    hasCollapsibleFolders && collapsibleFolderIds.every((id) => Boolean(collapsedFolderIds[id]));

  const handleSelect = (section: LibrarySection, folderId: string | null = null) => {
    void hapticSelection();
    onSelectSection(section, folderId);
  };

  const renderFolderTree = (folder: Folder, depth: number) => {
    const isSelected = activeSection === 'folder' && activeFolderId === folder.id;
    const children = childrenByParent.get(folder.id) ?? [];
    const folderNotebooks = notebooksByFolder.get(folder.id) ?? [];
    const hasContent = children.length > 0 || folderNotebooks.length > 0;
    const isCollapsed = Boolean(collapsedFolderIds[folder.id]);
    const itemCount = children.length + folderNotebooks.length;

    return (
      <View key={folder.id}>
        <View
          style={[
            styles.folderTreeRow,
            {
              paddingLeft: Math.min(depth, 3) * 12,
              backgroundColor: isSelected ? palette.bgSubtle : 'transparent',
            },
          ]}
        >
          {hasContent ? (
            <Pressable
              onPress={() => {
                void hapticSelection();
                onToggleFolderCollapse(folder.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${isCollapsed ? 'Expand' : 'Collapse'} folder ${folder.name}`}
              style={({ pressed }) => [
                styles.chevronBtn,
                { backgroundColor: pressed ? palette.bgSubtle : 'transparent' },
              ]}
            >
              {isCollapsed ? (
                <ChevronRight size={16} color={palette.textSecondary} />
              ) : (
                <ChevronDown size={16} color={palette.textSecondary} />
              )}
            </Pressable>
          ) : (
            <View style={styles.chevronSpacer} />
          )}

          <Pressable
            onPress={() => handleSelect('folder', folder.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [styles.folderMainHit, { opacity: pressed ? 0.8 : 1 }]}
          >
            <FolderIcon size={17} color={isSelected ? palette.accent : palette.textSecondary} />
            <Text
              numberOfLines={1}
              style={[
                styles.rowLabel,
                {
                  color: isSelected ? palette.accent : palette.textPrimary,
                  fontWeight: isSelected ? typography.weight.semibold : typography.weight.regular,
                },
              ]}
            >
              {folder.name}
            </Text>
            {itemCount > 0 ? (
              <Text
                style={[
                  styles.countText,
                  { color: isSelected ? palette.accent : palette.textSecondary },
                ]}
              >
                {itemCount}
                {children.length > 0 ? (itemCount === 1 ? ' item' : ' items') : ''}
              </Text>
            ) : null}
          </Pressable>
        </View>

        {hasContent && !isCollapsed ? (
          <View>
            {children.map((child) => renderFolderTree(child, depth + 1))}
            {folderNotebooks.map((nb) => {
              const coverColor = NOTEBOOK_COVERS[nb.coverId]?.primary ?? palette.accent;
              return (
                <Pressable
                  key={nb.id}
                  onPress={() => {
                    void hapticSelection();
                    onOpenNotebook(nb);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open notebook ${nb.title}`}
                  style={({ pressed }) => [
                    styles.folderNotebookRow,
                    {
                      paddingLeft: 38 + Math.min(depth, 3) * 12,
                      backgroundColor: pressed ? palette.bgSubtle : 'transparent',
                    },
                  ]}
                >
                  <View style={[styles.miniCoverDot, { backgroundColor: coverColor }]} />
                  <Text
                    numberOfLines={2}
                    style={[styles.folderNotebookTitle, { color: palette.textSecondary }]}
                  >
                    {nb.title}
                  </Text>
                  {nb.isFavorite ? (
                    <Heart size={11} color={palette.accent} fill={palette.accent} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.bgSidebar,
          paddingTop: topInset + spacing.md,
          paddingBottom: Math.max(bottomInset, spacing.md),
        },
      ]}
    >
      {/* Brand header */}
      <View style={styles.brandRow}>
        <HeartLogo size={33} accentColor={palette.accent} />
        <View style={styles.brandText}>
          <Text style={[styles.brandTitle, { color: palette.textPrimary }]}>I Love Notes</Text>
          <Text style={[styles.brandSubtitle, { color: palette.textSecondary }]}>
            Paper-smooth notebooks
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SidebarRow
          label="All notes"
          active={activeSection === 'all'}
          count={totalNotesCount}
          icon={
            <BookOpen
              size={18}
              color={activeSection === 'all' ? palette.accent : palette.textSecondary}
            />
          }
          onPress={() => handleSelect('all')}
        />
        <SidebarRow
          label="Recents"
          active={activeSection === 'recents'}
          icon={
            <Clock
              size={18}
              color={activeSection === 'recents' ? palette.accent : palette.textSecondary}
            />
          }
          onPress={() => handleSelect('recents')}
        />
        <SidebarRow
          label="Favorites"
          active={activeSection === 'favorites'}
          count={favoritesCount}
          icon={
            <Heart
              size={18}
              color={activeSection === 'favorites' ? palette.accent : palette.textSecondary}
              fill={activeSection === 'favorites' ? palette.accent : 'transparent'}
            />
          }
          onPress={() => handleSelect('favorites')}
        />
        <SidebarRow
          label="Trash"
          active={activeSection === 'trash'}
          count={trashCount > 0 ? trashCount : undefined}
          icon={
            <Trash2
              size={18}
              color={activeSection === 'trash' ? palette.danger : palette.textSecondary}
            />
          }
          onPress={() => handleSelect('trash')}
        />

        {/* Folders section */}
        <View style={styles.foldersHeader}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>Folders</Text>
          <View style={styles.foldersHeaderActions}>
            {hasCollapsibleFolders ? (
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onSetAllFoldersCollapsed(!allCollapsibleCollapsed);
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  allCollapsibleCollapsed ? 'Expand all folders' : 'Collapse all folders'
                }
                style={({ pressed }) => [
                  styles.collapseAllBtn,
                  { backgroundColor: pressed ? palette.bgSubtle : 'transparent' },
                ]}
              >
                {allCollapsibleCollapsed ? (
                  <ChevronsUpDown size={16} color={palette.textSecondary} />
                ) : (
                  <ChevronsDownUp size={16} color={palette.textSecondary} />
                )}
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                void hapticSelection();
                onCreateFolder();
              }}
              accessibilityRole="button"
              accessibilityLabel="Create new folder"
              style={({ pressed }) => [
                styles.addFolderBtn,
                { backgroundColor: pressed ? palette.bgSubtle : 'transparent' },
              ]}
            >
              <Plus size={18} color={palette.textSecondary} />
            </Pressable>
          </View>
        </View>

        {rootFolders.length === 0 ? (
          <Text style={[styles.emptyFoldersText, { color: palette.textMuted }]}>
            No folders yet
          </Text>
        ) : (
          rootFolders.map((folder) => renderFolderTree(folder, 0))
        )}
      </ScrollView>

      {/* Bottom quick actions */}
      <View style={styles.footer}>
        <SidebarRow
          label="Settings"
          active={false}
          icon={<Settings size={18} color={palette.textSecondary} />}
          onPress={() => {
            void hapticSelection();
            onOpenSettings();
          }}
        />
      </View>
    </View>
  );
}

interface SidebarRowProps {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  count?: number;
  indent?: number;
  onPress: () => void;
}

function SidebarRow({ label, icon, active, count, indent = 0, onPress }: SidebarRowProps) {
  const palette = libraryPalette(useTheme().palette);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={(state) => {
        const hovered = 'hovered' in state && Boolean(state.hovered);
        return [
          styles.row,
          {
            paddingLeft: spacing.sm + indent,
            backgroundColor: active
              ? palette.bgSubtle
              : state.pressed || hovered
                ? palette.bgSubtle
                : 'transparent',
          },
        ];
      }}
    >
      <View style={styles.rowLeft}>
        {icon}
        <Text
          numberOfLines={1}
          style={[
            styles.rowLabel,
            {
              color: palette.textPrimary,
              fontWeight: active ? typography.weight.semibold : typography.weight.regular,
            },
          ]}
        >
          {label}
        </Text>
      </View>
      {typeof count === 'number' ? (
        <Text style={[styles.countText, { color: palette.textSecondary }]}>{count}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    marginBottom: 18,
    minHeight: 46,
  },
  brandText: {
    marginLeft: 8,
    flex: 1,
  },
  brandTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: typography.weight.semibold,
  },
  brandSubtitle: {
    fontSize: 11,
    lineHeight: typography.lineHeight.caption,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 10,
    paddingBottom: spacing.lg,
  },
  sectionLabel: {
    fontSize: typography.size.caption,
    lineHeight: typography.lineHeight.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.2,
    paddingHorizontal: 10,
    marginBottom: spacing.xs,
    marginTop: spacing.xs,
  },
  foldersHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: 2,
    paddingRight: spacing.xxs,
  },
  foldersHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  collapseAllBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFolderBtn: {
    width: touchTarget.minSize,
    height: touchTarget.minSize,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTreeRow: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  chevronBtn: {
    width: 32,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronSpacer: {
    width: 12,
  },
  folderMainHit: {
    borderRadius: 12,
    flex: 1,
    minHeight: touchTarget.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 2,
  },
  folderNotebookRow: {
    minHeight: 44,
    borderRadius: radii.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 2,
  },
  miniCoverDot: {
    width: 9,
    height: 12,
    borderRadius: 2.5,
  },
  folderNotebookTitle: {
    fontSize: typography.size.caption + 1,
    flex: 1,
  },
  emptyFoldersText: {
    fontSize: typography.size.caption,
    paddingHorizontal: 10,
    paddingVertical: spacing.xs,
  },
  row: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  rowLabel: {
    fontSize: 14,
    lineHeight: typography.lineHeight.body,
    marginLeft: 9,
    flex: 1,
  },
  countText: {
    fontSize: typography.size.caption,
    marginLeft: 4,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingHorizontal: 10,
    paddingTop: spacing.sm,
  },
});
