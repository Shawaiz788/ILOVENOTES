/**
 * Editor Zustand store for "I Love Notes".
 * Coordinates multi-page stroke & object caches (images, tables), active tool & ink settings,
 * lasso selection & cross-page clipboard, per-page undo/redo history, and crash-safe autosave.
 */

import { create } from 'zustand';
import { Platform } from 'react-native';
import { prefetchOrder } from '../../engine/gestures/pageWindow';
import { createPagePrefetcher } from './pagePrefetch';
import { notesDb } from '../../data/db/database';
import { createId } from '../../data/models/id';
import type {
  CanvasObject,
  FavoritePenPreset,
  ImageObjectPayload,
  InkEffectId,
  Notebook,
  PageContent,
  PageMetadata,
  PaperBackgroundId,
  PaperTemplateId,
  PenToolType,
  ShapeObjectPayload,
  StickerObjectPayload,
  Stroke,
  TableObjectPayload,
  ToolType,
} from '../../data/models/types';
import { resolveManagedMediaUri } from '../../data/storage/mediaPaths';
import { loadPageContent, savePageContentAtomic } from '../../data/storage/pageStorage';
import { HistoryManager } from '../../engine/history/HistoryManager';
import {
  cloneSelectionWithOffset,
  recolorSelectedStrokes,
} from '../../engine/ink/lasso';
import { HIGHLIGHTER_SWATCHES, PEN_COLOR_SWATCHES } from '../../ui/theme/tokens';
import {
  pickAndAppendPdfToNotebook,
  renderAndCachePdfPage,
  resolveExistingPdfPageImageUri,
} from '../pdf/pdfImporter';

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'failed';

interface ToolInkSetting {
  color: string;
  width: number;
  inkEffect: InkEffectId;
}

export interface ActiveLassoState {
  pageId: string;
  strokeIds: string[];
  objectIds: string[];
}

export interface ActiveObjectSelection {
  pageId: string;
  objectId: string;
}

export interface EditorClipboard {
  strokes: Stroke[];
  objects: CanvasObject[];
}

const DEFAULT_TOOL_SETTINGS: Record<PenToolType, ToolInkSetting> = {
  fountain: { color: PEN_COLOR_SWATCHES[0], width: 2.8, inkEffect: 'solid' },
  ballpoint: { color: PEN_COLOR_SWATCHES[1], width: 2.4, inkEffect: 'solid' },
  brush: { color: PEN_COLOR_SWATCHES[2], width: 6.0, inkEffect: 'solid' },
  pencil: { color: '#3F434D', width: 2.2, inkEffect: 'solid' },
  highlighter: { color: HIGHLIGHTER_SWATCHES[0], width: 22, inkEffect: 'solid' },
};

const historyByPage = new Map<string, HistoryManager>();
const dirtyPageIds = new Set<string>();
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let activeOpenSessionId = 0;

function isPdfBackedPage(page: PageMetadata | null | undefined): page is PageMetadata {
  return Boolean(
    page &&
      page.pdfSourcePath &&
      page.pdfPageIndex !== null &&
      page.pdfPageIndex !== undefined,
  );
}

/**
 * Validates every PDF-backed page's cached PNG against disk before exposing it to
 * Skia `useImage`:
 * - Heals stale sandbox UUIDs to live `file:///` URIs.
 * - Clears `pdfImagePath` to `null` when the PNG is missing/corrupt on disk so
 *   Skia never caches a permanently-failed `useImage` load on the same URI string.
 */
function normalizeAndValidatePages(pages: PageMetadata[]): PageMetadata[] {
  return pages.map((p) => {
    if (!isPdfBackedPage(p)) {
      return p;
    }
    const liveSourcePath = resolveManagedMediaUri(p.pdfSourcePath);
    const candidate: PageMetadata =
      liveSourcePath === p.pdfSourcePath ? p : { ...p, pdfSourcePath: liveSourcePath };
    const validCachedImg = resolveExistingPdfPageImageUri(candidate);
    if (validCachedImg === candidate.pdfImagePath) {
      return candidate;
    }
    return { ...candidate, pdfImagePath: validCachedImg };
  });
}

function getHistory(pageId: string): HistoryManager {
  let mgr = historyByPage.get(pageId);
  if (!mgr) {
    mgr = new HistoryManager(150);
    historyByPage.set(pageId, mgr);
  }
  return mgr;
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

interface EditorState {
  notebook: Notebook | null;
  pages: PageMetadata[];
  currentPageIndex: number;
  strokesByPageId: Record<string, Stroke[]>;
  objectsByPageId: Record<string, CanvasObject[]>;
  loadedPageIds: Record<string, boolean>;
  isLoadingNotebook: boolean;
  saveStatus: SaveStatus;
  zoomPercent: number;

  // Tool state
  activeTool: ToolType;
  lastPenTool: PenToolType;
  toolSettings: Record<PenToolType, ToolInkSetting>;
  recentColors: string[];
  eraserRadius: number;
  eraserHighlighterOnly: boolean;

  // Lasso selection, direct object selection & global clipboard
  lassoSelection: ActiveLassoState | null;
  selectedObject: ActiveObjectSelection | null;
  clipboard: EditorClipboard | null;

  // History flags
  canUndo: boolean;
  canRedo: boolean;

  // Actions
  openNotebook: (notebookId: string) => Promise<void>;
  closeEditor: () => Promise<void>;
  ensurePageLoaded: (pageId: string) => Promise<void>;
  prefetchPages: (first: number, last: number) => void;
  selectPage: (index: number) => Promise<void>;
  setCurrentPageIndexPassive: (index: number) => void;
  setActiveTool: (tool: ToolType) => void;
  setActiveColor: (color: string) => void;
  setActiveWidth: (width: number) => void;
  setActiveInkEffect: (effect: InkEffectId) => void;
  setEraserRadius: (radius: number) => void;
  setEraserHighlighterOnly: (only: boolean) => void;
  applyFavoritePen: (preset: FavoritePenPreset) => void;
  setZoomPercent: (percent: number) => void;

  // Stroke mutations (page-addressed so multi-page vertical/horizontal writing works seamlessly!)
  commitStrokeOnPage: (pageId: string, stroke: Stroke, remote?: boolean) => void;
  previewEraseOnPage: (pageId: string, nextStrokes: Stroke[]) => void;
  commitEraseBatchOnPage: (pageId: string, before: Stroke[], after: Stroke[]) => void;
  commitScribbleEraseOnPage: (pageId: string, erasedIds: string[]) => void;

  // Lasso selection & object manipulation
  setLassoSelection: (sel: ActiveLassoState | null) => void;
  clearSelection: () => void;
  setSelectedObject: (sel: ActiveObjectSelection | null) => void;
  updateObjectTransform: (
    pageId: string,
    objectId: string,
    transform: CanvasObject['transform'],
  ) => void;
  updateImagePayload: (
    pageId: string,
    objectId: string,
    patch: Partial<ImageObjectPayload>,
    nextTransform?: CanvasObject['transform'],
  ) => void;
  duplicateObject: (pageId: string, objectId: string) => void;
  previewPageState: (pageId: string, strokes: Stroke[], objects: CanvasObject[]) => void;
  commitPageState: (
    pageId: string,
    beforeStrokes: Stroke[],
    beforeObjects: CanvasObject[],
    afterStrokes: Stroke[],
    afterObjects: CanvasObject[],
    label?: string,
  ) => void;
  duplicateLassoSelection: () => void;
  copyLassoSelection: () => void;
  pasteClipboard: () => void;
  recolorLassoSelection: (color: string) => void;
  deleteLassoSelection: () => void;

  // Images, Tables & Custom Shapes
  addImageObject: (uri: string, aspectRatio: number) => void;
  addTableObject: (config: {
    rows: number;
    cols: number;
    headerRow: boolean;
    borderColor: string;
    headerFill: string;
  }) => void;
  addShapeObject: (
    payload: ShapeObjectPayload,
    size?: { width: number; height: number },
  ) => void;
  updateShapePayload: (
    pageId: string,
    objectId: string,
    patch: Partial<ShapeObjectPayload>,
    nextTransform?: CanvasObject['transform'],
  ) => void;
  addStickerObject: (
    payload: StickerObjectPayload,
    size?: { width: number; height: number },
  ) => void;
  updateStickerPayload: (
    pageId: string,
    objectId: string,
    patch: Partial<StickerObjectPayload>,
    nextTransform?: CanvasObject['transform'],
  ) => void;
  updateTableCell: (pageId: string, objectId: string, row: number, col: number, text: string) => void;
  updateTableStructure: (
    pageId: string,
    objectId: string,
    action: 'add_row' | 'remove_row' | 'add_col' | 'remove_col',
  ) => void;
  deleteObject: (pageId: string, objectId: string) => void;

  undo: () => void;
  redo: () => void;
  clearCurrentPage: () => void;

  addPageAfterCurrent: () => Promise<PageMetadata | null>;
  appendNewPage: () => Promise<PageMetadata | null>;
  appendImportedPdfPages: (afterCurrent?: boolean) => Promise<number>;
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

export const useEditorStore = create<EditorState>((set, get) => {
  const load = (id: string) => get().ensurePageLoaded(id);
  let prefetch = createPagePrefetcher(load);
  const reads = new Map<string, Promise<void>>();

  const scheduleAutosave = (pageId: string) => {
    dirtyPageIds.add(pageId);
    set({ saveStatus: 'dirty' });
    if (autosaveTimer) clearTimeout(autosaveTimer);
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
    objectsByPageId: {},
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
    eraserRadius: 18,
    eraserHighlighterOnly: false,

    lassoSelection: null,
    selectedObject: null,
    clipboard: null,

    canUndo: false,
    canRedo: false,

    openNotebook: async (notebookId) => {
      prefetch([]);
      prefetch = createPagePrefetcher(load);
      const sessionId = ++activeOpenSessionId;
      await get().flushSaveNow();
      if (sessionId !== activeOpenSessionId) return;
      // Failed browser writes are held in pageStorage's in-memory fallback.
      // Never retry them from a different notebook's empty page map.
      if (Platform.OS === 'web') dirtyPageIds.clear();

      set({
        isLoadingNotebook: true,
        notebook: null,
        pages: [],
        currentPageIndex: 0,
        strokesByPageId: {},
        objectsByPageId: {},
        loadedPageIds: {},
        lassoSelection: null,
        selectedObject: null,
        canUndo: false,
        canRedo: false,
        zoomPercent: 100,
      });

      try {
        await notesDb.init();
        const nb = await notesDb.getNotebook(notebookId);
        if (sessionId !== activeOpenSessionId) return;
        if (!nb) {
          set({ isLoadingNotebook: false });
          return;
        }
        let rawPages = await notesDb.listPages(notebookId);
        if (sessionId !== activeOpenSessionId) return;
        if (rawPages.length === 0) {
          const created = await notesDb.addPage(notebookId);
          rawPages = [created];
        }

        // Heal sandbox UUIDs and strip missing/0-byte cached PNG paths before Skia mounts
        const pages = normalizeAndValidatePages(rawPages);

        // Eagerly load and ensure valid cached PDF bitmaps for the first 3 pages
        const initialCount = Math.min(3, pages.length);
        const strokesMap: Record<string, Stroke[]> = {};
        const objectsMap: Record<string, CanvasObject[]> = {};
        const loadedMap: Record<string, boolean> = {};

        await Promise.all(
          Array.from({ length: initialCount }, (_, idx) => idx).map(async (idx) => {
            const p = pages[idx]!;
            const content = await loadPageContent(p.id);
            strokesMap[p.id] = content.strokes;
            objectsMap[p.id] = content.objects;
            loadedMap[p.id] = true;
            if (isPdfBackedPage(p) && !p.pdfImagePath) {
              const renderedUri = await renderAndCachePdfPage(p);
              if (renderedUri) {
                pages[idx] = { ...p, pdfImagePath: renderedUri };
              }
            }
          }),
        );

        if (sessionId !== activeOpenSessionId) return;

        set({
          notebook: nb,
          pages,
          currentPageIndex: 0,
          strokesByPageId: strokesMap,
          objectsByPageId: objectsMap,
          loadedPageIds: loadedMap,
          isLoadingNotebook: false,
          saveStatus: 'saved',
        });
        syncHistoryFlags(pages[0]!.id);

        get().prefetchPages(0, 0);
      } catch {
        if (sessionId === activeOpenSessionId) {
          set({ isLoadingNotebook: false });
        }
      }
    },

    closeEditor: async () => {
      prefetch([]);
      activeOpenSessionId += 1;
      await get().flushSaveNow();
      historyByPage.clear();
    },

    prefetchPages: (first, last) => {
      const { pages, loadedPageIds } = get();
      if (first < 0 || first >= pages.length) return;
      const ids = prefetchOrder(first, last, pages.length)
        .map(index => pages[index]!)
        .filter(p => !loadedPageIds[p.id] || (isPdfBackedPage(p) && !p.pdfImagePath))
        .map(p => p.id);
      prefetch(ids);
    },

    ensurePageLoaded: async (pageId) => {
      const sessionId = activeOpenSessionId;
      const pageMeta = get().pages.find((p) => p.id === pageId);
      if (!pageMeta) return;
      const key = sessionId + '/' + pageId;
      const running = reads.get(key);
      if (running) return running;
      let bitmap: Promise<void> | undefined;

      if (isPdfBackedPage(pageMeta)) {
        const existingValidUri = resolveExistingPdfPageImageUri(pageMeta);
        if (existingValidUri) {
          if (existingValidUri !== pageMeta.pdfImagePath) {
            set((state) => ({
              pages: state.pages.map((p) =>
                p.id === pageId ? { ...p, pdfImagePath: existingValidUri } : p,
              ),
            }));
          }
        } else {
          // Clear any dead URI first so Skia unmounts it before remounting the fresh PNG
          if (pageMeta.pdfImagePath) {
            set((state) => ({
              pages: state.pages.map((p) =>
                p.id === pageId ? { ...p, pdfImagePath: null } : p,
              ),
            }));
          }
          bitmap = renderAndCachePdfPage({ ...pageMeta, pdfImagePath: null }).then((renderedUri) => {
            if (!renderedUri || sessionId !== activeOpenSessionId) return;
            set((state) => ({
              pages: state.pages.map((p) =>
                p.id === pageId ? { ...p, pdfImagePath: renderedUri } : p,
              ),
            }));
          });
        }
      }

      const read = get().loadedPageIds[pageId] ? undefined : loadPageContent(pageId).then(content => {
        if (sessionId !== activeOpenSessionId || get().loadedPageIds[pageId]) return;
        if (!get().pages.some(page => page.id === pageId)) return;
        // A pen can reach a page while the disk read is still in flight.
        set(state => ({
          strokesByPageId: {
            ...state.strokesByPageId,
            [pageId]: [...content.strokes, ...(state.strokesByPageId[pageId] ?? [])],
          },
          objectsByPageId: {
            ...state.objectsByPageId,
            [pageId]: [...content.objects, ...(state.objectsByPageId[pageId] ?? [])],
          },
          loadedPageIds: { ...state.loadedPageIds, [pageId]: true },
        }));
      });
      if (!read && !bitmap) return;
      const task = Promise.all([read, bitmap]).then(() => {}).finally(() => { reads.delete(key); });
      reads.set(key, task);
      return task;
    },

    selectPage: async (index) => {
      const { pages } = get();
      if (index < 0 || index >= pages.length) return;
      await get().flushSaveNow();
      const target = pages[index]!;
      if (get().pages[index]?.id !== target.id) return;
      set({ currentPageIndex: index, lassoSelection: null, selectedObject: null });
      get().prefetchPages(index, index);
      await get().ensurePageLoaded(target.id);
      const state = get();
      if (state.pages[state.currentPageIndex]?.id === target.id) syncHistoryFlags(target.id);
    },

    setCurrentPageIndexPassive: (index) => {
      const { pages, currentPageIndex } = get();
      if (index < 0 || index >= pages.length || index === currentPageIndex) return;
      const target = pages[index]!;
      set({ currentPageIndex: index });
      void get().ensurePageLoaded(target.id);
      syncHistoryFlags(target.id);
    },

    setActiveTool: (tool) =>
      set((state) => ({
        activeTool: tool,
        lastPenTool: getActivePenKey(tool, state.lastPenTool),
        lassoSelection: tool === 'lasso' ? state.lassoSelection : null,
        selectedObject: null,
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

    setActiveInkEffect: (inkEffect) =>
      set((state) => {
        const key = getActivePenKey(state.activeTool, state.lastPenTool);
        return {
          toolSettings: {
            ...state.toolSettings,
            [key]: { ...state.toolSettings[key], inkEffect },
          },
        };
      }),

    setEraserRadius: (eraserRadius) => set({ eraserRadius: Math.max(1, Math.min(200, eraserRadius)) }),
    setEraserHighlighterOnly: (eraserHighlighterOnly) => set({ eraserHighlighterOnly }),

    applyFavoritePen: (preset) =>
      set((state) => ({
        activeTool: preset.tool,
        lastPenTool: preset.tool,
        lassoSelection: null,
        selectedObject: null,
        toolSettings: {
          ...state.toolSettings,
          [preset.tool]: {
            color: preset.color,
            width: preset.width,
            inkEffect: preset.inkEffect ?? 'solid',
          },
        },
      })),

    setZoomPercent: (zoomPercent) => set({ zoomPercent }),

    commitStrokeOnPage: (pageId, stroke, remote = false) => {
      const { pages, strokesByPageId } = get();
      const idx = pages.findIndex((p) => p.id === pageId);
      const current = strokesByPageId[pageId] ?? [];
      const next = [...current, stroke];
      getHistory(pageId).push({ type: 'add_stroke', stroke });

      set((state) => ({
        currentPageIndex: !remote && idx >= 0 ? idx : state.currentPageIndex,
        strokesByPageId: { ...state.strokesByPageId, [pageId]: next },
        pages: state.pages.map((p) =>
          p.id === pageId ? { ...p, strokeCount: next.length } : p,
        ),
      }));
      if (get().pages[get().currentPageIndex]?.id === pageId) syncHistoryFlags(pageId);
      scheduleAutosave(pageId);
    },

    previewEraseOnPage: (pageId, nextStrokes) => {
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [pageId]: nextStrokes },
      }));
    },

    commitEraseBatchOnPage: (pageId, before, after) => {
      getHistory(pageId).push({
        type: 'replace_strokes',
        before,
        after,
        label: 'Erase',
      });
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [pageId]: after },
        pages: state.pages.map((p) =>
          p.id === pageId ? { ...p, strokeCount: after.length } : p,
        ),
      }));
      if (get().pages[get().currentPageIndex]?.id === pageId) syncHistoryFlags(pageId);
      scheduleAutosave(pageId);
    },

    commitScribbleEraseOnPage: (pageId, erasedIds) => {
      if (erasedIds.length === 0) return;
      const before = get().strokesByPageId[pageId] ?? [];
      const idSet = new Set(erasedIds);
      const after = before.filter((s) => !idSet.has(s.id));
      if (after.length === before.length) return;

      getHistory(pageId).push({
        type: 'replace_strokes',
        before,
        after,
        label: 'Scribble Erase',
      });

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [pageId]: after },
        pages: state.pages.map((p) =>
          p.id === pageId ? { ...p, strokeCount: after.length } : p,
        ),
      }));
      if (get().pages[get().currentPageIndex]?.id === pageId) syncHistoryFlags(pageId);
      scheduleAutosave(pageId);
    },

    setLassoSelection: (lassoSelection) =>
      set((state) => ({
        lassoSelection,
        selectedObject: lassoSelection ? null : state.selectedObject,
      })),
    clearSelection: () => set({ lassoSelection: null, selectedObject: null }),
    setSelectedObject: (selectedObject) =>
      set((state) => ({
        selectedObject,
        lassoSelection: selectedObject ? null : state.lassoSelection,
      })),

    updateObjectTransform: (pageId, objectId, transform) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((o) =>
        o.id === objectId ? { ...o, transform } : o,
      );
      get().commitPageState(
        pageId,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        afterObjects,
        'Transform Object',
      );
    },

    updateImagePayload: (pageId, objectId, patch, nextTransform) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((o) => {
        if (o.id !== objectId || o.type !== 'image') return o;
        const currentPayload = o.payload as unknown as ImageObjectPayload;
        return {
          ...o,
          transform: nextTransform ?? o.transform,
          payload: { ...currentPayload, ...patch } as unknown as Record<string, unknown>,
        };
      });
      get().commitPageState(
        pageId,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        afterObjects,
        'Edit Image',
      );
    },

    duplicateObject: (pageId, objectId) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const source = beforeObjects.find((o) => o.id === objectId);
      if (!source) return;
      const clone: CanvasObject = {
        ...source,
        id: createId('obj'),
        transform: {
          ...source.transform,
          x: source.transform.x + 24,
          y: source.transform.y + 24,
        },
        payload: JSON.parse(JSON.stringify(source.payload)) as Record<string, unknown>,
      };
      get().commitPageState(
        pageId,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        [...beforeObjects, clone],
        'Duplicate Object',
      );
      set({ selectedObject: { pageId, objectId: clone.id }, lassoSelection: null });
    },

    previewPageState: (pageId, strokes, objects) => {
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [pageId]: strokes },
        objectsByPageId: { ...state.objectsByPageId, [pageId]: objects },
      }));
    },

    commitPageState: (pageId, beforeStrokes, beforeObjects, afterStrokes, afterObjects, label) => {
      getHistory(pageId).push({
        type: 'replace_page_state',
        beforeStrokes,
        beforeObjects,
        afterStrokes,
        afterObjects,
        label,
      });
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [pageId]: afterStrokes },
        objectsByPageId: { ...state.objectsByPageId, [pageId]: afterObjects },
        pages: state.pages.map((p) =>
          p.id === pageId ? { ...p, strokeCount: afterStrokes.length } : p,
        ),
      }));
      if (get().pages[get().currentPageIndex]?.id === pageId) syncHistoryFlags(pageId);
      scheduleAutosave(pageId);
    },

    duplicateLassoSelection: () => {
      const { lassoSelection, strokesByPageId, objectsByPageId } = get();
      if (!lassoSelection) return;
      const { pageId, strokeIds, objectIds } = lassoSelection;
      const beforeStrokes = strokesByPageId[pageId] ?? [];
      const beforeObjects = objectsByPageId[pageId] ?? [];

      const { clonedStrokes, clonedObjects } = cloneSelectionWithOffset(
        beforeStrokes,
        beforeObjects,
        strokeIds,
        objectIds,
        24,
        24,
        createId,
      );

      const afterStrokes = [...beforeStrokes, ...clonedStrokes];
      const afterObjects = [...beforeObjects, ...clonedObjects];
      get().commitPageState(pageId, beforeStrokes, beforeObjects, afterStrokes, afterObjects, 'Duplicate');
      set({
        lassoSelection: {
          pageId,
          strokeIds: clonedStrokes.map((s) => s.id),
          objectIds: clonedObjects.map((o) => o.id),
        },
      });
    },

    copyLassoSelection: () => {
      const { lassoSelection, strokesByPageId, objectsByPageId } = get();
      if (!lassoSelection) return;
      const { pageId, strokeIds, objectIds } = lassoSelection;
      const sSet = new Set(strokeIds);
      const oSet = new Set(objectIds);
      const copiedStrokes = (strokesByPageId[pageId] ?? []).filter((s) => sSet.has(s.id));
      const copiedObjects = (objectsByPageId[pageId] ?? []).filter((o) => oSet.has(o.id));
      set({ clipboard: { strokes: copiedStrokes, objects: copiedObjects } });
    },

    pasteClipboard: () => {
      const { clipboard, pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!clipboard || !page) return;
      const beforeStrokes = strokesByPageId[page.id] ?? [];
      const beforeObjects = objectsByPageId[page.id] ?? [];

      const { clonedStrokes, clonedObjects } = cloneSelectionWithOffset(
        clipboard.strokes,
        clipboard.objects,
        clipboard.strokes.map((s) => s.id),
        clipboard.objects.map((o) => o.id),
        20,
        20,
        createId,
      );

      const afterStrokes = [...beforeStrokes, ...clonedStrokes];
      const afterObjects = [...beforeObjects, ...clonedObjects];
      get().commitPageState(page.id, beforeStrokes, beforeObjects, afterStrokes, afterObjects, 'Paste');
      set({
        activeTool: 'lasso',
        lassoSelection: {
          pageId: page.id,
          strokeIds: clonedStrokes.map((s) => s.id),
          objectIds: clonedObjects.map((o) => o.id),
        },
      });
    },

    recolorLassoSelection: (color) => {
      const { lassoSelection, strokesByPageId, objectsByPageId } = get();
      if (!lassoSelection || lassoSelection.strokeIds.length === 0) return;
      const { pageId, strokeIds } = lassoSelection;
      const beforeStrokes = strokesByPageId[pageId] ?? [];
      const beforeObjects = objectsByPageId[pageId] ?? [];
      const afterStrokes = recolorSelectedStrokes(beforeStrokes, strokeIds, color);
      get().commitPageState(pageId, beforeStrokes, beforeObjects, afterStrokes, beforeObjects, 'Recolor');
    },

    deleteLassoSelection: () => {
      const { lassoSelection, strokesByPageId, objectsByPageId } = get();
      if (!lassoSelection) return;
      const { pageId, strokeIds, objectIds } = lassoSelection;
      const beforeStrokes = strokesByPageId[pageId] ?? [];
      const beforeObjects = objectsByPageId[pageId] ?? [];
      const sSet = new Set(strokeIds);
      const oSet = new Set(objectIds);
      const afterStrokes = beforeStrokes.filter((s) => !sSet.has(s.id));
      const afterObjects = beforeObjects.filter((o) => !oSet.has(o.id));
      get().commitPageState(pageId, beforeStrokes, beforeObjects, afterStrokes, afterObjects, 'Delete');
      set({ lassoSelection: null, selectedObject: null });
    },

    addImageObject: (uri, aspectRatio) => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const liveUri = resolveManagedMediaUri(uri) ?? uri;
      const safeRatio = aspectRatio > 0.1 && aspectRatio < 10 ? aspectRatio : 1.33;
      const width = Math.min(page.width * 0.56, 320);
      const height = width / safeRatio;
      const obj: CanvasObject = {
        id: createId('obj'),
        type: 'image',
        transform: {
          x: (page.width - width) * 0.5,
          y: Math.max(84, (page.height - height) * 0.32),
          width,
          height,
          rotation: 0,
        },
        payload: {
          uri: liveUri,
          aspectRatio: safeRatio,
          rotation: 0,
        } satisfies ImageObjectPayload as unknown as Record<string, unknown>,
      };

      const beforeStrokes = strokesByPageId[page.id] ?? [];
      const beforeObjects = objectsByPageId[page.id] ?? [];
      get().commitPageState(
        page.id,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        [...beforeObjects, obj],
        'Insert Image',
      );
      // Select directly in Object Edit Mode without hijacking active Pen tool
      set({
        selectedObject: { pageId: page.id, objectId: obj.id },
        lassoSelection: null,
      });
    },

    addShapeObject: (payload, size) => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const width = Math.min(page.width - 60, Math.max(40, size?.width ?? 160));
      const height = Math.min(page.height - 60, Math.max(24, size?.height ?? 140));
      const obj: CanvasObject = {
        id: createId('obj'),
        type: 'shape',
        transform: {
          x: (page.width - width) * 0.5,
          y: Math.max(96, (page.height - height) * 0.34),
          width,
          height,
          rotation: 0,
        },
        payload: { ...payload } as unknown as Record<string, unknown>,
      };

      const beforeStrokes = strokesByPageId[page.id] ?? [];
      const beforeObjects = objectsByPageId[page.id] ?? [];
      get().commitPageState(
        page.id,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        [...beforeObjects, obj],
        'Insert Shape',
      );
      set({
        selectedObject: { pageId: page.id, objectId: obj.id },
        lassoSelection: null,
      });
    },

    updateShapePayload: (pageId, objectId, patch, nextTransform) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((o) => {
        if (o.id !== objectId || o.type !== 'shape') return o;
        const curr = o.payload as unknown as ShapeObjectPayload;
        return {
          ...o,
          transform: nextTransform ?? o.transform,
          payload: { ...curr, ...patch } as unknown as Record<string, unknown>,
        };
      });
      get().commitPageState(
        pageId,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        afterObjects,
        'Edit Shape',
      );
    },

    addStickerObject: (payload, size) => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const width = Math.min(page.width - 48, Math.max(36, size?.width ?? 120));
      const height = Math.min(page.height - 48, Math.max(24, size?.height ?? 120));
      const obj: CanvasObject = {
        id: createId('obj'),
        type: 'sticker',
        transform: {
          x: (page.width - width) * 0.5,
          y: Math.max(96, (page.height - height) * 0.34),
          width,
          height,
          rotation: 0,
        },
        payload: { ...payload } as unknown as Record<string, unknown>,
      };

      const beforeStrokes = strokesByPageId[page.id] ?? [];
      const beforeObjects = objectsByPageId[page.id] ?? [];
      get().commitPageState(
        page.id,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        [...beforeObjects, obj],
        'Insert Sticker',
      );
      set({
        selectedObject: { pageId: page.id, objectId: obj.id },
        lassoSelection: null,
      });
    },

    updateStickerPayload: (pageId, objectId, patch, nextTransform) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((o) => {
        if (o.id !== objectId || o.type !== 'sticker') return o;
        const curr = o.payload as unknown as StickerObjectPayload;
        return {
          ...o,
          transform: nextTransform ?? o.transform,
          payload: { ...curr, ...patch } as unknown as Record<string, unknown>,
        };
      });
      get().commitPageState(
        pageId,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        afterObjects,
        'Edit Sticker',
      );
    },

    addTableObject: ({ rows, cols, headerRow, borderColor, headerFill }) => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const safeRows = Math.max(2, Math.min(12, rows));
      const safeCols = Math.max(2, Math.min(8, cols));
      const width = Math.min(page.width - 80, Math.max(280, safeCols * 96));
      const height = Math.max(100, safeRows * 38);
      const cells = Array.from({ length: safeRows }, () =>
        Array.from({ length: safeCols }, () => ''),
      );

      const obj: CanvasObject = {
        id: createId('obj'),
        type: 'table',
        transform: {
          x: (page.width - width) * 0.5,
          y: 110,
          width,
          height,
          rotation: 0,
        },
        payload: {
          rows: safeRows,
          cols: safeCols,
          headerRow,
          borderColor,
          headerFill,
          cells,
        } satisfies TableObjectPayload as unknown as Record<string, unknown>,
      };

      const beforeStrokes = strokesByPageId[page.id] ?? [];
      const beforeObjects = objectsByPageId[page.id] ?? [];
      get().commitPageState(
        page.id,
        beforeStrokes,
        beforeObjects,
        beforeStrokes,
        [...beforeObjects, obj],
        'Insert Table',
      );
      set({
        selectedObject: { pageId: page.id, objectId: obj.id },
        lassoSelection: null,
      });
    },

    updateTableCell: (pageId, objectId, row, col, text) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((obj) => {
        if (obj.id !== objectId || obj.type !== 'table') return obj;
        const payload = obj.payload as unknown as TableObjectPayload;
        if (payload.cells[row]?.[col] === undefined || payload.cells[row]![col] === text) return obj;
        const nextCells = payload.cells.slice();
        nextCells[row] = nextCells[row]!.slice();
        nextCells[row]![col] = text;
        return {
          ...obj,
          payload: { ...payload, cells: nextCells } as unknown as Record<string, unknown>,
        };
      });
      if (afterObjects.every((obj, i) => obj === beforeObjects[i])) return;
      get().commitPageState(pageId, beforeStrokes, beforeObjects, beforeStrokes, afterObjects, 'Edit Table');
    },

    updateTableStructure: (pageId, objectId, action) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.map((obj) => {
        if (obj.id !== objectId || obj.type !== 'table') return obj;
        const payload = obj.payload as unknown as TableObjectPayload;
        let rows = payload.rows;
        let cols = payload.cols;
        let cells = payload.cells.map((r) => r.slice());
        let nextW = obj.transform.width;
        let nextH = obj.transform.height;

        if (action === 'add_row' && rows < 15) {
          const rowH = nextH / rows;
          rows += 1;
          cells.push(Array.from({ length: cols }, () => ''));
          nextH += rowH;
        } else if (action === 'remove_row' && rows > 2) {
          const rowH = nextH / rows;
          rows -= 1;
          cells = cells.slice(0, rows);
          nextH = Math.max(76, nextH - rowH);
        } else if (action === 'add_col' && cols < 10) {
          const colW = nextW / cols;
          cols += 1;
          cells = cells.map((r) => [...r, '']);
          nextW = Math.min(540, nextW + colW);
        } else if (action === 'remove_col' && cols > 2) {
          const colW = nextW / cols;
          cols -= 1;
          cells = cells.map((r) => r.slice(0, cols));
          nextW = Math.max(140, nextW - colW);
        }

        return {
          ...obj,
          transform: { ...obj.transform, width: nextW, height: nextH },
          payload: { ...payload, rows, cols, cells } as unknown as Record<string, unknown>,
        };
      });
      get().commitPageState(pageId, beforeStrokes, beforeObjects, beforeStrokes, afterObjects, 'Resize Table');
    },

    deleteObject: (pageId, objectId) => {
      const beforeStrokes = get().strokesByPageId[pageId] ?? [];
      const beforeObjects = get().objectsByPageId[pageId] ?? [];
      const afterObjects = beforeObjects.filter((o) => o.id !== objectId);
      get().commitPageState(pageId, beforeStrokes, beforeObjects, beforeStrokes, afterObjects, 'Delete Object');
      set({ selectedObject: null, lassoSelection: null });
    },

    undo: () => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const currStrokes = strokesByPageId[page.id] ?? [];
      const currObjects = objectsByPageId[page.id] ?? [];
      const res = getHistory(page.id).undo(currStrokes, currObjects);
      if (!res.didUndo) return;

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: res.strokes },
        objectsByPageId: { ...state.objectsByPageId, [page.id]: res.objects },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: res.strokes.length } : p,
        ),
        lassoSelection: null,
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    redo: () => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const currStrokes = strokesByPageId[page.id] ?? [];
      const currObjects = objectsByPageId[page.id] ?? [];
      const res = getHistory(page.id).redo(currStrokes, currObjects);
      if (!res.didRedo) return;

      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: res.strokes },
        objectsByPageId: { ...state.objectsByPageId, [page.id]: res.objects },
        pages: state.pages.map((p) =>
          p.id === page.id ? { ...p, strokeCount: res.strokes.length } : p,
        ),
        lassoSelection: null,
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    clearCurrentPage: () => {
      const { pages, currentPageIndex, strokesByPageId, objectsByPageId } = get();
      const page = pages[currentPageIndex];
      if (!page) return;
      const currStrokes = strokesByPageId[page.id] ?? [];
      const currObjects = objectsByPageId[page.id] ?? [];
      if (currStrokes.length === 0 && currObjects.length === 0) return;

      getHistory(page.id).push({
        type: 'clear_page',
        previousStrokes: currStrokes,
        previousObjects: currObjects,
      });
      set((state) => ({
        strokesByPageId: { ...state.strokesByPageId, [page.id]: [] },
        objectsByPageId: { ...state.objectsByPageId, [page.id]: [] },
        pages: state.pages.map((p) => (p.id === page.id ? { ...p, strokeCount: 0 } : p)),
        lassoSelection: null,
        selectedObject: null,
      }));
      syncHistoryFlags(page.id);
      scheduleAutosave(page.id);
    },

    addPageAfterCurrent: async () => {
      const { notebook, currentPageIndex, pages } = get();
      if (!notebook) return null;
      await get().flushSaveNow();

      const currentPage = pages[currentPageIndex];
      const isPdfPage = Boolean(currentPage?.pdfSourcePath);
      const added = await notesDb.addPage(notebook.id, {
        afterIndex: currentPageIndex,
        width: currentPage?.width,
        height: currentPage?.height,
        templateId: isPdfPage
          ? notebook.defaultTemplateId
          : (currentPage?.templateId ?? notebook.defaultTemplateId),
        background: isPdfPage
          ? notebook.defaultPaperBackground
          : (currentPage?.background ?? notebook.defaultPaperBackground),
        paperSize: currentPage?.paperSize ?? notebook.paperSize,
      });

      const refreshed = normalizeAndValidatePages(await notesDb.listPages(notebook.id));
      const nextIdx = refreshed.findIndex((p) => p.id === added.id);
      set((state) => ({
        pages: refreshed,
        currentPageIndex: nextIdx >= 0 ? nextIdx : refreshed.length - 1,
        strokesByPageId: { ...state.strokesByPageId, [added.id]: [] },
        objectsByPageId: { ...state.objectsByPageId, [added.id]: [] },
        loadedPageIds: { ...state.loadedPageIds, [added.id]: true },
        lassoSelection: null,
      }));
      syncHistoryFlags(added.id);
      return added;
    },

    appendNewPage: async () => {
      const { notebook, pages } = get();
      if (!notebook) return null;
      await get().flushSaveNow();

      const lastPage = pages[pages.length - 1];
      const isPdfPage = Boolean(lastPage?.pdfSourcePath);
      const added = await notesDb.addPage(notebook.id, {
        afterIndex: pages.length - 1,
        templateId: isPdfPage
          ? notebook.defaultTemplateId
          : (lastPage?.templateId ?? notebook.defaultTemplateId),
        background: isPdfPage
          ? notebook.defaultPaperBackground
          : (lastPage?.background ?? notebook.defaultPaperBackground),
        paperSize: lastPage?.paperSize ?? notebook.paperSize,
      });

      const refreshed = normalizeAndValidatePages(await notesDb.listPages(notebook.id));
      set((state) => ({
        pages: refreshed,
        currentPageIndex: refreshed.length - 1,
        strokesByPageId: { ...state.strokesByPageId, [added.id]: [] },
        objectsByPageId: { ...state.objectsByPageId, [added.id]: [] },
        loadedPageIds: { ...state.loadedPageIds, [added.id]: true },
        lassoSelection: null,
      }));
      syncHistoryFlags(added.id);
      return added;
    },

    appendImportedPdfPages: async (afterCurrent = true) => {
      const { notebook, currentPageIndex, pages } = get();
      if (!notebook) return 0;
      await get().flushSaveNow();

      const afterIdx = afterCurrent ? currentPageIndex : pages.length - 1;
      const inserted = await pickAndAppendPdfToNotebook(notebook.id, afterIdx);
      if (inserted.length === 0) return 0;

      const refreshed = normalizeAndValidatePages(await notesDb.listPages(notebook.id));
      const firstInsertedIdx = refreshed.findIndex((p) => p.id === inserted[0]!.id);
      set((state) => {
        const nextStrokes = { ...state.strokesByPageId };
        const nextObjects = { ...state.objectsByPageId };
        const nextLoaded = { ...state.loadedPageIds };
        for (const p of inserted) {
          nextStrokes[p.id] = [];
          nextObjects[p.id] = [];
          nextLoaded[p.id] = true;
        }
        return {
          pages: refreshed,
          currentPageIndex: firstInsertedIdx >= 0 ? firstInsertedIdx : state.currentPageIndex,
          strokesByPageId: nextStrokes,
          objectsByPageId: nextObjects,
          loadedPageIds: nextLoaded,
          lassoSelection: null,
          selectedObject: null,
        };
      });
      // Ensure the first 3 inserted PDF pages have valid cached bitmaps immediately
      for (const p of inserted.slice(0, 3)) {
        void get().ensurePageLoaded(p.id);
      }
      syncHistoryFlags(inserted[0]!.id);
      return inserted.length;
    },

    duplicateCurrentPage: async () => {
      const { notebook, pages, currentPageIndex } = get();
      const current = pages[currentPageIndex];
      if (!notebook || !current) return;
      await get().flushSaveNow();

      const copy = await notesDb.duplicatePage(current.id);
      if (!copy) return;

      const content = await loadPageContent(copy.id);
      const refreshed = normalizeAndValidatePages(await notesDb.listPages(notebook.id));
      const nextIdx = refreshed.findIndex((p) => p.id === copy.id);

      set((state) => ({
        pages: refreshed,
        currentPageIndex: nextIdx >= 0 ? nextIdx : currentPageIndex,
        strokesByPageId: { ...state.strokesByPageId, [copy.id]: content.strokes },
        objectsByPageId: { ...state.objectsByPageId, [copy.id]: content.objects },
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

      const refreshed = normalizeAndValidatePages(await notesDb.listPages(notebook.id));
      const nextIdx = Math.min(currentPageIndex, Math.max(refreshed.length - 1, 0));
      const target = refreshed[nextIdx];
      if (target && !get().loadedPageIds[target.id]) {
        await get().ensurePageLoaded(target.id);
      }

      set({
        pages: refreshed,
        currentPageIndex: nextIdx,
        lassoSelection: null,
      });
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

      await notesDb.reorderPages(notebook.id, reordered.map((p) => p.id));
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
      const nextRotation = ((page.rotation + 90) % 360) as 0 | 90 | 180 | 270;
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

      // A browser may stop running promises as soon as pagehide returns.
      // Start every localStorage write in this turn, including edits on other pages.
      if (Platform.OS === 'web') {
        const { strokesByPageId, objectsByPageId } = get();
        const pending = [...dirtyPageIds];
        dirtyPageIds.clear();
        set({ saveStatus: 'saving' });
        const results = await Promise.all(pending.map(async pageId => {
          const strokes = strokesByPageId[pageId] ?? [];
          try {
            await savePageContentAtomic({
              version: 1, pageId, strokes, objects: objectsByPageId[pageId] ?? [], updatedAt: Date.now(),
            }, true);
            await notesDb.updatePageMeta(pageId, { strokeCount: strokes.length }, true);
            return true;
          } catch {
            dirtyPageIds.add(pageId);
            return false;
          }
        }));
        set({ saveStatus: results.includes(false) ? 'failed' : dirtyPageIds.size ? 'dirty' : 'saved' });
        return;
      }

      const toFlush = Array.from(dirtyPageIds);
      dirtyPageIds.clear();
      set({ saveStatus: 'saving' });

      try {
        const { strokesByPageId, objectsByPageId } = get();
        for (const pageId of toFlush) {
          const strokes = strokesByPageId[pageId] ?? [];
          const objects = objectsByPageId[pageId] ?? [];
          await savePageContentAtomic({
            version: 1,
            pageId,
            strokes,
            objects,
            updatedAt: Date.now(),
          });
          await notesDb.updatePageMeta(pageId, { strokeCount: strokes.length });
        }
        set({ saveStatus: dirtyPageIds.size > 0 ? 'dirty' : 'saved' });
      } catch {
        for (const id of toFlush) dirtyPageIds.add(id);
        set({ saveStatus: 'dirty' });
      }
    },

    loadAllPagesForExport: async () => {
      await get().flushSaveNow();
      const { pages, strokesByPageId, objectsByPageId, loadedPageIds } = get();
      const result: Record<string, PageContent> = {};

      for (const page of pages) {
        if (loadedPageIds[page.id]) {
          result[page.id] = {
            version: 1,
            pageId: page.id,
            strokes: strokesByPageId[page.id] ?? [],
            objects: objectsByPageId[page.id] ?? [],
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
