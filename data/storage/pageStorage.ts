/**
 * Crash-safe local page storage using expo-file-system (SDK 58 File/Directory API).
 *
 * Write-Ahead Strategy:
 * 1. Serialize strokes + objects into our compact delta-encoded `.ilnp` payload.
 * 2. Write payload to `{pageId}.ilnp.wal` first.
 * 3. Atomically move `.wal` over `{pageId}.ilnp` (`overwrite: true`).
 * If the OS kills the app mid-write, the last committed `.ilnp` remains intact,
 * or recovery reads `.wal` if the primary file hasn't been committed yet.
 */

import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { PageContent } from '../models/types';
import { deserializePageContent, serializePageContent } from '../../engine/ink/serializer';
import { normalizeCanvasObjectsMediaUris } from './mediaPaths';

const PAGES_FOLDER = 'pages';
const ROOT_FOLDER = 'ilovenotes';
const WEB_PREFIX = 'iln_page_';

const memoryFallback = new Map<string, string>();

export function browserPageSnapshot(pageId: string) {
  const key = WEB_PREFIX + pageId;
  return memoryFallback.get(key) ?? window.localStorage.getItem(key);
}

function getPagesDirectory(): Directory {
  const dir = new Directory(Paths.document, ROOT_FOLDER, PAGES_FOLDER);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export function getPageFilePath(pageId: string): string {
  if (Platform.OS === 'web') {
    return `${WEB_PREFIX}${pageId}`;
  }
  const dir = getPagesDirectory();
  return new File(dir, `${pageId}.ilnp`).uri;
}

function hydrateLoadedPageContent(content: PageContent): PageContent {
  if (Platform.OS === 'web' || content.objects.length === 0) {
    return content;
  }
  const healedObjects = normalizeCanvasObjectsMediaUris(content.objects, 'live');
  if (healedObjects === content.objects) {
    return content;
  }
  return { ...content, objects: healedObjects };
}

export async function savePageContentAtomic(content: PageContent, requireStorage=false): Promise<string> {
  const contentToPersist: PageContent =
    Platform.OS === 'web' || content.objects.length === 0
      ? content
      : {
          ...content,
          objects: normalizeCanvasObjectsMediaUris(content.objects, 'portable'),
        };
  const serialized = serializePageContent(contentToPersist);

  if (Platform.OS === 'web') {
    const key = `${WEB_PREFIX}${content.pageId}`;
    memoryFallback.set(key, serialized);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, serialized);
      } else if (requireStorage) throw Error('Storage unavailable');
    } catch {
      if(requireStorage) throw Error('Unable to save page');
    }
    return key;
  }

  const dir = getPagesDirectory();
  const walFile = new File(dir, `${content.pageId}.ilnp.wal`);
  const primaryFile = new File(dir, `${content.pageId}.ilnp`);

  await walFile.write(serialized);
  await walFile.move(primaryFile, { overwrite: true });

  return primaryFile.uri;
}

export async function loadPageContent(pageId: string): Promise<PageContent> {
  if (Platform.OS === 'web') {
    const key = `${WEB_PREFIX}${pageId}`;
    let raw = memoryFallback.get(key) ?? null;
    if (!raw && typeof window !== 'undefined' && window.localStorage) {
      try {
        raw = window.localStorage.getItem(key);
      } catch {
        raw = null;
      }
    }
    if (!raw) {
      return createEmptyPageContent(pageId);
    }
    try {
      return deserializePageContent(raw, pageId);
    } catch {
      return createEmptyPageContent(pageId);
    }
  }

  const dir = getPagesDirectory();
  const primaryFile = new File(dir, `${pageId}.ilnp`);
  const walFile = new File(dir, `${pageId}.ilnp.wal`);

  if (primaryFile.exists) {
    try {
      const raw = await primaryFile.text();
      return hydrateLoadedPageContent(deserializePageContent(raw, pageId));
    } catch {
      // Fall through to WAL recovery if primary was somehow damaged
    }
  }

  if (walFile.exists) {
    try {
      const raw = await walFile.text();
      const recovered = hydrateLoadedPageContent(deserializePageContent(raw, pageId));
      // Promote recovered WAL to primary
      await walFile.move(primaryFile, { overwrite: true });
      return recovered;
    } catch {
      return createEmptyPageContent(pageId);
    }
  }

  return createEmptyPageContent(pageId);
}

export async function duplicatePageContentFile(
  sourcePageId: string,
  targetPageId: string,
): Promise<string> {
  const source = await loadPageContent(sourcePageId);
  return savePageContentAtomic({
    ...source,
    pageId: targetPageId,
    updatedAt: Date.now(),
  });
}

export async function deletePageContentFile(pageId: string): Promise<void> {
  if (Platform.OS === 'web') {
    const key = `${WEB_PREFIX}${pageId}`;
    memoryFallback.delete(key);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore
    }
    return;
  }

  const dir = getPagesDirectory();
  const primaryFile = new File(dir, `${pageId}.ilnp`);
  const walFile = new File(dir, `${pageId}.ilnp.wal`);

  if (primaryFile.exists) {
    primaryFile.delete();
  }
  if (walFile.exists) {
    walFile.delete();
  }
}

export function createEmptyPageContent(pageId: string): PageContent {
  return {
    version: 1,
    pageId,
    strokes: [],
    objects: [],
    updatedAt: Date.now(),
  };
}
