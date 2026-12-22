/**
 * Library Zustand store for "I Love Notes".
 * Coordinates folders (nested), notebooks, favorites, recents, trash,
 * sorting, grid/list layout mode, and instant search filtering.
 */

import { create } from 'zustand';
import { notesDb, type CreateNotebookInput } from '../../data/db/database';
import type {
  Folder,
  Notebook,
  PageContent,
  PageMetadata,
  SortDirection,
  SortField,
} from '../../data/models/types';
import { loadPageContent } from '../../data/storage/pageStorage';

export type LibrarySection = 'all' | 'recents' | 'favorites' | 'trash' | 'folder';
export type LibraryViewMode = 'grid' | 'list';
export type NotebookCardStyle = 'framed' | 'page' | 'cover';

const COLLAPSED_FOLDERS_KEY = 'collapsed_folders_v1';
const CARD_STYLE_KEY = 'library_card_style_v1';

interface LibraryState {
  isInitialized: boolean;
  isLoading: boolean;
  folders: Folder[];
  notebooks: Notebook[];
  trashedFolders: Folder[];
  trashedNotebooks: Notebook[];
  firstPageByNotebookId: Record<string, PageMetadata>;
  firstPageContentByPageId: Record<string, PageContent>;

  activeSection: LibrarySection;
  activeFolderId: string | null;
  collapsedFolderIds: Record<string, boolean>;
  viewMode: LibraryViewMode;
  cardStyle: NotebookCardStyle;
  sortField: SortField;
  sortDirection: SortDirection;
  searchQuery: string;

  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;
  setSection: (section: LibrarySection, folderId?: string | null) => void;
  toggleFolderCollapsed: (folderId: string) => void;
  setAllFoldersCollapsed: (collapsed: boolean) => void;
  setViewMode: (mode: LibraryViewMode) => void;
  setCardStyle: (style: NotebookCardStyle) => void;
  setSort: (field: SortField, direction?: SortDirection) => void;
  setSearchQuery: (query: string) => void;

  createFolder: (name: string, color: string, parentId: string | null) => Promise<Folder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  recolorFolder: (id: string, color: string) => Promise<void>;
  softDeleteFolder: (id: string) => Promise<void>;
  restoreFolder: (id: string) => Promise<void>;
  permanentlyDeleteFolder: (id: string) => Promise<void>;

  createNotebook: (input: CreateNotebookInput) => Promise<Notebook>;
  renameNotebook: (id: string, title: string) => Promise<void>;
  duplicateNotebook: (id: string) => Promise<Notebook | null>;
  moveNotebook: (id: string, folderId: string | null) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  markNotebookOpened: (id: string) => Promise<void>;
  softDeleteNotebook: (id: string) => Promise<void>;
  restoreNotebook: (id: string) => Promise<void>;
  permanentlyDeleteNotebook: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  isInitialized: false,
  isLoading: false,
  folders: [],
  notebooks: [],
  trashedFolders: [],
  trashedNotebooks: [],
  firstPageByNotebookId: {},
  firstPageContentByPageId: {},

  activeSection: 'all',
  activeFolderId: null,
  collapsedFolderIds: {},
  viewMode: 'grid',
  cardStyle: 'framed',
  sortField: 'updatedAt',
  sortDirection: 'desc',
  searchQuery: '',

  hydrate: async () => {
    if (get().isInitialized) {
      await get().refresh();
      return;
    }
    set({ isLoading: true });
    try {
      await notesDb.init();
      try {
        const [rawCollapsed, rawCardStyle] = await Promise.all([
          notesDb.getSetting(COLLAPSED_FOLDERS_KEY),
          notesDb.getSetting(CARD_STYLE_KEY),
        ]);
        if (rawCollapsed) {
          const parsed = JSON.parse(rawCollapsed) as Record<string, boolean>;
          if (parsed && typeof parsed === 'object') {
            set({ collapsedFolderIds: parsed });
          }
        }
        if (rawCardStyle === 'framed' || rawCardStyle === 'page' || rawCardStyle === 'cover') {
          set({ cardStyle: rawCardStyle });
        }
      } catch {
        // Ignore corrupt persisted library preferences
      }
      await get().refresh();
      set({ isInitialized: true });
    } finally {
      set({ isLoading: false });
    }
  },

  refresh: async () => {
    const [allFolders, allNotebooks, firstPages] = await Promise.all([
      notesDb.listFolders(true),
      notesDb.listNotebooks(true),
      notesDb.listFirstPages(),
    ]);
    const activeNotebooks = allNotebooks.filter((n) => n.deletedAt === null);
    set({
      folders: allFolders.filter((f) => f.deletedAt === null),
      trashedFolders: allFolders.filter((f) => f.deletedAt !== null),
      notebooks: activeNotebooks,
      trashedNotebooks: allNotebooks.filter((n) => n.deletedAt !== null),
      firstPageByNotebookId: firstPages,
    });

    // Hydrate first-page stroke/object previews asynchronously so library paints immediately
    const existingCache = get().firstPageContentByPageId;
    const pagesToLoad = activeNotebooks
      .map((nb) => firstPages[nb.id])
      .filter((pg): pg is PageMetadata => Boolean(pg))
      .filter((pg) => {
        const cached = existingCache[pg.id];
        return !cached || cached.updatedAt < pg.updatedAt;
      });

    if (pagesToLoad.length > 0) {
      const loadedEntries = await Promise.all(
        pagesToLoad.map(async (pg) => {
          try {
            const content = await loadPageContent(pg.id);
            return [pg.id, content] as const;
          } catch {
            return null;
          }
        }),
      );
      const patch: Record<string, PageContent> = {};
      for (const entry of loadedEntries) {
        if (entry) {
          patch[entry[0]] = entry[1];
        }
      }
      if (Object.keys(patch).length > 0) {
        set((state) => ({
          firstPageContentByPageId: {
            ...state.firstPageContentByPageId,
            ...patch,
          },
        }));
      }
    }
  },

  setSection: (section, folderId = null) =>
    set({
      activeSection: section,
      activeFolderId: section === 'folder' ? folderId : null,
    }),

  toggleFolderCollapsed: (folderId) =>
    set((state) => {
      const next: Record<string, boolean> = {
        ...state.collapsedFolderIds,
        [folderId]: !state.collapsedFolderIds[folderId],
      };
      if (!next[folderId]) {
        delete next[folderId];
      }
      void notesDb.setSetting(COLLAPSED_FOLDERS_KEY, JSON.stringify(next)).catch(() => {});
      return { collapsedFolderIds: next };
    }),

  setAllFoldersCollapsed: (collapsed) =>
    set((state) => {
      const next: Record<string, boolean> = {};
      if (collapsed) {
        for (const f of state.folders) {
          next[f.id] = true;
        }
      }
      void notesDb.setSetting(COLLAPSED_FOLDERS_KEY, JSON.stringify(next)).catch(() => {});
      return { collapsedFolderIds: next };
    }),

  setViewMode: (viewMode) => set({ viewMode }),

  setCardStyle: (cardStyle) => {
    set({ cardStyle });
    void notesDb.setSetting(CARD_STYLE_KEY, cardStyle).catch(() => {});
  },

  setSort: (field, direction) =>
    set((state) => {
      if (direction) {
        return { sortField: field, sortDirection: direction };
      }
      if (state.sortField === field) {
        return { sortDirection: state.sortDirection === 'asc' ? 'desc' : 'asc' };
      }
      return {
        sortField: field,
        sortDirection: field === 'title' ? 'asc' : 'desc',
      };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  createFolder: async (name, color, parentId) => {
    const created = await notesDb.createFolder(name, color, parentId);
    await get().refresh();
    return created;
  },

  renameFolder: async (id, name) => {
    await notesDb.updateFolder(id, { name });
    await get().refresh();
  },

  recolorFolder: async (id, color) => {
    await notesDb.updateFolder(id, { color });
    await get().refresh();
  },

  softDeleteFolder: async (id) => {
    await notesDb.softDeleteFolder(id);
    if (get().activeFolderId === id) {
      set({ activeSection: 'all', activeFolderId: null });
    }
    await get().refresh();
  },

  restoreFolder: async (id) => {
    await notesDb.restoreFolder(id);
    await get().refresh();
  },

  permanentlyDeleteFolder: async (id) => {
    await notesDb.permanentlyDeleteFolder(id);
    await get().refresh();
  },

  createNotebook: async (input) => {
    const { notebook } = await notesDb.createNotebook(input);
    await get().refresh();
    return notebook;
  },

  renameNotebook: async (id, title) => {
    await notesDb.updateNotebook(id, { title });
    await get().refresh();
  },

  duplicateNotebook: async (id) => {
    const copy = await notesDb.duplicateNotebook(id);
    await get().refresh();
    return copy;
  },

  moveNotebook: async (id, folderId) => {
    await notesDb.updateNotebook(id, { folderId });
    await get().refresh();
  },

  toggleFavorite: async (id) => {
    const target = get().notebooks.find((n) => n.id === id);
    if (!target) return;
    await notesDb.updateNotebook(id, { isFavorite: !target.isFavorite });
    await get().refresh();
  },

  markNotebookOpened: async (id) => {
    await notesDb.updateNotebook(id, { lastOpenedAt: Date.now() });
    await get().refresh();
  },

  softDeleteNotebook: async (id) => {
    await notesDb.softDeleteNotebook(id);
    await get().refresh();
  },

  restoreNotebook: async (id) => {
    await notesDb.restoreNotebook(id);
    await get().refresh();
  },

  permanentlyDeleteNotebook: async (id) => {
    await notesDb.permanentlyDeleteNotebook(id);
    await get().refresh();
  },

  emptyTrash: async () => {
    await notesDb.emptyTrash();
    await get().refresh();
  },
}));
