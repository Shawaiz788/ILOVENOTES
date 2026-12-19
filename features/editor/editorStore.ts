/**
 * Editor Zustand store for "I Love Notes".
 * Manages active drawing tool, per-tool ink settings, favorite pen presets,
 * page list, lazy-loaded page strokes, per-page HistoryManager stacks, and
 * debounced + crash-safe atomic autosave.
 */

import { create } from 'zustand';
import { notesDb } from '../../data/db/database';
import { createId } from '../../data/models/id';
import type {
  FavoritePenPreset,
  Notebook,
  PageContent,
  PageMetadata,
  PaperBackgroundId,
  PaperTemplateId,
  PenToolType,
  Stroke,
  ToolType,
} from '../../data/models/types';
import { loadPageContent, savePageContentAtomic } from '../../data/storage/pageStorage';
import { HistoryManager } from '../../engine/history/HistoryManager';
import { HIGHLIGHTER_SWATCHES, PEN_COLOR_SWATCHES } from '../../ui/theme/tokens';

export type SaveStatus = 'saved' | 'saving' | 'dirty';

interface ToolInkSetting {
  color: string;
  width: number;
}

const DEFAULT_TOOL_SETTINGS: Record<PenToolType, ToolInkSetting> = {
  fountain: { color: PEN_COLOR_SWATCHES[0], width: 3.2 },
  ballpoint: { color: PEN_COLOR_SWATCHES[1], width: 2.6 },
  brush: { color: PEN_COLOR_SWATCHES[2], width: 6.5 },
  pencil: { color: '#3F434D', width: 2.4 },
  highlighter: { color: HIGHLIGHTER_SWATCHES[0], width: 22 },
};

const DEFAULT_FAVORITE_PENS: FavoritePenPreset[] = [
  { id: 'fav_black', label: 'Ink Black', tool: 'fountain', color: '#1A1B20', width: 3.0 },
  { id: 'fav_rose', label: 'Heart Rose', tool: 'fountain', color: '#E2556E', width: 3.5 },
  { id: 'fav_blue', label: 'Study Blue', tool: 'ballpoint', color: '#2D4B8E', width: 2.6 },
  { id: 'fav_yellow', label: 'Sunny Glow', tool: 'highlighter', color: '#FFE26A', width: 22 },
];

// Keep per-page HistoryManagers & autosave timers outside Zustand serialization
const historyByPage = new Map<string, HistoryManager>();
const dirtyPageIds = new Set<string>();
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function getHistory(pageId: string): HistoryManager {
  let mgr = historyByPage.get(pageId);
  if (!mgr) {
    mgr = new HistoryManager(150);
    historyByPage.set(pageId, mgr);
  }
  return mgr;
}

interface EditorState {
  notebook: Notebook | null;
  pages: PageMetadata[];
  currentPageIndex: number;
  strokesByPageId: Record<string, Stroke[]>;
  loadedPageIds: Record<string, boolean>;
  isLoadingNotebook: boolean;
  saveStatus: SaveStatus;
  zoomPercent: number;

  // Tool state
  activeTool: ToolType;
  lastPenTool: PenToolType;
  toolSettings: Record<PenToolType, ToolInkSetting>;
  recentColors: string[];
  favoritePens: FavoritePenPreset[];
  eraserRadius: number;
  eraserHighlighterOnly: boolean;

  // History flags for reactive UI buttons
  canUndo: boolean;
  canRedo: boolean;

  // Actions
  openNotebook: (notebookId: string) => Promise<void>;
  closeEditor: () => Promise<void>;
  selectPage: (index: number) => Promise<void>;
  setActiveTool: (tool: ToolType) => void;
  setActiveColor: (color: string) => void;
  setActiveWidth: (width: number) => void;
  setEraserRadius: (radius: number) => void;
  setEraserHighlighterOnly: (only: boolean) => void;
  applyFavoritePen: (preset: FavoritePenPreset) => void;
  saveCurrentAsFavoritePen: () => void;
  setZoomPercent: (percent: number) => void;

  commitStroke: (stroke: Stroke) => void;
  previewErase: (nextStrokes: Stroke[]) => void;
  commitEraseBatch: (before: Stroke[], after: Stroke[]) => void;
  undo: () => void;
  redo: () => void;
  clearCurrentPage: () => void;

  addPageAfterCurrent: () => Promise<void>;
  duplicateCurrentPage: () => Promise<void>;
  deletePage: (pageId: string) => Promise<void>;
  movePage: (fromIndex: number, toIndex: number) => Promise<void>;
  rotateCurrentPage: () => Promise<void>;
  updateCurrentPagePaper: (patch: {
    templateId?: PaperTemplateId;
    background?: PaperBackgroundId;
  }) => Promise<void>;

  flushSaveNow: () => Promise<void>;
  loadAllPagesForExport: () => Promise<Record<string, PageContent>>;
}

function getActivePenKey(tool: ToolType, fallback: PenToolType): PenToolType {
  if (
    tool === 'fountain' ||
    tool === 'ballpoint' ||
    tool === 'brush' ||
    tool === 'pencil' ||
    tool === 'highlighter'
  ) {
    return tool;
  }
  return fallback;
}

export const useEditorStore = create<EditorState>((set, get) => {
  const scheduleAutosave = (pageId: string) => {
    dirtyPageIds.add(pageId);
    set({ saveStatus: 'dirty' });

    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
    }
    autosaveTimer = setTimeout(() => {
      void get().flushSaveNow();
    }, 600);
  };

  const syncHistoryFlags = (pageId: string | undefined) => {
    if (!pageId) {
      set({ canUndo: false, canRedo: false });
      return;
    }
    const mgr = getHistory(pageId);
    set({ canUndo: mgr.canUndo, canRedo: mgr.canRedo });
  };

  return {
    notebook: null,
    pages: [],
    currentPageIndex: 0,
    strokesByPageId: {},
    loadedPageIds: {},
    isLoadingNotebook: false,
    saveStatus: 'saved',
    zoomPercent: 100,

    activeTool: 'fountain',
    lastPenTool: 'fountain',
    toolSettings: { ...DEFAULT_TOOL_SETTINGS },
    recentColors: [
      PEN_COLOR_SWATCHES[0],
      PEN_COLOR_SWATCHES[1],
      PEN_COLOR_SWATCHES[2],
      PEN_COLOR_SWATCHES[3],
    ],
    favoritePens: DEFAULT_FAVORITE_PENS,
    eraserRadius: 18,
    eraserHighlighterOnly: false,

    canUndo: false,
    canRedo: false,

    openNotebook: async (notebookId) => {
      await get().flushSaveNow();
      set({
        isLoadingNotebook: true,
        notebook: null,
        pages: [],
        currentPageIndex: 0,
        strokesByPageId: {},
        loadedPageIds: {},
        canUndo: false,
        canRedo: false,
        zoomPercent: 100,
      });

      try {
        await notesDb.init();
        const nb = await notesDb.getNotebook(notebookId);
        if (!nb) {
          set({ isLoadingNotebook: false });
          return;
        }
        let pages = await notesDb.listPages(notebookId);
        if (pages.length === 0) {
          const created = await notesDb.addPage(notebookId);
          pages = [created];
        }

        const firstPage = pages[0]!;
        const content = await loadPageContent(firstPage.id);

        set({
          notebook: nb,
          pages,
          currentPageIndex: 0,
          strokesByPageId: { [firstPage.id]: content.strokes },
          loadedPageIds: { [firstPage.id]: true },
          isLoadingNotebook: false,
          saveStatus: 'saved',
        });
        syncHistoryFlags(firstPage.id);
      } catch {
        set({ isLoadingNotebook: false });
      }
    },

    closeEditor: async () => {
      await get().flushSaveNow();
      historyByPage.clear();
    },

    selectPage: async (index) => {
      const { pages, loadedPageIds } = get();
      if (index < 0 || index >= pages.length) return;

      await get().flushSaveNow();
      const target = pages[index]!;
      set({ currentPageIndex: index, zoomPercent: 100 });

      if (!loadedPageIds[target.id]) {
        const content = await loadPageContent(target.id);
        set((state) => ({
          strokesByPageId: { ...state.strokesByPageId, [target.id]: content.strokes },
          loadedPageIds: { ...state.loadedPageIds, [target.id]: true },
        }));
      }
      syncHistoryFlags(target.id);
    },

    setActiveTool: (tool) =>
      set((state) => ({
        activeTool: tool,
        lastPenTool: getActivePenKey(tool, state.lastPenTool),
      })),

    setActiveColor: (color) =>
      set((state) => {
        const key = getActivePenKey(state.activeTool, state.lastPenTool);
        const recent = [color, ...state.recentColors.filter((c) => c !== color)].slice(0, 6);
        return {
          toolSettings: {
            ...state.toolSettings,
            [key]: { ...state.toolSettings[key], color },
          },
          recentColors: recent,
        };
      }),

    setActiveWidth: (width) =>
      set((state) => {
        const key = getActivePenKey(state.activeTool, state.lastPenTool);
        return {
          toolSettings: {
            ...state.toolSettings,
            [key]: { ...state.toolSettings[key], width },
          },
        };
      }),

    setEraserRadius: (eraserRadius) => set({ eraserRadius }),
    setEraserHighlighterOnly: (eraserHighlighterOnly) => set({ eraserHighlighterOnly }),

    applyFavoritePen: (preset) =>
      set((state) => ({
        activeTool: preset.tool,
        lastPenTool: preset.tool,
        toolSettings: {
          ...state.toolSettings,
          [preset.tool]: { color: preset.color, width: preset.width },
        },
      })),

    saveCurrentAsFavoritePen: () =>
      set((state) => {
        const key = getActivePenKey(state.activeTool, state.lastPenTool);
        const current = state.toolSettings[key];
        const nextPreset: FavoritePenPreset = {
          id: createId('fav'),
          label: `${key[0]!.toUpperCase()}${key.slice(1)} ${current.width.toFixed(1)}`,
          tool: key,
          color: current.color,
          width: current.width,
        };
        return {
          favoritePens: [nextPreset, ...state.favoritePens].slice(0, 6),
        };
      }),

    setZoomPercent: (zoomPercent) => set({ zoomPercent }),

    commitStroke: (stroke) => {
      const { pages, currentPageIndex, strokesByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;

      const current = strokesByPageId[page.id] ?? [];
      const next = [...current, stroke];
      getHistory(page.id).push({ type: 'add_stroke', stroke });

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: next },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: next.length } : p,
        ),
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    previewErase: (nextStrokes) => {
      const { pages, currentPageIndex } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: nextStrokes },
      }));
    },

    commitEraseBatch: (before, after) => {
      const { pages, currentPageIndex } = get();
      const page = pages[currentPageIndex];
      if (!page) return;

      getHistory(page.id).push({
        type: 'replace_strokes',
        before,
        after,
        label: 'Erase',
      });

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: after },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: after.length } : p,
        ),
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    undo: () => {
      const { pages, currentPageIndex, strokesByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;

      const current = strokesByPageId[page.id] ?? [];
      const { strokes: next, didUndo } = getHistory(page.id).undo(current);
      if (!didUndo) return;

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: next },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: next.length } : p,
        ),
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    redo: () => {
      const { pages, currentPageIndex, strokesByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;

      const current = strokesByPageId[page.id] ?? [];
      const { strokes: next, didRedo } = getHistory(page.id).redo(current);
      if (!didRedo) return;

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: next },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: next.length } : p,
        ),
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    clearCurrentPage: () => {
      const { pages, currentPageIndex, strokesByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const current = strokesByPageId[page.id] ?? [];
      if (current.length === 0) return;

      getHistory(page.id).push({ type: 'clear_page', previousStrokes: current });
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: [] },
        pages: state.pages.map((p) => (p.id === page.id ? { ...p, strokeCount: 0 } : p)),
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    addPageAfterCurrent: async () => {
      const { notebook, currentPageIndex, pages } = get();
      if (!notebook) return;
      await get().flushSaveNow();

      const currentPage = pages[currentPageIndex];
      const added = await notesDb.addPage(notebook.id, {
        afterIndex: currentPageIndex,
        templateId: currentPage?.templateId ?? notebook.defaultTemplateId,
        background: currentPage?.background ?? notebook.defaultPaperBackground,
        paperSize: currentPage?.paperSize ?? notebook.paperSize,
      });

      const refreshed = await notesDb.listPages(notebook.id);
      const nextIdx = refreshed.findIndex((p) => p.id === added.id);
      set((state) => ({
        pages: refreshed,
        currentPageIndex: nextIdx >= 0 ? nextIdx : refreshed.length - 1,
        strokesByPageId: { ...state.strokesByPageId, [added.id]: [] },
        loadedPageIds: { ...state.loadedPageIds, [added.id]: true },
      }));
      syncHistoryFlags(added.id);
    },

    duplicateCurrentPage: async () => {
      const { notebook, pages, currentPageIndex } = get();
      const current = pages[currentPageIndex];
      if (!notebook || !current) return;
      await get().flushSaveNow();

      const copy = await notesDb.duplicatePage(current.id);
      if (!copy) return;

      const content = await loadPageContent(copy.id);
      const refreshed = await notesDb.listPages(notebook.id);
      const nextIdx = refreshed.findIndex((p) => p.id === copy.id);

      set((state) => ({
        pages: refreshed,
        currentPageIndex: nextIdx >= 0 ? nextIdx : currentPageIndex,
        strokesByPageId: { ...state.strokesByPageId, [copy.id]: content.strokes },
        loadedPageIds: { ...state.loadedPageIds, [copy.id]: true },
      }));
      syncHistoryFlags(copy.id);
    },

    deletePage: async (pageId) => {
      const { notebook, currentPageIndex } = get();
      if (!notebook) return;
      await get().flushSaveNow();
      await notesDb.deletePage(pageId);
      historyByPage.delete(pageId);

      const refreshed = await notesDb.listPages(notebook.id);
      const nextIdx = Math.min(currentPageIndex, Math.max(refreshed.length - 1, 0));
      const target = refreshed[nextIdx];
      let targetStrokes: Stroke[] | undefined;
      if (target && !get().loadedPageIds[target.id]) {
        targetStrokes = (await loadPageContent(target.id)).strokes;
      }

      set((state) => ({
        pages: refreshed,
        currentPageIndex: nextIdx,
        strokesByPageId:
          target && targetStrokes
            ? { ...state.strokesByPageId, [target.id]: targetStrokes }
            : state.strokesByPageId,
        loadedPageIds: target
          ? { ...state.loadedPageIds, [target.id]: true }
          : state.loadedPageIds,
      }));
      syncHistoryFlags(target?.id);
    },

    movePage: async (fromIndex, toIndex) => {
      const { notebook, pages, currentPageIndex } = get();
      if (!notebook || fromIndex === toIndex) return;
      if (toIndex < 0 || toIndex >= pages.length) return;

      const reordered = pages.slice();
      const [moved] = reordered.splice(fromIndex, 1);
      if (!moved) return;
      reordered.splice(toIndex, 0, moved);

      const orderedIds = reordered.map((p) => p.id);
      await notesDb.reorderPages(notebook.id, orderedIds);

      const activeId = pages[currentPageIndex]?.id;
      const nextActiveIdx = reordered.findIndex((p) => p.id === activeId);

      set({
        pages: reordered.map((p, idx) => ({ ...p, pageIndex: idx })),
        currentPageIndex: nextActiveIdx >= 0 ? nextActiveIdx : 0,
      });
    },

    rotateCurrentPage: async () => {
      const { pages, currentPageIndex } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const nextRotation = (((page.rotation + 90) % 360) as 0 | 90 | 180 | 270);
      await notesDb.updatePageMeta(page.id, { rotation: nextRotation });
      set((state) => ({
        pages: state.pages.map((p) =>
          p.id === page.id
            ? { ...p, rotation: nextRotation, width: p.height, height: p.width }
            : p,
        ),
      }));
    },

    updateCurrentPagePaper: async (patch) => {
      const { pages, currentPageIndex } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      await notesDb.updatePageMeta(page.id, patch);
      set((state) => ({
        pages: state.pages.map((p) => (p.id === page.id ? { ...p, ...patch } : p)),
      }));
    },

    flushSaveNow: async () => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      if (dirtyPageIds.size === 0) return;

      const toFlush = Array.from(dirtyPageIds);
      dirtyPageIds.clear();
      set({ saveStatus: 'saving' });

      try {
        const { strokesByPageId } = get();
        for (const pageId of toFlush) {
          const strokes = strokesByPageId[pageId] ?? [];
          await savePageContentAtomic({
            version: 1,
            pageId,
            strokes,
            objects: [],
            updatedAt: Date.now(),
          });
          await notesDb.updatePageMeta(pageId, { strokeCount: strokes.length });
        }
        set({ saveStatus: dirtyPageIds.size > 0 ? 'dirty' : 'saved' });
      } catch {
        // Re-mark dirty so next flush retries
        for (const id of toFlush) dirtyPageIds.add(id);
        set({ saveStatus: 'dirty' });
      }
    },

    loadAllPagesForExport: async () => {
      await get().flushSaveNow();
      const { pages, strokesByPageId, loadedPageIds } = get();
      const result: Record<string, PageContent> = {};

      for (const page of pages) {
        if (loadedPageIds[page.id]) {
          result[page.id] = {
            version: 1,
            pageId: page.id,
            strokes: strokesByPageId[page.id] ?? [],
            objects: [],
            updatedAt: page.updatedAt,
          };
        } else {
          result[page.id] = await loadPageContent(page.id);
        }
      }
      return result;
    },
  };
});
