/**
 * Portable media path & sandbox-healing helpers for "I Love Notes".
 *
 * On iOS (and across app updates/reinstalls), the application sandbox container UUID
 * changes between launches (`.../Containers/Data/Application/<UUID>/Documents/...`).
 * Storing full absolute `file://` URIs in SQLite or `.ilnp` page files causes imported
 * PDFs, cached PDF page bitmaps, and inserted photos to break on the next launch.
 *
 * Strategy:
 * - **At rest (SQLite / `.ilnp`)**: Store portable paths relative to `Paths.document`
 *   (e.g., `ilovenotes/pdfs/pdf_123.pdf`, `ilovenotes/pdf_pages/pg_123.png`,
 *   `ilovenotes/media/img_123.jpg`, `ilovenotes/images/img_123.jpg`).
 * - **At runtime**: Resolve BOTH portable relative paths AND legacy stale absolute
 *   sandbox URIs (from older databases/files) back to the CURRENT live `Paths.document`
 *   `file:///` URI so Skia `useImage`, React Native `<Image>`, `expo-file-system`,
 *   native `PdfPageRenderer`, and `pdf-lib` export always read valid live files.
 */

import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { CanvasObject } from '../models/types';

export const MANAGED_ROOT_FOLDER = 'ilovenotes';

export const MANAGED_MEDIA_SUBFOLDERS = [
  'pdfs',
  'pdf_pages',
  'media',
  'images',
  'pages',
  'stickers',
] as const;

export type ManagedMediaSubfolder = (typeof MANAGED_MEDIA_SUBFOLDERS)[number];

const NON_FILE_SCHEME_RE = /^(?:https?|data|blob|content|asset|ph|assets-library):/i;

const MANAGED_RELATIVE_RE =
  /(?:^|\/)(ilovenotes\/(?:pdfs|pdf_pages|media|images|pages|stickers)\/[^?#]+)$/;

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function normalizeBaseDocumentUri(baseUri: string): string {
  let trimmed = baseUri.trim().replace(/\\/g, '/');
  if (!trimmed.startsWith('file://')) {
    const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    trimmed = `file://${withLeadingSlash}`;
  }
  // Ensure `file:///` triple-slash for POSIX absolute paths
  if (/^file:\/\/\/?[^/]/.test(trimmed) && !trimmed.startsWith('file:///')) {
    trimmed = `file:///${trimmed.slice('file://'.length)}`;
  }
  return trimmed.replace(/\/+$/, '') + '/';
}

/**
 * Safely returns the current live `Paths.document` URI on native platforms,
 * or `null` on Web / mocked test environments where `Paths.document.uri` is unavailable.
 */
export function getCurrentDocumentBaseUri(): string | null {
  if (Platform.OS === 'web') {
    return null;
  }
  try {
    const doc = Paths?.document as { uri?: unknown } | string | undefined;
    if (typeof doc === 'string' && doc.trim().length > 0) {
      return doc;
    }
    if (doc && typeof doc === 'object' && typeof doc.uri === 'string' && doc.uri.trim().length > 0) {
      return doc.uri;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts a normalized portable relative path (e.g. `ilovenotes/pdfs/pdf_123.pdf`)
 * from either:
 * - an already-relative managed path (`ilovenotes/pdfs/pdf_123.pdf`), OR
 * - a live or stale absolute sandbox URI (`file:///var/mobile/Containers/Data/Application/<OLD-UUID>/Documents/ilovenotes/pdfs/pdf_123.pdf`,
 *   `file:///data/user/0/com.ilovenotes.app/files/ilovenotes/pdf_pages/pg_1.png`, etc.).
 *
 * Returns `null` for empty values, external schemes (`http:`, `https:`, `data:`, `content:`, etc.),
 * non-managed paths (e.g. temporary cache directories), or paths containing `..` traversal segments.
 */
export function extractManagedRelativePath(uriOrPath: string | null | undefined): string | null {
  if (!uriOrPath) return null;
  const trimmed = uriOrPath.trim();
  if (!trimmed || NON_FILE_SCHEME_RE.test(trimmed)) {
    return null;
  }

  // Strip query/hash fragments for filesystem matching and normalize separators
  const withoutFragment = trimmed.split(/[?#]/, 1)[0] ?? '';
  const normalizedSlashes = withoutFragment.replace(/\\/g, '/').replace(/\/+/g, '/');

  const match = normalizedSlashes.match(MANAGED_RELATIVE_RE);
  if (!match?.[1]) {
    return null;
  }

  const rawSegments = match[1].split('/');
  const cleanSegments: string[] = [];
  for (const seg of rawSegments) {
    if (!seg || seg === '.' || seg === '..') {
      return null;
    }
    const decoded = safeDecodeSegment(seg);
    if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      return null;
    }
    cleanSegments.push(decoded);
  }

  if (cleanSegments.length < 3) {
    return null;
  }

  return cleanSegments.join('/');
}

/**
 * Returns true if the given path or URI points to a managed app asset under `ilovenotes/`.
 */
export function isManagedMediaPath(uriOrPath: string | null | undefined): boolean {
  return extractManagedRelativePath(uriOrPath) !== null;
}

/**
 * Converts a managed app file URI (absolute or already relative) to a portable
 * relative path suitable for SQLite or `.ilnp` persistence.
 * Non-managed URIs (external URLs, web keys, etc.) are returned unchanged.
 */
export function toPortableMediaPath(uriOrPath: string | null | undefined): string | null {
  if (!uriOrPath) return null;
  const trimmed = uriOrPath.trim();
  if (!trimmed) return null;
  const managedRel = extractManagedRelativePath(trimmed);
  return managedRel ?? trimmed;
}

/**
 * Resolves a stored relative path OR legacy stale absolute sandbox URI into a live
 * `file:///` URI anchored to the current `Paths.document` directory.
 *
 * Pass `documentBaseUri` explicitly in unit tests to deterministically verify
 * sandbox UUID rotation and cross-platform path resolution.
 */
export function resolveManagedMediaUri(
  storedPathOrUri: string | null | undefined,
  documentBaseUri?: string | null,
): string | null {
  if (!storedPathOrUri) return null;
  const trimmed = storedPathOrUri.trim();
  if (!trimmed) return null;

  const managedRel = extractManagedRelativePath(trimmed);
  if (!managedRel) {
    return trimmed;
  }

  const base =
    documentBaseUri !== undefined ? documentBaseUri : getCurrentDocumentBaseUri();
  if (!base || !base.trim()) {
    return trimmed;
  }

  const encodedRel = managedRel
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  return `${normalizeBaseDocumentUri(base)}${encodedRel}`;
}

/**
 * Returns the portable relative path for a page's canonical cached PDF bitmap PNG.
 */
export function getCanonicalPdfPageImagePath(pageId: string): string {
  return `${MANAGED_ROOT_FOLDER}/pdf_pages/${pageId}.png`;
}

/**
 * Resolves the live `file:///` URI for a page's canonical cached PDF bitmap PNG.
 */
export function resolveCanonicalPdfPageImageUri(
  pageId: string,
  documentBaseUri?: string | null,
): string | null {
  return resolveManagedMediaUri(getCanonicalPdfPageImagePath(pageId), documentBaseUri);
}

/**
 * Synchronously checks whether a local file URI exists on disk and is non-empty.
 * Safely returns `false` on Web, invalid paths, missing files, or corrupt 0-byte files.
 */
export function isExistingNonEmptyFile(uriOrPath: string | null | undefined): boolean {
  if (!uriOrPath || Platform.OS === 'web') {
    return false;
  }
  const liveUri = resolveManagedMediaUri(uriOrPath) ?? uriOrPath;
  if (!liveUri || NON_FILE_SCHEME_RE.test(liveUri)) {
    return false;
  }
  try {
    const file = new File(liveUri);
    if (!file.exists) {
      return false;
    }
    if (typeof file.size === 'number' && file.size <= 0) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure helper to convert managed media URIs inside `CanvasObject[]` (such as
 * `ImageObjectPayload.uri` under `ilovenotes/media/` or `ilovenotes/images/`)
 * between portable relative paths (for `.ilnp` disk persistence) and live
 * `file:///` URIs (for runtime Skia rendering and PDF export).
 *
 * Does not mutate input objects.
 */
export function normalizeCanvasObjectsMediaUris(
  objects: CanvasObject[],
  mode: 'portable' | 'live',
  documentBaseUri?: string | null,
): CanvasObject[] {
  if (objects.length === 0) return objects;

  let changed = false;
  const next = objects.map((obj) => {
    if (obj.type !== 'image' && obj.type !== 'sticker') {
      return obj;
    }
    const rawUri = obj.payload?.uri;
    if (typeof rawUri !== 'string' || rawUri.length === 0) {
      return obj;
    }
    const transformed =
      mode === 'portable'
        ? toPortableMediaPath(rawUri)
        : resolveManagedMediaUri(rawUri, documentBaseUri);

    if (!transformed || transformed === rawUri) {
      return obj;
    }
    changed = true;
    return {
      ...obj,
      payload: {
        ...obj.payload,
        uri: transformed,
      },
    };
  });

  return changed ? next : objects;
}
