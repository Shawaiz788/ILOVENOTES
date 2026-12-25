/**
 * Adaptive Home Library Screen for "I Love Notes".
 *
 * Responsive behavior powered by `useLayout()`:
 * - Expanded (>840dp): persistent left sidebar + 4–6 column dynamic grid
 * - Medium (600–840dp): collapsible slide-over drawer + 3–4 column grid
 * - Compact (<600dp / Split View): collapsible drawer + 2 column grid + thumb-zone FAB
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  FileUp,
  Folder as FolderIcon,
  FolderPlus,
  Frame,
  Heart,
  LayoutGrid,
  List as ListIcon,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react-native';
import type { Folder, Notebook, SortField } from '../../data/models/types';
import { useKeyboardShortcuts } from '../../native/keyboardShortcuts';
import { AppButton } from '../../ui/components/AppButton';
import { EmptyState } from '../../ui/components/EmptyState';
import { IconButton } from '../../ui/components/IconButton';
import { NotebookCover } from '../../ui/components/NotebookCover';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';
import { importIncomingPdf, pickAndImportPdfAsNotebook } from '../pdf/pdfImporter';
import { drainIncomingPdfs, useIncomingPdfs } from '../pdf/incomingPdfs';
import { CreateFolderModal } from './CreateFolderModal';
import { CreateNotebookModal } from './CreateNotebookModal';
import {
  useLibraryStore,
  type LibrarySection,
  type NotebookCardStyle,
} from './libraryStore';
import { LibrarySidebar } from './LibrarySidebar';
import { NotebookActionSheet } from './NotebookActionSheet';

function formatRelativeDate(epochMs: number): string {
  const diff = Date.now() - epochMs;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(epochMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const SORT_CYCLE: { field: SortField; label: string }[] = [
  { field: 'updatedAt', label: 'Modified' },
  { field: 'createdAt', label: 'Created' },
  { field: 'title', label: 'Name' },
];

const CARD_STYLE_CYCLE: { id: NotebookCardStyle; label: string }[] = [
  { id: 'framed', label: 'Framed' },
  { id: 'page', label: 'Page' },
  { id: 'cover', label: 'Cover' },
];

export function LibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const { palette } = useTheme();
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const {
    isLoading,
    isInitialized,
    folders,
    notebooks,
    trashedNotebooks,
    firstPageByNotebookId,
    firstPageContentByPageId,
    activeSection,
    activeFolderId,
    collapsedFolderIds,
    viewMode,
    cardStyle,
    sortField,
    sortDirection,
    searchQuery,
    hydrate,
    refresh,
    setSection,
    toggleFolderCollapsed,
    setAllFoldersCollapsed,
    setViewMode,
    setCardStyle,
    setSort,
    setSearchQuery,
    createFolder,
    softDeleteFolder,
    createNotebook,
    renameNotebook,
    duplicateNotebook,
    moveNotebook,
    toggleFavorite,
    markNotebookOpened,
    softDeleteNotebook,
    restoreNotebook,
    permanentlyDeleteNotebook,
    emptyTrash,
  } = useLibraryStore();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [foldersStripCollapsed, setFoldersStripCollapsed] = useState(false);
  const [createNbOpen, setCreateNbOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [actionNotebook, setActionNotebook] = useState<Notebook | null>(null);
  const [importingPdf, setImportingPdf] = useState(false);

  const pendingPdf = useIncomingPdfs(queue => queue[0]);
  const hasIncoming = Boolean(pendingPdf);

  useFocusEffect(
    useCallback(() => {
      if (!isInitialized || !hasIncoming || importingPdf) return;
      let lastId: string | undefined;
      void drainIncomingPdfs(
        async ({ uri, name }) => {
          const notebook = await importIncomingPdf(uri, name);
          lastId = notebook.id;
        },
        name => Alert.alert(
          'Could not open PDF',
          `Check that “${name}” is available, readable and not password protected.`,
        ),
      ).then(() => {
        if (!lastId) return;
        void refresh();
        router.push(`/editor/${lastId}`);
      });
    }, [hasIncoming, importingPdf, isInitialized, refresh, router]),
  );

  const handleImportPdf = async () => {
    if (importingPdf) return;
    setImportingPdf(true);
    try {
      const targetFolder = activeSection === 'folder' ? activeFolderId : null;
      const importedNb = await pickAndImportPdfAsNotebook(targetFolder);
      if (importedNb) {
        await refresh();
        router.push(`/editor/${importedNb.id}`);
      }
    } catch (err) {
      Alert.alert(
        'PDF Import Failed',
        err instanceof Error ? err.message : 'Unable to open that PDF file.',
      );
    } finally {
      setImportingPdf(false);
    }
  };

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Refresh first-page previews whenever returning from the Editor
  useFocusEffect(
    useCallback(() => {
      if (useLibraryStore.getState().isInitialized) {
        void refresh();
      }
    }, [refresh]),
  );

  useKeyboardShortcuts({
    onNew: () => setCreateNbOpen(true),
    onSearch: () => searchInputRef.current?.focus(),
  });

  // Folder breadcrumb chain when viewing nested folders
  const folderBreadcrumbs = useMemo(() => {
    if (activeSection !== 'folder' || !activeFolderId) return [];
    const map = new Map(folders.map((f) => [f.id, f]));
    const chain: Folder[] = [];
    let curr = map.get(activeFolderId);
    let guard = 0;
    while (curr && guard < 10) {
      chain.unshift(curr);
      curr = curr.parentId ? map.get(curr.parentId) : undefined;
      guard++;
    }
    return chain;
  }, [activeSection, activeFolderId, folders]);

  const activeFolder =
    activeSection === 'folder' && activeFolderId
      ? folders.find((f) => f.id === activeFolderId) ?? null
      : null;

  // Visible child folders inside current view
  const childFolders = useMemo(() => {
    if (searchQuery.trim()) return [];
    if (activeSection === 'folder') {
      return folders.filter((f) => f.parentId === activeFolderId);
    }
    if (activeSection === 'all') {
      return folders.filter((f) => f.parentId === null);
    }
    return [];
  }, [activeSection, activeFolderId, folders, searchQuery]);

  // Visible & sorted notebooks
  const visibleNotebooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let base: Notebook[];

    if (activeSection === 'trash') {
      base = trashedNotebooks;
    } else if (activeSection === 'favorites') {
      base = notebooks.filter((n) => n.isFavorite);
    } else if (activeSection === 'recents') {
      base = notebooks
        .filter((n) => n.lastOpenedAt !== null)
        .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
    } else if (activeSection === 'folder') {
      base = notebooks.filter((n) => n.folderId === activeFolderId);
    } else {
      base = notebooks;
    }

    if (q) {
      base = base.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    const sorted = base.slice().sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'title') {
        return a.title.localeCompare(b.title) * dir;
      }
      if (sortField === 'createdAt') {
        return (a.createdAt - b.createdAt) * dir;
      }
      return (a.updatedAt - b.updatedAt) * dir;
    });

    return sorted;
  }, [
    activeSection,
    activeFolderId,
    notebooks,
    trashedNotebooks,
    searchQuery,
    sortField,
    sortDirection,
  ]);

  const sectionTitle = useMemo(() => {
    if (activeSection === 'folder' && activeFolder) return activeFolder.name;
    if (activeSection === 'favorites') return 'Favorites';
    if (activeSection === 'recents') return 'Recents';
    if (activeSection === 'trash') return 'Trash';
    return 'All Notes';
  }, [activeSection, activeFolder]);

  const handleOpenNotebook = (notebook: Notebook) => {
    if (activeSection === 'trash') {
      setActionNotebook(notebook);
      return;
    }
    void hapticSelection();
    void markNotebookOpened(notebook.id);
    router.push(`/editor/${notebook.id}`);
  };

  const handleSelectSection = (section: LibrarySection, folderId: string | null = null) => {
    setSection(section, folderId);
    setDrawerOpen(false);
  };

  const handleCycleSort = () => {
    const idx = SORT_CYCLE.findIndex((s) => s.field === sortField);
    const next = SORT_CYCLE[(idx + 1) % SORT_CYCLE.length]!;
    setSort(next.field);
  };

  const handleCycleCardStyle = () => {
    const idx = CARD_STYLE_CYCLE.findIndex((s) => s.id === cardStyle);
    const next = CARD_STYLE_CYCLE[(idx + 1) % CARD_STYLE_CYCLE.length]!;
    setCardStyle(next.id);
  };

  const handleConfirmEmptyTrash = () => {
    Alert.alert(
      'Empty Trash?',
      'All trashed notebooks and folders will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Empty Trash',
          style: 'destructive',
          onPress: () => {
            void emptyTrash();
          },
        },
      ],
    );
  };

  const handleDeleteFolderPrompt = (folder: Folder) => {
    Alert.alert(
      `Move "${folder.name}" to Trash?`,
      'Notebooks inside this folder will also be moved to Trash and kept for 30 days.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move to Trash',
          style: 'destructive',
          onPress: () => {
            void softDeleteFolder(folder.id);
          },
        },
      ],
    );
  };

  const favoritesCount = useMemo(
    () => notebooks.filter((n) => n.isFavorite).length,
    [notebooks],
  );

  const activeSortLabel = SORT_CYCLE.find((s) => s.field === sortField)?.label ?? 'Modified';
  const activeCardStyleLabel =
    CARD_STYLE_CYCLE.find((s) => s.id === cardStyle)?.label ?? 'Framed';
  const CardStyleIcon = cardStyle === 'framed' ? Frame : cardStyle === 'page' ? FileText : BookOpen;
  const numColumns = viewMode === 'list' ? 1 : layout.libraryColumns;

  const sidebarNode = (
    <LibrarySidebar
      activeSection={activeSection}
      activeFolderId={activeFolderId}
      folders={folders}
      notebooks={notebooks}
      collapsedFolderIds={collapsedFolderIds}
      totalNotesCount={notebooks.length}
      favoritesCount={favoritesCount}
      trashCount={trashedNotebooks.length}
      onSelectSection={handleSelectSection}
      onToggleFolderCollapse={toggleFolderCollapsed}
      onSetAllFoldersCollapsed={setAllFoldersCollapsed}
      onOpenNotebook={(nb) => {
        setDrawerOpen(false);
        handleOpenNotebook(nb);
      }}
      onCreateFolder={() => {
        setDrawerOpen(false);
        setCreateFolderOpen(true);
      }}
      onImportPdf={() => {
        setDrawerOpen(false);
        void handleImportPdf();
      }}
      onOpenSettings={() => {
        setDrawerOpen(false);
        router.push('/settings');
      }}
      topInset={insets.top}
      bottomInset={insets.bottom}
    />
  );

  const renderHeaderContent = () => (
    <View style={styles.listHeader}>
      {/* Nested folder breadcrumbs */}
      {folderBreadcrumbs.length > 0 ? (
        <View style={styles.breadcrumbRow}>
          <Pressable
            onPress={() => setSection('all')}
            style={styles.breadcrumbHit}
            accessibilityRole="button"
          >
            <Text style={[styles.breadcrumbText, { color: palette.textSecondary }]}>All Notes</Text>
          </Pressable>
          {folderBreadcrumbs.map((crumb, idx) => {
            const isLast = idx === folderBreadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                <ChevronRight size={14} color={palette.textMuted} />
                <Pressable
                  disabled={isLast}
                  onPress={() => setSection('folder', crumb.id)}
                  style={styles.breadcrumbHit}
                >
                  <Text
                    style={[
                      styles.breadcrumbText,
                      {
                        color: isLast ? palette.textPrimary : palette.textSecondary,
                        fontWeight: isLast ? typography.weight.semibold : typography.weight.regular,
                      },
                    ]}
                  >
                    {crumb.name}
                  </Text>
                </Pressable>
              </React.Fragment>
            );
          })}
        </View>
      ) : null}

      {/* Trash retention banner */}
      {activeSection === 'trash' ? (
        <View
          style={[
            styles.trashBanner,
            { backgroundColor: palette.dangerSoft, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.trashBannerText, { color: palette.textPrimary }]}>
            Items in Trash are permanently removed after 30 days.
          </Text>
          {trashedNotebooks.length > 0 ? (
            <AppButton
              label="Empty Trash"
              variant="danger"
              onPress={handleConfirmEmptyTrash}
            />
          ) : null}
        </View>
      ) : null}

      {/* Folders strip */}
      {childFolders.length > 0 ? (
        <View style={styles.foldersBlock}>
          <View style={styles.subSectionHeader}>
            <Pressable
              onPress={() => {
                void hapticSelection();
                setFoldersStripCollapsed((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityLabel={foldersStripCollapsed ? 'Expand folders' : 'Collapse folders'}
              style={styles.inlineLinkBtn}
            >
              {foldersStripCollapsed ? (
                <ChevronRight size={15} color={palette.textSecondary} />
              ) : (
                <ChevronDown size={15} color={palette.textSecondary} />
              )}
              <Text style={[styles.subSectionTitle, { color: palette.textSecondary }]}>
                FOLDERS ({childFolders.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCreateFolderOpen(true)}
              style={styles.inlineLinkBtn}
              accessibilityRole="button"
            >
              <FolderPlus size={15} color={palette.accent} />
              <Text style={[styles.inlineLinkText, { color: palette.accent }]}>New Folder</Text>
            </Pressable>
          </View>
          {!foldersStripCollapsed ? (
            <View style={styles.folderChipsGrid}>
              {childFolders.map((folder) => {
                const count = notebooks.filter((n) => n.folderId === folder.id).length;
                return (
                  <Pressable
                    key={folder.id}
                    onPress={() => {
                      void hapticSelection();
                      setSection('folder', folder.id);
                    }}
                    onLongPress={() => handleDeleteFolderPrompt(folder)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open folder ${folder.name}`}
                    style={(state) => {
                      const hovered = 'hovered' in state && Boolean(state.hovered);
                      return [
                        styles.folderCard,
                        createSoftShadow(palette, 'sm'),
                        {
                          backgroundColor: hovered ? palette.bgElevated : palette.bgSurface,
                          borderColor: hovered ? palette.accentBorder : palette.borderSubtle,
                          transform: [{ scale: state.pressed ? 0.98 : 1 }],
                        },
                      ];
                    }}
                  >
                    <View
                      style={[
                        styles.folderIconBadge,
                        { backgroundColor: `${folder.color}1F` },
                      ]}
                    >
                      <FolderIcon size={20} color={folder.color} fill={`${folder.color}33`} />
                    </View>
                    <View style={styles.folderCardInfo}>
                      <Text
                        numberOfLines={1}
                        style={[styles.folderCardName, { color: palette.textPrimary }]}
                      >
                        {folder.name}
                      </Text>
                      <Text style={[styles.folderCardMeta, { color: palette.textSecondary }]}>
                        {count} {count === 1 ? 'notebook' : 'notebooks'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {visibleNotebooks.length > 0 ? (
        <Text style={[styles.subSectionTitle, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
          {activeSection === 'trash' ? 'DELETED NOTEBOOKS' : 'NOTEBOOKS'}
        </Text>
      ) : null}
    </View>
  );

  const renderNotebookItem = ({ item }: { item: Notebook }) => {
    const firstPage = firstPageByNotebookId[item.id] ?? null;
    const firstPageContent = firstPage ? firstPageContentByPageId[firstPage.id] ?? null : null;

    if (viewMode === 'list') {
      return (
        <Pressable
          testID={`notebook-item-${item.id}`}
          onPress={() => handleOpenNotebook(item)}
          onLongPress={() => setActionNotebook(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open notebook ${item.title}`}
          style={(state) => {
            const hovered = 'hovered' in state && Boolean(state.hovered);
            return [
              styles.listRow,
              createSoftShadow(palette, 'sm'),
              {
                backgroundColor: hovered ? palette.bgElevated : palette.bgSurface,
                borderColor: hovered ? palette.accentBorder : palette.borderSubtle,
              },
            ];
          }}
        >
          <View style={styles.listThumb}>
            <NotebookCover
              title={item.title}
              coverId={item.coverId}
              cardStyle={cardStyle}
              firstPage={firstPage}
              firstPageContent={firstPageContent}
              defaultBackground={item.defaultPaperBackground}
              defaultTemplateId={item.defaultTemplateId}
              isFavorite={item.isFavorite}
              compact
            />
          </View>
          <View style={styles.listRowBody}>
            <Text numberOfLines={1} style={[styles.nbTitle, { color: palette.textPrimary }]}>
              {item.title}
            </Text>
            <Text style={[styles.nbMeta, { color: palette.textSecondary }]}>
              {item.pageCount ?? 1} {(item.pageCount ?? 1) === 1 ? 'page' : 'pages'} ·{' '}
              {formatRelativeDate(item.updatedAt)}
            </Text>
          </View>
          <IconButton
            icon={<MoreHorizontal size={20} color={palette.textSecondary} />}
            onPress={() => setActionNotebook(item)}
            accessibilityLabel={`More options for ${item.title}`}
          />
        </Pressable>
      );
    }

    return (
      <View style={[styles.gridItemWrap, { flex: 1 / numColumns, paddingHorizontal: layout.gridGap * 0.5 }]}>
        <Pressable
          testID={`notebook-card-${item.id}`}
          onPress={() => handleOpenNotebook(item)}
          onLongPress={() => setActionNotebook(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open notebook ${item.title}`}
          style={({ pressed }) => [
            styles.gridCardPressable,
            { transform: [{ scale: pressed ? 0.97 : 1 }] },
          ]}
        >
          <NotebookCover
            title={item.title}
            coverId={item.coverId}
            cardStyle={cardStyle}
            firstPage={firstPage}
            firstPageContent={firstPageContent}
            defaultBackground={item.defaultPaperBackground}
            defaultTemplateId={item.defaultTemplateId}
            isFavorite={item.isFavorite}
            pageCount={item.pageCount ?? 1}
          />
        </Pressable>
        <View style={styles.gridFooter}>
          <View style={styles.gridFooterText}>
            <Text numberOfLines={1} style={[styles.nbTitle, { color: palette.textPrimary }]}>
              {item.title}
            </Text>
            <Text style={[styles.nbMeta, { color: palette.textSecondary }]}>
              {formatRelativeDate(item.updatedAt)}
            </Text>
          </View>
          <IconButton
            icon={<MoreHorizontal size={18} color={palette.textSecondary} />}
            onPress={() => setActionNotebook(item)}
            accessibilityLabel={`Options for ${item.title}`}
          />
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      {pendingPdf && !importingPdf && (
        <Modal transparent animationType="fade" visible>
          <View style={styles.importOverlay}>
            <View style={[styles.importPanel, { backgroundColor: palette.bgSurface }]}>
              <ActivityIndicator size="large" color={palette.accent} />
              <Text style={{ color: palette.textPrimary, fontWeight: typography.weight.semibold }}>
                Importing PDF…
              </Text>
              <Text numberOfLines={2} style={{ color: palette.textSecondary }}>
                {pendingPdf.name}
              </Text>
            </View>
          </View>
        </Modal>
      )}
      {/* Persistent Sidebar on Expanded Tablets / Desktop (>840dp) */}
      {layout.showPersistentSidebar ? (
        <View style={{ width: layout.sidebarWidth }}>{sidebarNode}</View>
      ) : null}

      {/* Main Content Area */}
      <View
        style={[
          styles.main,
          {
            paddingTop: insets.top,
            paddingRight: insets.right,
            paddingLeft: layout.showPersistentSidebar ? 0 : insets.left,
          },
        ]}
      >
        {/* Top Bar */}
        <View
          style={[
            styles.topBar,
            {
              paddingHorizontal: layout.screenPadding,
              borderBottomColor: palette.borderSubtle,
            },
          ]}
        >
          <View style={styles.topLeft}>
            {!layout.showPersistentSidebar ? (
              <IconButton
                icon={<Menu size={22} color={palette.textPrimary} />}
                onPress={() => setDrawerOpen(true)}
                accessibilityLabel="Open navigation menu"
                style={{ marginRight: spacing.xs }}
              />
            ) : null}
            <Text numberOfLines={1} style={[styles.screenTitle, { color: palette.textPrimary }]}>
              {sectionTitle}
            </Text>
          </View>

          <View style={styles.topActions}>
            <Pressable
              testID="library-card-style-btn"
              onPress={() => {
                void hapticSelection();
                handleCycleCardStyle();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Display style: ${activeCardStyleLabel} (tap to switch)`}
              style={[
                styles.sortPill,
                { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
              ]}
            >
              <CardStyleIcon size={14} color={palette.accent} />
              <Text style={[styles.sortPillText, { color: palette.accent }]}>
                {activeCardStyleLabel}
              </Text>
            </Pressable>
            <IconButton
              icon={
                viewMode === 'grid' ? (
                  <ListIcon size={20} color={palette.textSecondary} />
                ) : (
                  <LayoutGrid size={20} color={palette.textSecondary} />
                )
              }
              onPress={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
              accessibilityLabel={`Switch to ${viewMode === 'grid' ? 'list' : 'grid'} view`}
            />
            <Pressable
              onPress={() => {
                void hapticSelection();
                handleCycleSort();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Sort by ${activeSortLabel}`}
              style={[
                styles.sortPill,
                { backgroundColor: palette.bgSurface, borderColor: palette.border },
              ]}
            >
              <ArrowDownUp size={14} color={palette.textSecondary} />
              {!layout.isCompact ? (
                <Text style={[styles.sortPillText, { color: palette.textPrimary }]}>
                  {activeSortLabel}
                </Text>
              ) : null}
            </Pressable>

            {!layout.isCompact ? (
              <>
                <IconButton
                  icon={<FolderPlus size={20} color={palette.textSecondary} />}
                  onPress={() => setCreateFolderOpen(true)}
                  accessibilityLabel="New folder"
                />
                <AppButton
                  testID="header-import-pdf-btn"
                  label={importingPdf ? 'Importing…' : 'Import PDF'}
                  variant="secondary"
                  loading={importingPdf}
                  onPress={() => {
                    void handleImportPdf();
                  }}
                  icon={<FileUp size={16} color={palette.accent} />}
                />
                <AppButton
                  testID="header-new-notebook-btn"
                  label="New Notebook"
                  onPress={() => setCreateNbOpen(true)}
                  icon={<Plus size={16} color={palette.textOnAccent} />}
                />
              </>
            ) : (
              <IconButton
                icon={<Settings size={20} color={palette.textSecondary} />}
                onPress={() => router.push('/settings')}
                accessibilityLabel="Settings"
              />
            )}
          </View>
        </View>

        {/* Exposed Search Bar (zero extra tap cost per mobile-app-ui-design skill) */}
        <View style={[styles.searchRow, { paddingHorizontal: layout.screenPadding }]}>
          <View
            style={[
              styles.searchInputBox,
              { backgroundColor: palette.bgSurface, borderColor: palette.border },
            ]}
          >
            <Search size={18} color={palette.textMuted} />
            <TextInput
              ref={searchInputRef}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search notebooks..."
              placeholderTextColor={palette.textMuted}
              returnKeyType="search"
              style={[styles.searchInput, { color: palette.textPrimary }]}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => setSearchQuery('')}
                accessibilityLabel="Clear search"
                style={styles.clearBtn}
              >
                <X size={16} color={palette.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Content Grid / List */}
        {isLoading && notebooks.length === 0 ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={palette.accent} />
          </View>
        ) : (
          <FlatList
            key={`nb_list_${viewMode}_${numColumns}`}
            data={visibleNotebooks}
            keyExtractor={(item) => item.id}
            numColumns={numColumns}
            renderItem={renderNotebookItem}
            ListHeaderComponent={renderHeaderContent}
            ListEmptyComponent={
              <EmptyState
                icon={
                  activeSection === 'trash' ? (
                    <Trash2 size={30} color={palette.accent} />
                  ) : activeSection === 'favorites' ? (
                    <Heart size={30} color={palette.accent} />
                  ) : (
                    <BookOpen size={30} color={palette.accent} />
                  )
                }
                title={
                  searchQuery.trim()
                    ? 'No matching notebooks'
                    : activeSection === 'trash'
                      ? 'Trash is spotless'
                      : activeSection === 'favorites'
                        ? 'No favorite notebooks yet'
                        : 'Start your first notebook'
                }
                description={
                  searchQuery.trim()
                    ? `We couldn't find any notebook matching "${searchQuery}".`
                    : activeSection === 'trash'
                      ? 'Deleted notebooks appear here for 30 days before permanent removal.'
                      : activeSection === 'favorites'
                        ? 'Tap the menu on any notebook to heart your favorites for quick access.'
                        : 'Choose a custom stationery cover and paper template, then write with zero lag.'
                }
                actionLabel={
                  activeSection !== 'trash' && !searchQuery.trim()
                    ? 'Create Notebook'
                    : undefined
                }
                actionIcon={<Plus size={16} color={palette.textOnAccent} />}
                onAction={
                  activeSection !== 'trash' && !searchQuery.trim()
                    ? () => setCreateNbOpen(true)
                    : undefined
                }
              />
            }
            contentContainerStyle={[
              styles.listContent,
              {
                paddingHorizontal:
                  viewMode === 'grid'
                    ? layout.screenPadding - layout.gridGap * 0.5
                    : layout.screenPadding,
                paddingBottom: insets.bottom + (layout.isCompact ? 96 : spacing.xxl),
              },
            ]}
            columnWrapperStyle={
              viewMode === 'grid' && numColumns > 1 ? { marginBottom: spacing.lg } : undefined
            }
            showsVerticalScrollIndicator={false}
          />
        )}

        {/* Thumb-Zone Floating Action Buttons on Compact Screens (Phones & Split View) */}
        {layout.isCompact && activeSection !== 'trash' ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.fabCluster,
              {
                bottom: Math.max(insets.bottom, spacing.md) + spacing.md,
                right: spacing.lg,
              },
            ]}
          >
            <Pressable
              testID="fab-import-pdf"
              disabled={importingPdf}
              onPress={() => {
                void hapticSelection();
                void handleImportPdf();
              }}
              accessibilityRole="button"
              accessibilityLabel="Import PDF to annotate"
              style={({ pressed }) => [
                styles.fabSecondary,
                createSoftShadow(palette, 'md'),
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: palette.accentBorder,
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              {importingPdf ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <FileUp size={18} color={palette.accent} />
              )}
              <Text style={[styles.fabSecondaryText, { color: palette.accent }]}>
                {importingPdf ? 'Importing…' : 'PDF'}
              </Text>
            </Pressable>

            <Pressable
              testID="fab-new-notebook"
              onPress={() => {
                void hapticImpact('medium');
                setCreateNbOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Create new notebook"
              style={({ pressed }) => [
                styles.fabInline,
                createSoftShadow(palette, 'accent'),
                {
                  backgroundColor: pressed ? palette.accentPressed : palette.accent,
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              <Plus size={22} color={palette.textOnAccent} strokeWidth={2.4} />
              <Text style={[styles.fabText, { color: palette.textOnAccent }]}>New Note</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Slide-over Sidebar Drawer for Compact & Medium Screens */}
      {!layout.showPersistentSidebar ? (
        <Modal
          visible={drawerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setDrawerOpen(false)}
        >
          <View style={styles.drawerBackdrop}>
            <View style={{ width: layout.sidebarWidth, height: '100%' }}>{sidebarNode}</View>
            <Pressable
              style={[styles.drawerDismiss, { backgroundColor: palette.bgOverlay }]}
              onPress={() => setDrawerOpen(false)}
              accessibilityLabel="Close navigation drawer"
            />
          </View>
        </Modal>
      ) : null}

      {/* Create Notebook Modal */}
      <CreateNotebookModal
        visible={createNbOpen}
        folders={folders}
        defaultFolderId={activeSection === 'folder' ? activeFolderId : null}
        onClose={() => setCreateNbOpen(false)}
        onCreate={async (input) => {
          const nb = await createNotebook(input);
          router.push(`/editor/${nb.id}`);
        }}
      />

      {/* Create Folder Modal */}
      <CreateFolderModal
        visible={createFolderOpen}
        parentFolderName={activeFolder?.name ?? null}
        onClose={() => setCreateFolderOpen(false)}
        onCreate={async (name, color) => {
          await createFolder(name, color, activeSection === 'folder' ? activeFolderId : null);
        }}
      />

      {/* Notebook Context Actions Sheet */}
      <NotebookActionSheet
        notebook={actionNotebook}
        folders={folders}
        isTrashMode={activeSection === 'trash'}
        onClose={() => setActionNotebook(null)}
        onRename={renameNotebook}
        onDuplicate={async (id) => {
          await duplicateNotebook(id);
        }}
        onToggleFavorite={toggleFavorite}
        onMove={moveNotebook}
        onSoftDelete={softDeleteNotebook}
        onRestore={restoreNotebook}
        onDeleteForever={permanentlyDeleteNotebook}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  importOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  importPanel: {
    alignItems: 'center',
    maxWidth: '85%',
    borderRadius: 20,
    gap: spacing.sm,
    padding: spacing.lg,
  },
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  main: {
    flex: 1,
  },
  topBar: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  screenTitle: {
    fontSize: typography.size.display,
    lineHeight: typography.lineHeight.display,
    fontWeight: typography.weight.semibold,
    flexShrink: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sortPill: {
    minHeight: touchTarget.minSize,
    minWidth: touchTarget.minSize,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  sortPillText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  searchRow: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  searchInputBox: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 520,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.size.body,
    marginLeft: spacing.xs,
    paddingVertical: spacing.xs,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingTop: spacing.sm,
    flexGrow: 1,
  },
  listHeader: {
    paddingHorizontal: spacing.xs,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: spacing.md,
    gap: spacing.xxs,
  },
  breadcrumbHit: {
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.xxs,
  },
  breadcrumbText: {
    fontSize: typography.size.caption,
  },
  trashBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg,
  },
  trashBannerText: {
    flex: 1,
    fontSize: typography.size.body,
    minWidth: 200,
  },
  foldersBlock: {
    marginBottom: spacing.lg,
  },
  subSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  subSectionTitle: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.8,
  },
  inlineLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    minHeight: 36,
    paddingHorizontal: spacing.xs,
  },
  inlineLinkText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  folderChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  folderCard: {
    minWidth: 164,
    flexGrow: 1,
    maxWidth: 260,
    minHeight: 60,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  folderIconBadge: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  folderCardInfo: {
    flex: 1,
  },
  folderCardName: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  folderCardMeta: {
    fontSize: typography.size.caption,
    fontVariant: ['tabular-nums'],
  },
  gridItemWrap: {
    marginBottom: spacing.sm,
  },
  gridCardPressable: {
    width: '100%',
  },
  gridFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  gridFooterText: {
    flex: 1,
    marginRight: spacing.xxs,
  },
  nbTitle: {
    fontSize: typography.size.body,
    lineHeight: typography.lineHeight.body,
    fontWeight: typography.weight.semibold,
  },
  nbMeta: {
    fontSize: typography.size.caption,
    lineHeight: typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.sm,
  },
  listThumb: {
    width: 48,
    marginRight: spacing.md,
  },
  listRowBody: {
    flex: 1,
    marginRight: spacing.xs,
  },
  fabCluster: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  fabSecondary: {
    height: 50,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  fabSecondaryText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  fabInline: {
    height: 54,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  fabText: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerDismiss: {
    flex: 1,
  },
});
