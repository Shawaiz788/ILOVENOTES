/**
 * Adaptive Library Sidebar:
 * - Rendered persistently on expanded (>840dp) tablets and desktops.
 * - Rendered inside a slide-over drawer on compact (<600dp) and medium (600–840dp) screens.
 */

import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BookOpen,
  Clock,
  FileUp,
  Folder as FolderIcon,
  FolderPlus,
  Heart,
  Settings,
  Trash2,
} from 'lucide-react-native';
import type { Folder } from '../../data/models/types';
import { HeartLogo } from '../../ui/components/HeartLogo';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { radii, spacing, touchTarget, typography } from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';
import type { LibrarySection } from './libraryStore';

interface LibrarySidebarProps {
  activeSection: LibrarySection;
  activeFolderId: string | null;
  folders: Folder[];
  totalNotesCount: number;
  favoritesCount: number;
  trashCount: number;
  onSelectSection: (section: LibrarySection, folderId?: string | null) => void;
  onCreateFolder: () => void;
  onImportPdf: () => void;
  onOpenSettings: () => void;
  topInset?: number;
  bottomInset?: number;
}

export function LibrarySidebar({
  activeSection,
  activeFolderId,
  folders,
  totalNotesCount,
  favoritesCount,
  trashCount,
  onSelectSection,
  onCreateFolder,
  onImportPdf,
  onOpenSettings,
  topInset = 0,
  bottomInset = 0,
}: LibrarySidebarProps) {
  const { palette } = useTheme();

  const rootFolders = folders.filter((f) => f.parentId === null);
  const childrenByParent = new Map<string, Folder[]>();
  for (const f of folders) {
    if (f.parentId) {
      const list = childrenByParent.get(f.parentId) ?? [];
      list.push(f);
      childrenByParent.set(f.parentId, list);
    }
  }

  const handleSelect = (section: LibrarySection, folderId: string | null = null) => {
    void hapticSelection();
    onSelectSection(section, folderId);
  };

  const renderFolderTree = (folder: Folder, depth: number) => {
    const isSelected = activeSection === 'folder' && activeFolderId === folder.id;
    const children = childrenByParent.get(folder.id) ?? [];

    return (
      <View key={folder.id}>
        <SidebarRow
          label={folder.name}
          active={isSelected}
          indent={depth * spacing.md}
          icon={<FolderIcon size={18} color={folder.color} fill={`${folder.color}28`} />}
          onPress={() => handleSelect('folder', folder.id)}
        />
        {children.map((child) => renderFolderTree(child, depth + 1))}
      </View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.bgSidebar,
          borderRightColor: palette.borderSubtle,
          paddingTop: topInset + spacing.md,
          paddingBottom: Math.max(bottomInset, spacing.md),
        },
      ]}
    >
      {/* Brand header */}
      <View style={styles.brandRow}>
        <HeartLogo size={32} />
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
        <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>LIBRARY</Text>
        <SidebarRow
          label="All Notes"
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
          <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>FOLDERS</Text>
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
            <FolderPlus size={18} color={palette.accent} />
          </Pressable>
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
      <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
        <SidebarRow
          label="Import PDF"
          active={false}
          icon={<FileUp size={18} color={palette.accent} />}
          onPress={() => {
            void hapticSelection();
            onImportPdf();
          }}
        />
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
  const { palette } = useTheme();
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
              ? palette.accentSoft
              : state.pressed || hovered
                ? palette.bgSubtle
                : 'transparent',
            borderColor: active ? palette.accentBorder : 'transparent',
            borderWidth: active ? 1 : 0,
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
              color: active ? palette.accent : palette.textPrimary,
              fontWeight: active ? typography.weight.semibold : typography.weight.regular,
            },
          ]}
        >
          {label}
        </Text>
      </View>
      {typeof count === 'number' ? (
        <Text
          style={[
            styles.countText,
            { color: active ? palette.accent : palette.textSecondary },
          ]}
        >
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    marginBottom: spacing.lg,
  },
  brandText: {
    marginLeft: spacing.sm,
    flex: 1,
  },
  brandTitle: {
    fontSize: typography.size.heading,
    lineHeight: typography.lineHeight.heading,
    fontWeight: typography.weight.semibold,
  },
  brandSubtitle: {
    fontSize: typography.size.caption,
    lineHeight: typography.lineHeight.caption,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.lg,
  },
  sectionLabel: {
    fontSize: typography.size.caption,
    lineHeight: typography.lineHeight.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.8,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.xs,
    marginTop: spacing.xs,
  },
  foldersHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.xxs,
    paddingRight: spacing.xxs,
  },
  addFolderBtn: {
    width: touchTarget.minSize,
    height: touchTarget.minSize,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFoldersText: {
    fontSize: typography.size.caption,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  row: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xxs,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  rowLabel: {
    fontSize: typography.size.body,
    lineHeight: typography.lineHeight.body,
    marginLeft: spacing.sm,
    flex: 1,
  },
  countText: {
    fontSize: typography.size.caption,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
  },
});
