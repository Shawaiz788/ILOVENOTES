/**
 * PDF Import & Lazy Page Rasterization Service for "I Love Notes".
 *
 * - Copies picked PDFs into permanent document storage (`ilovenotes/pdfs/`).
 * - Inspects true page dimensions via native `PdfPageRenderer` (Apple PDFKit on iOS,
 *   Android PdfRenderer on Android) with `pdf-lib` fallback.
 * - Lazily renders PDF pages to high-DPI PNG bitmaps (`ilovenotes/pdf_pages/`) on demand
 *   so even 100+ page textbooks import fast and stay memory-safe.
 */

import { saveBrowserPdf, inspectBrowserPdf, renderBrowserPdf } from '../../data/storage/browserPdf';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { PDFDocument } from 'pdf-lib';
import { Platform } from 'react-native';
import { notesDb } from '../../data/db/database';
import { createId } from '../../data/models/id';
import type { Notebook, PageMetadata } from '../../data/models/types';
import {
  isExistingNonEmptyFile,
  resolveCanonicalPdfPageImageUri,
  resolveManagedMediaUri,
  toPortableMediaPath,
} from '../../data/storage/mediaPaths';
import {
  copyIncomingPdf,
  getPdfInfo,
  renderPdfPageToPng,
  type PdfPageDimensions,
} from '../../modules/pdf-page-renderer';

const ROOT_FOLDER = 'ilovenotes';
const PDFS_FOLDER = 'pdfs';
const PDF_PAGES_FOLDER = 'pdf_pages';

function getPdfsDirectory(): Directory {
  const dir = new Directory(Paths.document, ROOT_FOLDER, PDFS_FOLDER);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

function getPdfPagesDirectory(): Directory {
  const dir = new Directory(Paths.document, ROOT_FOLDER, PDF_PAGES_FOLDER);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

function cleanPdfTitle(fileName?: string | null): string {
  if (!fileName) return 'Imported PDF';
  const stripped = fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return stripped || 'Imported PDF';
}

async function persistPickedPdfFile(sourceUri: string): Promise<string> {
  if (Platform.OS === 'web') {
    return saveBrowserPdf(sourceUri);
  }
  const pdfDir = getPdfsDirectory();
  const srcFile = new File(sourceUri);
  const destFile = new File(pdfDir, `${createId('pdf')}.pdf`);

  // Primary path: direct file copy into permanent document storage (`ilovenotes/pdfs/`)
  try {
    if (srcFile.exists) {
      await srcFile.copy(destFile, { overwrite: true });
    }
  } catch {
    // Fall through to byte-copy fallback (handles Android content:// or security-scoped URIs)
  }

  if (!isExistingNonEmptyFile(destFile.uri)) {
    try {
      const bytes = await srcFile.bytes();
      if (bytes.byteLength > 0) {
        await destFile.write(bytes);
      }
    } catch {
      // Handled by verification check below
    }
  }

  if (isExistingNonEmptyFile(destFile.uri)) {
    return resolveManagedMediaUri(destFile.uri) ?? destFile.uri;
  }

  throw new Error(
    'Unable to copy the selected PDF into permanent app storage. Please try importing it again.',
  );
}

async function inspectPdfPages(pdfUri: string): Promise<PdfPageDimensions[]> {
  if (Platform.OS === 'web') return inspectBrowserPdf(pdfUri);
  // 1. Prefer native PDFKit / PdfRenderer (handles rotated & encrypted PDFs accurately)
  try {
    const info = await getPdfInfo(pdfUri);
    if (info && info.pages.length > 0) {
      return info.pages;
    }
  } catch {
    // Fall back to pdf-lib inspection
  }

  // Fall back to pdf-lib if the native module is unavailable.
  try {
    const file = new File(pdfUri);
    if (file.exists) {
      const bytes = await file.bytes();
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();
      const dims: PdfPageDimensions[] = [];
      for (let i = 0; i < count; i++) {
        const p = doc.getPage(i);
        const { width, height } = p.getSize();
        dims.push({ width: Math.max(width, 200), height: Math.max(height, 200) });
      }
      if (dims.length > 0) return dims;
    }
  } catch {
    // Fallback to single A4 placeholder page
  }

  return [{ width: 595, height: 842 }];
}

const inFlightRenders = new Map<string, Promise<string | null>>();

/**
 * Synchronously validates whether a PDF page already has a readable, non-empty cached
 * PNG on disk — healing stale iOS sandbox UUIDs and falling back to the deterministic
 * `ilovenotes/pdf_pages/{pageId}.png` cache path if metadata was out of sync.
 *
 * Returns a live `file:///` URI when valid, or `null` when the page must be (re-)rendered.
 */
export function resolveExistingPdfPageImageUri(page: PageMetadata): string | null {
  if (Platform.OS === 'web') {
    return page.pdfImagePath ?? null;
  }
  if (!page.pdfSourcePath || page.pdfPageIndex === null || page.pdfPageIndex === undefined) {
    return null;
  }

  const healedImgUri = resolveManagedMediaUri(page.pdfImagePath);
  if (healedImgUri && isExistingNonEmptyFile(healedImgUri)) {
    return healedImgUri;
  }

  const canonicalUri = resolveCanonicalPdfPageImageUri(page.id);
  if (canonicalUri && isExistingNonEmptyFile(canonicalUri)) {
    return canonicalUri;
  }

  return null;
}

/**
 * Renders a PDF-backed page to a cached high-DPI PNG image on disk if not already rendered.
 * Heals stale sandbox UUIDs, verifies cached PNG files actually exist and are non-empty,
 * persists portable relative paths to SQLite, and deduplicates concurrent renders per pageId.
 */
export async function renderAndCachePdfPage(page: PageMetadata): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (page.pdfImagePath) return page.pdfImagePath;
    if (!page.pdfSourcePath || page.pdfPageIndex == null) return null;
    const existing = inFlightRenders.get(page.id);
    if (existing) return existing;
    const task = renderBrowserPdf(page.pdfSourcePath, page.pdfPageIndex)
      .catch(() => null)
      .finally(() => inFlightRenders.delete(page.id));
    inFlightRenders.set(page.id, task);
    return task;
  }
  if (!page.pdfSourcePath || page.pdfPageIndex === null || page.pdfPageIndex === undefined) {
    return null;
  }

  const livePdfSourceUri = resolveManagedMediaUri(page.pdfSourcePath);
  if (!livePdfSourceUri) return null;

  // Fast path: cached PNG already exists on disk and is non-empty
  const existingValidUri = resolveExistingPdfPageImageUri({
    ...page,
    pdfSourcePath: livePdfSourceUri,
  });
  if (existingValidUri) {
    const portableImgPath = toPortableMediaPath(existingValidUri);
    const portableSrcPath = toPortableMediaPath(livePdfSourceUri);
    if (!page.pdfImagePath || toPortableMediaPath(page.pdfImagePath) !== portableImgPath) {
      void notesDb
        .updatePageMeta(page.id, {
          pdfImagePath: portableImgPath,
          pdfSourcePath: portableSrcPath,
        })
        .catch(() => {});
    }
    return existingValidUri;
  }

  const existingPromise = inFlightRenders.get(page.id);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<string | null> => {
    try {
      const outDir = getPdfPagesDirectory();
      const outFile = new File(outDir, `${page.id}.png`);
      const rendered = await renderPdfPageToPng(
        livePdfSourceUri,
        page.pdfPageIndex!,
        outFile.uri,
        2048,
      );
      if (!rendered?.uri) return null;

      const liveOutUri = resolveManagedMediaUri(rendered.uri) ?? outFile.uri;
      if (!isExistingNonEmptyFile(liveOutUri)) {
        return null;
      }

      const portableImgPath = toPortableMediaPath(liveOutUri);
      const portableSrcPath = toPortableMediaPath(livePdfSourceUri);
      await notesDb.updatePageMeta(page.id, {
        pdfImagePath: portableImgPath,
        pdfSourcePath: portableSrcPath,
      });
      return liveOutUri;
    } catch {
      return null;
    } finally {
      inFlightRenders.delete(page.id);
    }
  })();

  inFlightRenders.set(page.id, task);
  return task;
}

/**
 * Opens the system Document Picker for a PDF file, creates a new Notebook containing
 * all pages of the PDF (preserving each page's true dimensions), eagerly renders
 * the first 3 pages for instant display, and returns the created Notebook.
 */
export async function pickAndImportPdfAsNotebook(
  folderId: string | null,
): Promise<Notebook | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    base64: false,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return null;
  }

  const asset = picked.assets[0]!;
  return createPdfNotebook(await persistPickedPdfFile(asset.uri), asset.name, folderId);
}

export async function importIncomingPdf(
  uri: string,
  name: string,
  folderId: string | null = null,
): Promise<Notebook> {
  const destination = new File(getPdfsDirectory(), `${createId('pdf')}.pdf`);
  await copyIncomingPdf(uri, destination.uri);
  return createPdfNotebook(destination.uri, name, folderId);
}

async function createPdfNotebook(
  persistedPdfUri: string,
  name: string,
  folderId: string | null,
): Promise<Notebook> {
  const portablePdfSourcePath = toPortableMediaPath(persistedPdfUri);
  const pageDims = await inspectPdfPages(persistedPdfUri);

  await notesDb.init();
  const title = cleanPdfTitle(name);
  const { notebook, firstPage } = await notesDb.createNotebook({
    title,
    coverId: 'midnight_ink',
    folderId,
    paperSize: 'a4',
    defaultTemplateId: 'lined',
    defaultPaperBackground: 'white',
  });

  // Replace the default initial blank page with the imported PDF pages
  const createdPages: PageMetadata[] = [];
  for (let i = 0; i < pageDims.length; i++) {
    const dim = pageDims[i]!;
    const added = await notesDb.addPage(notebook.id, {
      afterIndex: i === 0 ? 0 : i,
      templateId: 'blank',
      background: 'white',
      paperSize: 'a4',
      width: dim.width,
      height: dim.height,
      pdfSourcePath: portablePdfSourcePath,
      pdfPageIndex: i,
      pdfImagePath: null,
    });
    createdPages.push(added);
  }

  // Remove the placeholder initial page now that real PDF pages exist
  if (createdPages.length > 0) {
    await notesDb.deletePage(firstPage.id);
  }

  // Eagerly render the first 3 pages so the notebook opens crisply immediately
  const eagerBatch = createdPages.slice(0, 3);
  if (Platform.OS !== 'web') await Promise.all(eagerBatch.map((p) => renderAndCachePdfPage(p)));

  return (await notesDb.getNotebook(notebook.id)) ?? notebook;
}

/**
 * Picks a PDF file and inserts all of its pages into an existing notebook
 * right after `afterIndex` (or at the end if omitted).
 */
export async function pickAndAppendPdfToNotebook(
  notebookId: string,
  afterIndex?: number,
): Promise<PageMetadata[]> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    base64: false,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return [];
  }

  const asset = picked.assets[0]!;
  const persistedPdfUri = await persistPickedPdfFile(asset.uri);
  const portablePdfSourcePath = toPortableMediaPath(persistedPdfUri);
  const pageDims = await inspectPdfPages(persistedPdfUri);

  await notesDb.init();
  const inserted: PageMetadata[] = [];
  let cursor = afterIndex;

  for (let i = 0; i < pageDims.length; i++) {
    const dim = pageDims[i]!;
    const added = await notesDb.addPage(notebookId, {
      afterIndex: cursor,
      templateId: 'blank',
      background: 'white',
      paperSize: 'a4',
      width: dim.width,
      height: dim.height,
      pdfSourcePath: portablePdfSourcePath,
      pdfPageIndex: i,
      pdfImagePath: null,
    });
    inserted.push(added);
    cursor = added.pageIndex;
  }

  // Eagerly render the first 2 inserted PDF pages
  if (Platform.OS !== 'web')
    await Promise.all(inserted.slice(0, 2).map((p) => renderAndCachePdfPage(p)));
  return inserted;
}
