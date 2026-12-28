import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import type { CanvasObject, PageMetadata, Stroke } from '../../data/models/types';
import { useEditorStore } from '../editor/editorStore';
import type { Board } from './protocol';

const emptyObjects: CanvasObject[] = [];
const emptyStrokes: Stroke[] = [];
const maxMedia = 8 * 1024 * 1024;
async function image(uri: string, remaining: number): Promise<string | null> {
  if (!uri || remaining <= 0) return null;
  try {
    let data = uri;
    if (Platform.OS !== 'web' && uri.startsWith('file:')) {
      const file = new File(uri);
      if (!file.exists || (file.size * 4) / 3 > remaining) return null;
      const mime = uri.endsWith('.png') ? 'png' : uri.endsWith('.webp') ? 'webp' : 'jpeg';
      data = 'data:image/' + mime + ';base64,' + (await file.base64());
    } else if (Platform.OS === 'web' && uri.startsWith('blob:')) {
      const blob = await (await fetch(uri)).blob();
      if ((blob.size * 4) / 3 > remaining) return null;
      data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
      });
    }
    return data.length <= remaining && /^data:image\/(jpeg|png|webp);base64,/i.test(data)
      ? data
      : null;
  } catch {
    return null;
  }
}

async function prepare(
  source: PageMetadata,
  items: CanvasObject[],
  number: number,
): Promise<Board> {
  const pdfImagePath = source.pdfImagePath ? await image(source.pdfImagePath, maxMedia) : null;
  let remaining = maxMedia - (pdfImagePath?.length ?? 0);
  let missing = !!source.pdfSourcePath && !pdfImagePath;
  const objects: CanvasObject[] = [];
  for (const obj of items) {
    if (obj.type === 'image') {
      // Do not reveal hidden portions of cropped images.
      const uri = obj.payload.crop ? null : await image(String(obj.payload.uri), remaining);
      if (!uri) {
        missing = true;
        continue;
      }
      remaining -= uri.length;
      objects.push({
        ...obj,
        payload: { uri, aspectRatio: obj.payload.aspectRatio, rotation: obj.payload.rotation },
      });
    } else if (['shape', 'table', 'sticker'].includes(obj.type)) objects.push(obj);
    else missing = true;
  }
  const { id, templateId, paperSize, width, height, background, rotation, lineSpacing } = source;
  const page: PageMetadata = {
    id,
    templateId,
    paperSize,
    width,
    height,
    background,
    rotation,
    lineSpacing,
    pdfImagePath,
    notebookId: 'shared',
    pageIndex: 0,
    strokeCount: 0,
    dataPath: '',
    thumbnailPath: null,
    updatedAt: 0,
  };
  return { page, number, objects, missing, strokes: [] };
}

// Prepare media once per page revision. Load uncached pages one at a time.
export function publish(
  notebookId: string,
  emit: (board: Board | null) => void,
  layout: (ids: string[], focus: string, notebookId: string) => void,
  warn: () => void,
) {
  const cache = new Map<string, { key: string; items: CanvasObject[]; board?: Board }>();
  const attempted = new Set<string>();
  let stopped = false,
    loading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule() {
    if (!stopped && !timer) timer = setTimeout(refresh, 40);
  }
  function refresh() {
    timer = undefined;
    const s = useEditorStore.getState();
    if (stopped || s.isLoadingNotebook || s.notebook?.id !== notebookId) return;
    const ids = s.pages.map((p) => p.id);
    const positions = new Map(ids.map((id, i) => [id, i + 1]));
    const focus = ids[s.currentPageIndex] ?? ids[0] ?? '';
    layout(ids, focus, notebookId);
    for (const id of cache.keys()) if (!positions.has(id)) cache.delete(id);
    const ordered = [s.pages[s.currentPageIndex], ...s.pages.filter((p) => p.id !== focus)];
    for (const p of ordered) {
      if (!p) continue;
      if (!s.loadedPageIds[p.id] || (p.pdfSourcePath && !p.pdfImagePath)) {
        if (!loading && !attempted.has(p.id)) {
          attempted.add(p.id);
          loading = true;
          void s
            .ensurePageLoaded(p.id)
            .catch(() => {
              if (!stopped) warn();
            })
            .finally(() => {
              loading = false;
              schedule();
            });
        }
        if (!s.loadedPageIds[p.id]) continue;
      }
      const objects = s.objectsByPageId[p.id] ?? emptyObjects;
      const key = JSON.stringify([
        p.background,
        p.templateId,
        p.paperSize,
        p.width,
        p.height,
        p.rotation,
        p.lineSpacing,
        p.pdfImagePath,
      ]);
      const prev = cache.get(p.id);
      const number = positions.get(p.id)!;
      if (!prev || prev.key !== key || prev.items !== objects) {
        const entry: { key: string; items: CanvasObject[]; board?: Board } = {
          key,
          items: objects,
        };
        cache.set(p.id, entry);
        void prepare(p, objects, number)
          .then((board) => {
            const latest = useEditorStore.getState();
            if (
              stopped ||
              cache.get(p.id) !== entry ||
              latest.notebook?.id !== notebookId ||
              !latest.pages.some((x) => x.id === p.id)
            )
              return;
            entry.board = { ...board, strokes: latest.strokesByPageId[p.id] ?? emptyStrokes };
            emit(entry.board);
          })
          .catch(() => {
            if (!stopped) warn();
          });
      } else if (prev.board) {
        const strokes = s.strokesByPageId[p.id] ?? emptyStrokes;
        if (prev.board.strokes !== strokes || prev.board.number !== number) {
          prev.board = { ...prev.board, strokes, number };
          emit(prev.board);
        }
      }
    }
  }
  const unsubscribe = useEditorStore.subscribe((s, prev) => {
    if (
      s.pages !== prev.pages ||
      s.currentPageIndex !== prev.currentPageIndex ||
      s.strokesByPageId !== prev.strokesByPageId ||
      s.objectsByPageId !== prev.objectsByPageId ||
      s.loadedPageIds !== prev.loadedPageIds ||
      s.isLoadingNotebook !== prev.isLoadingNotebook
    )
      schedule();
  });
  refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    emit(null);
  };
}
