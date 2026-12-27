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

// Keep only the focused page in memory. Ignore late file reads after navigation.
// Coalesce preview changes so a single erase gesture doesn't flood every peer.
export function publish(notebookId: string, emit: (board: Board | null) => void) {
  let generation = 0,
    key = '',
    items: CanvasObject[] | undefined,
    board: Board | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    timer = undefined;
    const s = useEditorStore.getState();
    const p = s.pages[s.currentPageIndex];
    if (!p || s.isLoadingNotebook || s.notebook?.id !== notebookId || !s.loadedPageIds[p.id]) {
      if (key) {
        key = '';
        generation++;
        board = null;
        emit(null);
      }
      return;
    }
    const objects = s.objectsByPageId[p.id] ?? emptyObjects;
    const next = JSON.stringify([
      p.id,
      s.currentPageIndex,
      p.background,
      p.templateId,
      p.width,
      p.height,
      p.rotation,
      p.lineSpacing,
      p.pdfImagePath,
    ]);
    if (key !== next || items !== objects) {
      const token = ++generation;
      key = next;
      items = objects;
      if (board && board.page.id !== p.id) emit(null);
      board = null;
      void prepare(p, objects, s.currentPageIndex + 1).then((prepared) => {
        if (token !== generation) return;
        board = prepared;
        refresh();
      });
    } else if (board) {
      const strokes = s.strokesByPageId[p.id] ?? emptyStrokes;
      if (strokes !== board.strokes || !board.strokes.length) {
        board = { ...board, strokes };
        emit(board);
      }
    }
  };
  const unsubscribe = useEditorStore.subscribe((s, prev) => {
    if (
      s.pages === prev.pages &&
      s.currentPageIndex === prev.currentPageIndex &&
      s.strokesByPageId === prev.strokesByPageId &&
      s.objectsByPageId === prev.objectsByPageId &&
      s.loadedPageIds === prev.loadedPageIds &&
      s.isLoadingNotebook === prev.isLoadingNotebook
    )
      return;
    if (!timer) timer = setTimeout(refresh, 55);
  });
  refresh();
  return () => {
    generation++;
    clearTimeout(timer);
    unsubscribe();
    emit(null);
  };
}
