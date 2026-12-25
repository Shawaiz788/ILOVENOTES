import type { CanvasObject, Notebook, PageMetadata } from '../data/models/types';

// In-memory virtual filesystem for testing stale sandbox UUID healing and PDF cache recovery
let mockDocBaseUri =
  'file:///var/mobile/Containers/Data/Application/NEW-UUID-9999/Documents/';
const mockExistingFiles = new Map<string, number>();

function joinMockPath(...parts: (string | { uri: string })[]): string {
  const strings = parts.map((p) => (typeof p === 'string' ? p : p.uri));
  const [first = '', ...rest] = strings;
  if (rest.length === 0) return first;
  const cleanedFirst = first.replace(/\/+$/, '');
  const cleanedRest = rest.map((s) => s.replace(/^\/+|\/+$/g, '')).filter(Boolean);
  return `${cleanedFirst}/${cleanedRest.join('/')}`;
}

jest.mock('expo-file-system', () => {
  class MockDirectory {
    uri: string;
    constructor(...uris: (string | { uri: string })[]) {
      const joined = joinMockPath(...uris);
      this.uri = joined.endsWith('/') ? joined : `${joined}/`;
    }
    get exists() {
      return true;
    }
    create() {
      // no-op
    }
  }

  class MockFile {
    uri: string;
    constructor(...uris: (string | { uri: string })[]) {
      this.uri = joinMockPath(...uris);
    }
    get exists() {
      return mockExistingFiles.has(this.uri);
    }
    get size() {
      return mockExistingFiles.get(this.uri) ?? 0;
    }
    async text() {
      return '';
    }
    async write() {
      mockExistingFiles.set(this.uri, 1024);
    }
    async move() {
      // no-op
    }
    async copy(dest: MockFile) {
      mockExistingFiles.set(dest.uri, 2048);
    }
  }

  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: {
      get document() {
        return { uri: mockDocBaseUri };
      },
      get cache() {
        return { uri: 'file:///var/mobile/Containers/Data/Application/NEW-UUID-9999/Library/Caches/' };
      },
    },
  };
});

const mockUpdatePageMeta = jest.fn().mockResolvedValue(undefined);
const mockGetNotebook = jest.fn();
const mockListPages = jest.fn();
const mockDbInit = jest.fn().mockResolvedValue(undefined);

jest.mock('../data/db/database', () => ({
  notesDb: {
    init: (...args: unknown[]) => mockDbInit(...args),
    getNotebook: (...args: unknown[]) => mockGetNotebook(...args),
    listPages: (...args: unknown[]) => mockListPages(...args),
    updatePageMeta: (...args: unknown[]) => mockUpdatePageMeta(...args),
    addPage: jest.fn(),
  },
}));

const mockRenderPdfPageToPng = jest.fn();

jest.mock('../modules/pdf-page-renderer', () => ({
  getPdfInfo: jest.fn(),
  renderPdfPageToPng: (...args: unknown[]) => mockRenderPdfPageToPng(...args),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

import {
  extractManagedRelativePath,
  getCanonicalPdfPageImagePath,
  isExistingNonEmptyFile,
  isManagedMediaPath,
  normalizeCanvasObjectsMediaUris,
  resolveCanonicalPdfPageImageUri,
  resolveManagedMediaUri,
  toPortableMediaPath,
} from '../data/storage/mediaPaths';
import {
  renderAndCachePdfPage,
  resolveExistingPdfPageImageUri,
} from '../features/pdf/pdfImporter';
import { useEditorStore } from '../features/editor/editorStore';

const OLD_IOS_DOC_URI =
  'file:///var/mobile/Containers/Data/Application/11111111-2222-3333-4444-555555555555/Documents/';
const NEW_IOS_DOC_URI =
  'file:///var/mobile/Containers/Data/Application/AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE/Documents/';
const ANDROID_DOC_URI = 'file:///data/user/0/com.ilovenotes.app/files/';

describe('Portable Media Paths & iOS Container UUID Healing', () => {
  beforeEach(() => {
    mockExistingFiles.clear();
    mockDocBaseUri = NEW_IOS_DOC_URI;
    mockUpdatePageMeta.mockClear();
    mockGetNotebook.mockReset();
    mockListPages.mockReset();
    mockRenderPdfPageToPng.mockReset();
  });

  test('converts absolute iOS/Android managed URIs into portable relative paths', () => {
    expect(
      toPortableMediaPath(`${OLD_IOS_DOC_URI}ilovenotes/pdfs/pdf_101.pdf`),
    ).toBe('ilovenotes/pdfs/pdf_101.pdf');

    expect(
      toPortableMediaPath(`${OLD_IOS_DOC_URI}ilovenotes/pdf_pages/pg_202.png`),
    ).toBe('ilovenotes/pdf_pages/pg_202.png');

    expect(
      toPortableMediaPath(`${OLD_IOS_DOC_URI}ilovenotes/media/img_303.jpg`),
    ).toBe('ilovenotes/media/img_303.jpg');

    expect(
      toPortableMediaPath(`${OLD_IOS_DOC_URI}ilovenotes/images/img_404.png`),
    ).toBe('ilovenotes/images/img_404.png');

    expect(
      toPortableMediaPath(`${ANDROID_DOC_URI}ilovenotes/pdfs/lecture.pdf`),
    ).toBe('ilovenotes/pdfs/lecture.pdf');

    // Already portable paths stay idempotent
    expect(toPortableMediaPath('ilovenotes/pdfs/pdf_101.pdf')).toBe(
      'ilovenotes/pdfs/pdf_101.pdf',
    );
  });

  test('heals legacy stale iOS sandbox container UUID URIs to the current live Paths.document', () => {
    const stalePdfUri = `${OLD_IOS_DOC_URI}ilovenotes/pdfs/pdf_abc.pdf`;
    const stalePngUri = `${OLD_IOS_DOC_URI}ilovenotes/pdf_pages/pg_abc.png`;
    const staleImgUri = `${OLD_IOS_DOC_URI}ilovenotes/images/photo_1.jpg`;
    const staleMediaUri = `${OLD_IOS_DOC_URI}ilovenotes/media/photo_2.png`;

    expect(resolveManagedMediaUri(stalePdfUri, NEW_IOS_DOC_URI)).toBe(
      `${NEW_IOS_DOC_URI}ilovenotes/pdfs/pdf_abc.pdf`,
    );
    expect(resolveManagedMediaUri(stalePngUri, NEW_IOS_DOC_URI)).toBe(
      `${NEW_IOS_DOC_URI}ilovenotes/pdf_pages/pg_abc.png`,
    );
    expect(resolveManagedMediaUri(staleImgUri, NEW_IOS_DOC_URI)).toBe(
      `${NEW_IOS_DOC_URI}ilovenotes/images/photo_1.jpg`,
    );
    expect(resolveManagedMediaUri(staleMediaUri, NEW_IOS_DOC_URI)).toBe(
      `${NEW_IOS_DOC_URI}ilovenotes/media/photo_2.png`,
    );
  });

  test('resolves portable relative paths cleanly across iOS Simulator, iOS device, and Android bases', () => {
    const simBase =
      'file:///Users/Jane%20Doe/Library/Developer/CoreSimulator/Devices/DEV-1/data/Containers/Data/Application/NEW-UUID/Documents';

    expect(resolveManagedMediaUri('ilovenotes/pdfs/pdf_1.pdf', simBase)).toBe(
      `${simBase}/ilovenotes/pdfs/pdf_1.pdf`,
    );
    expect(
      resolveManagedMediaUri('ilovenotes/pdf_pages/pg_1.png', ANDROID_DOC_URI),
    ).toBe(`${ANDROID_DOC_URI}ilovenotes/pdf_pages/pg_1.png`);

    // Handles spaces and percent-encoded filenames without double-encoding
    expect(
      resolveManagedMediaUri(
        `${OLD_IOS_DOC_URI}ilovenotes/media/my%20note%20photo.jpg`,
        NEW_IOS_DOC_URI,
      ),
    ).toBe(`${NEW_IOS_DOC_URI}ilovenotes/media/my%20note%20photo.jpg`);
  });

  test('preserves external/non-managed URIs untouched and blocks path traversal', () => {
    expect(toPortableMediaPath('https://cdn.example.com/ilovenotes/pdfs/x.pdf')).toBe(
      'https://cdn.example.com/ilovenotes/pdfs/x.pdf',
    );
    expect(
      resolveManagedMediaUri(
        'https://cdn.example.com/ilovenotes/pdfs/x.pdf',
        NEW_IOS_DOC_URI,
      ),
    ).toBe('https://cdn.example.com/ilovenotes/pdfs/x.pdf');

    expect(isManagedMediaPath('data:image/png;base64,iVBORw0KGgo=')).toBe(false);
    expect(isManagedMediaPath('content://com.android.providers/document/12')).toBe(false);
    expect(extractManagedRelativePath('ilovenotes/pdfs/../../etc/passwd')).toBeNull();
    expect(toPortableMediaPath(null)).toBeNull();
    expect(resolveManagedMediaUri(undefined, NEW_IOS_DOC_URI)).toBeNull();
  });

  test('normalizes and heals ImageObjectPayload.uri in CanvasObjects without mutating originals', () => {
    const objects: CanvasObject[] = [
      {
        id: 'obj_img_1',
        type: 'image',
        transform: { x: 10, y: 20, width: 200, height: 150, rotation: 0 },
        payload: {
          uri: `${OLD_IOS_DOC_URI}ilovenotes/media/img_1.jpg`,
          aspectRatio: 1.33,
        },
      },
      {
        id: 'obj_img_2',
        type: 'image',
        transform: { x: 40, y: 80, width: 180, height: 180, rotation: 0 },
        payload: {
          uri: 'ilovenotes/images/img_2.png',
          aspectRatio: 1,
        },
      },
      {
        id: 'obj_tbl_1',
        type: 'table',
        transform: { x: 10, y: 200, width: 300, height: 100, rotation: 0 },
        payload: { rows: 2, cols: 2, headerRow: true, borderColor: '#000', headerFill: '#eee', cells: [['a', 'b'], ['c', 'd']] },
      },
    ];

    const portable = normalizeCanvasObjectsMediaUris(objects, 'portable');
    expect(portable[0]!.payload.uri).toBe('ilovenotes/media/img_1.jpg');
    expect(portable[1]!.payload.uri).toBe('ilovenotes/images/img_2.png');
    expect(portable[2]).toBe(objects[2]);
    // Input must remain unmutated
    expect(objects[0]!.payload.uri).toBe(`${OLD_IOS_DOC_URI}ilovenotes/media/img_1.jpg`);

    // Healing both legacy stale UUID and portable relative path to NEW_IOS_DOC_URI
    const healed = normalizeCanvasObjectsMediaUris(objects, 'live', NEW_IOS_DOC_URI);
    expect(healed[0]!.payload.uri).toBe(`${NEW_IOS_DOC_URI}ilovenotes/media/img_1.jpg`);
    expect(healed[1]!.payload.uri).toBe(`${NEW_IOS_DOC_URI}ilovenotes/images/img_2.png`);
  });

  test('detects missing or 0-byte cached PNGs and re-renders from healed pdfSourcePath on notebook reopen', async () => {
    const livePdfUri = `${NEW_IOS_DOC_URI}ilovenotes/pdfs/pdf_book.pdf`;
    const livePng0 = `${NEW_IOS_DOC_URI}ilovenotes/pdf_pages/pg_0.png`;
    const livePng1 = `${NEW_IOS_DOC_URI}ilovenotes/pdf_pages/pg_1.png`;

    // Simulate post-relaunch disk state:
    // - Source PDF exists under NEW container UUID
    // - pg_0.png exists (healed!)
    // - pg_1.png is MISSING (e.g. cache deleted or corrupt 0-byte file!)
    mockExistingFiles.set(livePdfUri, 500_000);
    mockExistingFiles.set(livePng0, 120_000);
    mockExistingFiles.set(livePng1, 0); // corrupt 0-byte file must be rejected!

    expect(isExistingNonEmptyFile(livePng0)).toBe(true);
    expect(isExistingNonEmptyFile(livePng1)).toBe(false);
    expect(getCanonicalPdfPageImagePath('pg_1')).toBe('ilovenotes/pdf_pages/pg_1.png');
    expect(resolveCanonicalPdfPageImageUri('pg_1', NEW_IOS_DOC_URI)).toBe(livePng1);

    mockRenderPdfPageToPng.mockImplementation(
      async (srcUri: string, _idx: number, outUri: string) => {
        expect(srcUri).toBe(livePdfUri);
        mockExistingFiles.set(outUri, 95_000);
        return { uri: outUri, width: 595, height: 842 };
      },
    );

    const mockNotebook: Notebook = {
      id: 'nb_pdf',
      title: 'Textbook',
      coverId: 'midnight_ink',
      folderId: null,
      paperSize: 'a4',
      defaultTemplateId: 'blank',
      defaultPaperBackground: 'white',
      isFavorite: false,
      tags: [],
      lockInfo: null,
      createdAt: 1,
      updatedAt: 1,
      lastOpenedAt: 1,
      deletedAt: null,
    };

    const stalePages: PageMetadata[] = [
      {
        id: 'pg_0',
        notebookId: 'nb_pdf',
        pageIndex: 0,
        templateId: 'blank',
        paperSize: 'a4',
        width: 595,
        height: 842,
        background: 'white',
        rotation: 0,
        lineSpacing: 28,
        strokeCount: 0,
        dataPath: 'pg_0.ilnp',
        thumbnailPath: null,
        pdfSourcePath: `${OLD_IOS_DOC_URI}ilovenotes/pdfs/pdf_book.pdf`,
        pdfPageIndex: 0,
        pdfImagePath: `${OLD_IOS_DOC_URI}ilovenotes/pdf_pages/pg_0.png`,
        updatedAt: 1,
      },
      {
        id: 'pg_1',
        notebookId: 'nb_pdf',
        pageIndex: 1,
        templateId: 'blank',
        paperSize: 'a4',
        width: 595,
        height: 842,
        background: 'white',
        rotation: 0,
        lineSpacing: 28,
        strokeCount: 0,
        dataPath: 'pg_1.ilnp',
        thumbnailPath: null,
        pdfSourcePath: `${OLD_IOS_DOC_URI}ilovenotes/pdfs/pdf_book.pdf`,
        pdfPageIndex: 1,
        pdfImagePath: `${OLD_IOS_DOC_URI}ilovenotes/pdf_pages/pg_1.png`,
        updatedAt: 1,
      },
    ];

    // Check fast-path validation helper directly
    expect(resolveExistingPdfPageImageUri(stalePages[0]!)).toBe(livePng0);
    expect(resolveExistingPdfPageImageUri(stalePages[1]!)).toBeNull();

    // Open notebook via editorStore (simulating app relaunch with new sandbox UUID)
    mockGetNotebook.mockResolvedValue(mockNotebook);
    mockListPages.mockResolvedValue(stalePages);

    await useEditorStore.getState().openNotebook('nb_pdf');

    const state = useEditorStore.getState();
    // Page 0 healed instantly without calling native renderer
    expect(state.pages[0]!.pdfSourcePath).toBe(livePdfUri);
    expect(state.pages[0]!.pdfImagePath).toBe(livePng0);

    // Page 1 detected 0-byte corrupt cache, re-rendered from healed pdfSourcePath, and updated store!
    expect(mockRenderPdfPageToPng).toHaveBeenCalledTimes(1);
    expect(mockRenderPdfPageToPng).toHaveBeenCalledWith(livePdfUri, 1, livePng1, 2048);
    expect(state.pages[1]!.pdfSourcePath).toBe(livePdfUri);
    expect(state.pages[1]!.pdfImagePath).toBe(livePng1);

    // Persisted portable relative paths (NOT absolute sandbox URIs) to SQLite
    expect(mockUpdatePageMeta).toHaveBeenCalledWith('pg_1', {
      pdfImagePath: 'ilovenotes/pdf_pages/pg_1.png',
      pdfSourcePath: 'ilovenotes/pdfs/pdf_book.pdf',
    });

    // Subsequent call to renderAndCachePdfPage hits fast path without re-rendering
    const cachedAgain = await renderAndCachePdfPage(state.pages[1]!);
    expect(cachedAgain).toBe(livePng1);
    expect(mockRenderPdfPageToPng).toHaveBeenCalledTimes(1);
  });
});

test('scrolling warms nearby PDF bitmaps and ink without selecting a different page', async () => {
  mockRenderPdfPageToPng.mockClear();
  const pages: PageMetadata[] = Array.from({ length: 30 }, (_, i) => ({
    id: 'prefetch_' + i, pageIndex: i, notebookId: 'book', templateId: 'blank',
    paperSize: 'a4', width: 595, height: 842, background: 'white', rotation: 0,
    lineSpacing: 28, strokeCount: 0, dataPath: i + '.ilnp', thumbnailPath: null,
    pdfSourcePath: 'ilovenotes/pdfs/book.pdf', pdfPageIndex: i, pdfImagePath: null,
    updatedAt: 1,
  }));
  mockExistingFiles.set(mockDocBaseUri + 'ilovenotes/pdfs/book.pdf', 500_000);
  mockRenderPdfPageToPng.mockImplementation(async (_source, _index, uri) => {
    mockExistingFiles.set(uri, 95_000);
    return { uri, width: 595, height: 842 };
  });
  const previous = useEditorStore.getState();
  try {
    useEditorStore.setState({ pages, currentPageIndex: 0, loadedPageIds: {} });
    previous.prefetchPages(12, 13);
    previous.prefetchPages(12, 13);
    await new Promise(resolve => setTimeout(resolve, 0));
    const state = useEditorStore.getState();
    expect(state.currentPageIndex).toBe(0);
    expect(mockRenderPdfPageToPng).toHaveBeenCalledTimes(7);
    for (let i = 10; i <= 16; i++) {
      expect(state.loadedPageIds['prefetch_' + i]).toBe(true);
      expect(state.pages[i]!.pdfImagePath).toContain('/prefetch_' + i + '.png');
    }
    expect(state.pages[17]!.pdfImagePath).toBeNull();
  } finally {
    useEditorStore.setState(previous, true);
  }
});
