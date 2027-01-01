import { LoadingBar, signalStartup, useScreenMounted } from '../../ui/LoadingBar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  Frame,
  Heart,
  LayoutGrid,
  List as ListIcon,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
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
import { spacing, typography } from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';
import { importIncomingPdf, pickAndImportPdfAsNotebook } from '../pdf/pdfImporter';
import { drainIncomingPdfs, useIncomingPdfs } from '../pdf/incomingPdfs';
import { CreateFolderModal } from './CreateFolderModal';
import { CreateNotebookModal } from './CreateNotebookModal';
import { useLibraryStore, type LibrarySection, type NotebookCardStyle } from './libraryStore';
import { libraryMetrics, libraryPalette } from './libraryAppearance';
import { folderLocation } from './folderLocation';
import { LibrarySidebar } from './LibrarySidebar';
import { Meet } from '../meet/Meet';
import { NotebookActionSheet } from './NotebookActionSheet';

function PdfDestination({
  folders,
  choose,
}: {
  folders: Folder[];
  choose: (id: string | null | undefined) => void;
}) {
  const { palette } = useTheme();
  const [id, setId] = useState<string | null>(null);
  const location = useMemo(() => folderLocation(folders, id), [folders, id]);
  const { path, children } = location ?? { path: [], children: [] };
  const current = path[path.length - 1];
  return (
    <View style={{ width: '100%', flexShrink: 1, gap: spacing.sm }}>
      {id !== null && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setId(current?.parentId ?? null)}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 4 }}
        >
          <ChevronLeft size={18} color={palette.accent} />
          <Text numberOfLines={1} style={{ color: palette.accent, flex: 1 }}>
            {path[path.length - 2]?.name ?? 'All notes'}
          </Text>
        </Pressable>
      )}
      <View style={{ borderRadius: 12, padding: 12, backgroundColor: palette.accentSoft, gap: 4 }}>
        <Text style={{ color: palette.textSecondary, fontSize: 13 }}>Save in</Text>
        <Text numberOfLines={3} ellipsizeMode="middle" style={{ color: palette.textPrimary, fontWeight: '600' }}>
          {!location ? 'Folder unavailable' : current ?
            ['All notes', ...path.map((folder) => folder.name)].join('  /  ') : 'All notes (no folder)'}
        </Text>
      </View>
      {children.length > 0 && (
        <>
          <Text style={{ color: palette.textSecondary }}>{current ? 'Subfolders' : 'Folders'}</Text>
          <FlatList
            key={id ?? 'root'}
            style={{ flexGrow: 0, flexShrink: 1 }}
            data={children}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open folder ${item.name}`}
                onPress={() => setId(item.id)}
                style={({ pressed }) => ({
                  minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingHorizontal: 10, borderRadius: 12,
                  backgroundColor: pressed ? palette.accentSoft : 'transparent',
                })}
              >
                <FolderIcon size={18} color={item.color} />
                <Text numberOfLines={2} style={{ color: palette.textPrimary, flex: 1 }}>{item.name}</Text>
                <ChevronRight size={16} color={palette.textSecondary} />
              </Pressable>
            )}
          />
        </>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <AppButton variant="ghost" label="Cancel" onPress={() => choose(undefined)} />
        <AppButton label="Import here" disabled={!location} onPress={() => choose(id)} />
      </View>
    </View>
  );
}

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
  { field: 'updatedAt', label: 'Last modified' },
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
  const theme = useTheme();
  const palette = libraryPalette(theme.palette);
  const metrics = libraryMetrics(layout, insets.left + insets.right);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const createFolderAfterDismiss = useRef(false);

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

  const pendingPdf = useIncomingPdfs((queue) => queue[0]);
  const [focused, setFocused] = useState(false);
  const [openingFile, setOpeningFile] = useState(false);
  const importingRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const chooseDestination = async (folderId: string | null | undefined) => {
    if (importingRef.current || !pendingPdf) return;
    importingRef.current = true;
    setOpeningFile(true);
    let lastId: string | undefined;
    try {
      await drainIncomingPdfs(
        async ({ uri, name }) => {
          if (folderId === undefined) return; // Cancel just this incoming file.
          const notebook = await importIncomingPdf(uri, name, folderId);
          lastId = notebook.id;
        },
        (name) =>
          Alert.alert(
            'Could not open PDF',
            'Check that "' + name + '" is readable and not password protected.',
          ),
        1,
      );
      if (lastId) {
        void refresh();
        if (!useIncomingPdfs.getState().length) router.push(`/editor/${lastId}`);
      }
    } finally {
      importingRef.current = false;
      setOpeningFile(false);
    }
  };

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
      if(Platform.OS==='web'){
        window.alert(err instanceof Error?err.message:'Unable to open that PDF file.');
        return;
      }
      Alert.alert(
        'PDF Import Failed',
        err instanceof Error ? err.message : 'Unable to open that PDF file.',
      );
    } finally {
      setImportingPdf(false);
    }
  };

  useScreenMounted();
  useEffect(() => {
    if (Platform.OS !== 'web') {
      void hydrate();
      return;
    }
    signalStartup('opening');
    void hydrate().catch(() => signalStartup('error'));
  }, [hydrate]);

  useEffect(() => {
    if (isInitialized) signalStartup('ready');
  }, [isInitialized]);

  // Refresh first-page previews whenever returning from the Editor
  useFocusEffect(
    useCallback(() => {
      if (useLibraryStore.getState().isInitialized) {
        void refresh();
      }
    }, [refresh]),
  );

  const clearSearch = () => {
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  useKeyboardShortcuts({
    onNew: () => focused && setCreateNbOpen(true),
    onSearch: () => focused && searchInputRef.current?.focus(),
  });

  const location = useMemo(
    () => folderLocation(folders, activeSection === 'folder' ? activeFolderId : null),
    [folders, activeSection, activeFolderId],
  );
  const folderBreadcrumbs = location?.path ?? [];
  const activeFolder = folderBreadcrumbs[folderBreadcrumbs.length - 1] ?? null;
  const childFolders =
    !searchQuery.trim() && (activeSection === 'folder' || activeSection === 'all')
      ? (location?.children ?? [])
      : [];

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
        (n) => n.title.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q)),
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
    return 'All notes';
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

  const favoritesCount = useMemo(() => notebooks.filter((n) => n.isFavorite).length, [notebooks]);

  const activeSortLabel = SORT_CYCLE.find((s) => s.field === sortField)?.label ?? 'Last modified';
  const activeCardStyleLabel = CARD_STYLE_CYCLE.find((s) => s.id === cardStyle)?.label ?? 'Framed';
  const CardStyleIcon = cardStyle === 'framed' ? Frame : cardStyle === 'page' ? FileText : BookOpen;
  const numColumns = viewMode === 'list' ? 1 : metrics.columns;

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
        // On iOS wait until the drawer modal closes before presenting another modal.
        createFolderAfterDismiss.current = drawerOpen && Platform.OS === 'ios';
        setDrawerOpen(false);
        if (!createFolderAfterDismiss.current) setCreateFolderOpen(true);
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
    <View>
      {/* Nested folder breadcrumbs */}
      {folderBreadcrumbs.length > 0 ? (
        <View style={styles.breadcrumbRow}>
          <Pressable
            onPress={() => setSection('all')}
            style={styles.breadcrumbHit}
            accessibilityRole="button"
          >
            <Text style={[styles.breadcrumbText, { color: palette.textSecondary }]}>All notes</Text>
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
              style={{ borderWidth: 0 }}
              onPress={handleConfirmEmptyTrash}
            />
          ) : null}
        </View>
      ) : null}

      {childFolders.length > 0 && (
        <View style={styles.foldersBlock}>
          {foldersStripCollapsed ? (
            <Pressable
              onPress={() => {
                void hapticSelection();
                setFoldersStripCollapsed(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="Expand folders"
              style={styles.control}
            >
              <ChevronRight size={16} color={palette.textSecondary} />
              <Text style={[styles.controlText, { color: palette.textSecondary }]}>
                Folders ({childFolders.length})
              </Text>
            </Pressable>
          ) : (
            <>
              <View style={styles.folderChipsGrid}>
                {childFolders.map((folder) => {
                  const count = notebooks.filter((n) => n.folderId === folder.id).length;
                  const countLabel = `${count} ${count === 1 ? 'notebook' : 'notebooks'}`;
                  return (
                    <Pressable
                      key={folder.id}
                      onPress={() => {
                        void hapticSelection();
                        setSection('folder', folder.id);
                      }}
                      onLongPress={() => handleDeleteFolderPrompt(folder)}
                      accessibilityRole="button"
                      accessibilityLabel={`Open folder ${folder.name}, ${countLabel}`}
                      style={(state) => [
                        styles.folderCard,
                        {
                          width: metrics.folderWidth,
                          backgroundColor: state.pressed || ('hovered' in state && state.hovered)
                          ? palette.bgSubtle
                          : palette.folder,
                        },
                      ]}
                    >
                      <FolderIcon size={17} color={folder.color} />
                      <Text
                        numberOfLines={1}
                        style={[styles.folderCardName, { color: palette.textPrimary }]}
                      >
                        {folder.name}
                      </Text>
                      <Text style={[styles.folderCardMeta, { color: palette.textSecondary }]}>
                        {countLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <IconButton
                icon={<ChevronDown size={17} color={palette.textSecondary} />}
                onPress={() => setFoldersStripCollapsed(true)}
                accessibilityLabel="Collapse folders"
              />
            </>
          )}
        </View>
      )}
    </View>
  );

  const renderNotebookItem = ({ item }: { item: Notebook }) => {
    const firstPage = firstPageByNotebookId[item.id] ?? null;
    const firstPageContent = firstPage ? (firstPageContentByPageId[firstPage.id] ?? null) : null;

    const pageCount = item.pageCount ?? 1;
    const metadata = [
      firstPage?.pdfSourcePath ? 'PDF' : null,
      `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`,
      formatRelativeDate(item.updatedAt),
    ]
      .filter(Boolean)
      .join(' · ');

    if (viewMode === 'list') {
      return (
        <Pressable
          testID={`notebook-item-${item.id}`}
          onPress={() => handleOpenNotebook(item)}
          onLongPress={() => setActionNotebook(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open notebook ${item.title}`}
          style={(state) => [
            styles.listRow,
            { backgroundColor: state.pressed || ('hovered' in state && state.hovered)
              ? palette.bgSubtle
              : palette.bgSurface },
          ]}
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
            <Text numberOfLines={2} style={[styles.nbTitle, { color: palette.textPrimary }]}>
              {item.title}
            </Text>
            <Text style={[styles.nbMeta, { color: palette.textSecondary }]}>{metadata}</Text>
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
      <View style={[styles.gridItemWrap, { width: metrics.cardWidth }]}>
        <Pressable
          testID={`notebook-card-${item.id}`}
          onPress={() => handleOpenNotebook(item)}
          onLongPress={() => setActionNotebook(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open notebook ${item.title}`}
          style={({ pressed }) => [
            styles.gridCardPressable,
            pressed && !theme.reduceMotion && { transform: [{ scale: 0.98 }] },
            pressed && { opacity: 0.9 },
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
          />
        </Pressable>
        <View style={styles.gridFooter}>
          <Text
            numberOfLines={2}
            style={[styles.nbTitle, styles.gridTitle, { color: palette.textPrimary }]}
          >
            {item.title}
          </Text>
          <Text style={[styles.nbMeta, { color: palette.textSecondary }]}>{metadata}</Text>
          <IconButton
            icon={<MoreHorizontal size={18} color={palette.textSecondary} />}
            onPress={() => setActionNotebook(item)}
            accessibilityLabel={`Options for ${item.title}`}
            style={styles.cardMenu}
          />
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      {pendingPdf && focused && isInitialized && !importingPdf && (
        <Modal
          transparent
          animationType="fade"
          visible
          onRequestClose={() => void chooseDestination(undefined)}
        >
          <View style={styles.importOverlay}>
            <View
              style={[
                styles.importPanel,
                { width: 440, maxHeight: '88%', backgroundColor: palette.bgSurface },
              ]}
            >
              <Text
                style={{
                  color: palette.textPrimary,
                  fontWeight: typography.weight.semibold,
                  fontSize: 18,
                }}
              >
                {openingFile ? 'Importing PDF' : 'Import PDF'}
              </Text>
              <Text numberOfLines={2} style={{ color: palette.textSecondary }}>
                {pendingPdf.name}
              </Text>
              {openingFile ? (
                <ActivityIndicator color={palette.accent} />
              ) : (
                <PdfDestination key={pendingPdf.uri} folders={folders} choose={chooseDestination} />
              )}
            </View>
          </View>
        </Modal>
      )}
      {/* Persistent Sidebar on Expanded Tablets / Desktop (>840dp) */}
      {layout.showPersistentSidebar ? (
        <View
          style={{
            width: metrics.sidebarWidth + insets.left,
            paddingLeft: insets.left,
            backgroundColor: palette.bgSidebar,
          }}
        >
          {sidebarNode}
        </View>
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
        <View
          style={[
            styles.header,
            { paddingHorizontal: metrics.padding },
            layout.isCompactHeight && styles.shortHeader,
          ]}
        >
          <View style={[styles.topBar, metrics.stackActions && styles.stacked]}>
            <View style={styles.topLeft}>
              {!layout.showPersistentSidebar && (
                <IconButton
                  icon={<Menu size={22} color={palette.textPrimary} />}
                  onPress={() => setDrawerOpen(true)}
                  accessibilityLabel="Open navigation menu"
                  style={styles.menuButton}
                />
              )}
              <Text
                numberOfLines={1}
                accessibilityRole="header"
                style={[styles.screenTitle, { color: palette.textPrimary }]}
              >
                {sectionTitle}
              </Text>
            </View>
            <View style={styles.topActions}>
              <AppButton
                testID={layout.isCompact ? 'fab-import-pdf' : 'header-import-pdf-btn'}
                label={importingPdf ? 'Importing…' : 'Import PDF'}
                variant="ghost"
                loading={importingPdf}
                onPress={() => {
                  void handleImportPdf();
                }}
                style={[
                  styles.action,
                  { backgroundColor: palette.control },
                  metrics.stackActions && styles.grow,
                ]}
              />
              <Pressable
                testID={layout.isCompact ? 'fab-new-notebook' : 'header-new-notebook-btn'}
                onPress={() => {
                  void hapticImpact('medium');
                  setCreateNbOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Create new notebook"
                style={(state) => [
                  styles.action,
                  styles.newNotebook,
                  metrics.stackActions && styles.grow,
                  {
                    backgroundColor: 'hovered' in state && state.hovered ? palette.accentPressed : palette.accent,
                    opacity: state.pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Plus size={16} color={palette.textOnAccent} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.actionLabel, { color: palette.textOnAccent }]}
                >
                  New notebook
                </Text>
              </Pressable>
            </View>
          </View>

          <Meet />

          <View style={[styles.tools, metrics.stackSearch && styles.stacked]}>
            <View
              testID="library-search"
              style={[
                styles.searchInputBox,
                !metrics.stackSearch && styles.grow,
                { backgroundColor: palette.control },
              ]}
            >
              <Search size={17} color={palette.textSecondary} />
              <TextInput
                ref={searchInputRef}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search notebooks"
                accessibilityLabel="Search notebooks"
                placeholderTextColor={palette.textSecondary}
                onKeyPress={({ nativeEvent }) => {
                  if (nativeEvent.key !== 'Escape') return;
                  if (searchQuery) clearSearch();
                  else searchInputRef.current?.blur();
                }}
                returnKeyType="search"
                underlineColorAndroid="transparent"
                style={[styles.searchInput, { color: palette.textPrimary }]}
              />
              {searchQuery.length > 0 && (
                <IconButton
                  icon={<X size={16} color={palette.textSecondary} />}
                  onPress={clearSearch}
                  accessibilityLabel="Clear search"
                />
              )}
            </View>
            <View style={[styles.controls, metrics.stackSearch && styles.spread]}>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  handleCycleSort();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Sort by ${activeSortLabel}`}
                style={({ pressed }) => [
                  styles.control,
                  styles.sort,
                  metrics.narrow && styles.narrowSort,
                  pressed && { backgroundColor: palette.control },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.controlText, { color: palette.textPrimary }]}
                >
                  {metrics.narrow && sortField === 'updatedAt' ? 'Modified' : activeSortLabel}
                </Text>
                {sortDirection === 'asc' ? (
                  <ChevronUp size={14} color={palette.textSecondary} />
                ) : (
                  <ChevronDown size={14} color={palette.textSecondary} />
                )}
              </Pressable>
              <Pressable
                testID="library-card-style-btn"
                onPress={() => {
                  void hapticSelection();
                  handleCycleCardStyle();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Display style: ${activeCardStyleLabel} (tap to switch)`}
                style={({ pressed }) => [
                  styles.control,
                  styles.preview,
                  { backgroundColor: palette.accentSoft, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <CardStyleIcon size={16} color={palette.accent} />
                <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.controlText, { color: palette.accent }]}>
                  {activeCardStyleLabel}
                </Text>
              </Pressable>
              <View style={[styles.segments, { backgroundColor: palette.control }]}>
                {(['grid', 'list'] as const).map((mode) => {
                  const selected = mode === viewMode;
                  const Icon = mode === 'grid' ? LayoutGrid : ListIcon;
                  return (
                    <IconButton
                      key={mode}
                      active={selected}
                      accessibilityLabel={`Switch to ${mode} view`}
                      icon={
                        <Icon
                          size={17}
                          color={selected ? palette.textPrimary : palette.textSecondary}
                        />
                      }
                      onPress={() => setViewMode(mode)}
                      style={{
                        borderWidth: 0,
                        backgroundColor: selected ? palette.selected : 'transparent',
                      }}
                    />
                  );
                })}
              </View>
            </View>
          </View>
        </View>

        {/* Content Grid / List */}
        {isLoading && notebooks.length === 0 ? (
          <View style={styles.loadingWrap}>
            <LoadingBar label="Opening your library…" />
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
                  searchQuery.trim() ? (
                    <Search size={30} color={palette.accent} />
                  ) : activeSection === 'trash' ? (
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
                        : activeSection === 'folder'
                          ? 'No notebooks in this folder'
                          : activeSection === 'recents'
                            ? 'No recent notebooks'
                            : 'Start your first notebook'
                }
                description={
                  searchQuery.trim()
                    ? 'Try a different title or tag.'
                    : activeSection === 'trash'
                      ? 'Deleted notebooks appear here for 30 days before permanent removal.'
                      : activeSection === 'favorites'
                        ? 'Tap the menu on any notebook to heart your favorites for quick access.'
                        : activeSection === 'folder'
                          ? 'Create a notebook here or move one from your library.'
                          : activeSection === 'recents'
                            ? 'Notebooks you open will appear here.'
                            : 'Choose a cover and paper, then start writing.'
                }
                actionLabel={searchQuery.trim() ? 'Clear filter' : undefined}
                onAction={clearSearch}
              />
            }
            contentContainerStyle={[
              styles.listContent,
              {
                paddingHorizontal: metrics.padding,
                paddingBottom: insets.bottom + spacing.xxl,
              },
            ]}
            columnWrapperStyle={
              viewMode === 'grid' && numColumns > 1 ? { columnGap: metrics.gap } : undefined
            }
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>

      {/* Slide-over Sidebar Drawer for Compact & Medium Screens */}
      {!layout.showPersistentSidebar ? (
        <Modal
          visible={drawerOpen}
          onDismiss={() => {
            if (createFolderAfterDismiss.current) {
              createFolderAfterDismiss.current = false;
              setCreateFolderOpen(true);
            }
          }}
          transparent
          animationType="fade"
          onRequestClose={() => setDrawerOpen(false)}
        >
          <View style={styles.drawerBackdrop}>
            <View
              style={{
                width: metrics.sidebarWidth,
                paddingLeft: insets.left,
                backgroundColor: palette.bgSidebar,
                height: '100%',
              }}
            >
              {sidebarNode}
            </View>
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
  header: {
    paddingTop: 22,
    paddingBottom: 20,
    gap: 18,
  },
  shortHeader: {
    paddingTop: 4,
    paddingBottom: 8,
    gap: 6,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minHeight: 44,
  },
  menuButton: { marginLeft: -10, marginRight: 4 },
  screenTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  action: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  newNotebook: {
    flexDirection: 'row',
    gap: 5,
  },
  actionLabel: {
    fontWeight: '600',
    fontSize: 14,
    flexShrink: 1,
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  },
  grow: { flex: 1 },
  spread: { justifyContent: 'space-between' },
  searchInputBox: {
    minHeight: 44,
    borderRadius: 12,
    paddingLeft: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  searchInput: {
    minHeight: 44,
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
    paddingRight: 8,
    borderRadius: 12,
  },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  control: {
    minHeight: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sort: { width: 128, paddingHorizontal: 5, flexShrink: 1, minWidth: 44 },
  narrowSort: { width: 96 },
  preview: { width: 98, paddingHorizontal: 10 },
  controlText: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  segments: { flexDirection: 'row', borderRadius: 12 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { flexGrow: 1, paddingTop: 2 },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: 8,
    gap: 4,
  },
  breadcrumbHit: { minHeight: 44, borderRadius: 12, justifyContent: 'center', maxWidth: '100%' },
  breadcrumbText: { fontSize: 14 },
  trashBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    marginBottom: 20,
  },
  trashBannerText: { flex: 1, fontSize: 14, minWidth: 180 },
  foldersBlock: {
    marginBottom: 24,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  folderChipsGrid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  folderCard: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  folderCardName: { flex: 1, fontSize: 13, fontWeight: '500' },
  folderCardMeta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  gridItemWrap: { marginBottom: 24 },
  gridCardPressable: { width: '100%', borderRadius: 12, overflow: 'hidden' },
  gridFooter: { marginTop: 9, minHeight: 44 },
  gridTitle: { paddingRight: 30 },
  cardMenu: { position: 'absolute', top: -9, right: -8 },
  nbTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  nbMeta: { marginTop: 3, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  listThumb: { width: 48, marginRight: 14, overflow: 'hidden', borderRadius: 6 },
  listRowBody: { flex: 1, marginRight: 4 },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerDismiss: {
    flex: 1,
  },
});
