import { createId } from '../models/id';

// Only the original PDF goes in IndexedDB. Page records contain a short key,
// and the editor renders the visible pages into temporary images.
interface Viewport {
  width: number;
  height: number;
}
interface PdfPage {
  getViewport(options: { scale: number }): Viewport;
  render(options: { canvasContext: CanvasRenderingContext2D; viewport: Viewport }): {
    promise: Promise<void>;
  };
  cleanup(): void;
}
interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}
interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(options: { data: ArrayBuffer; isEvalSupported: false }): {
    promise: Promise<PdfDocument>;
  };
}
let library: Promise<PdfJs> | undefined;
function pdfJs() {
  if (!library)
    library = new Promise<PdfJs>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/pdfjs/pdf.min.js';
      script.onload = () => {
        const api = (window as Window & { pdfjsLib?: PdfJs }).pdfjsLib;
        if (!api) return reject(Error('PDF viewer could not load.'));
        api.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js';
        resolve(api);
      };
      script.onerror = () => reject(Error('PDF viewer could not load.'));
      document.head.appendChild(script);
    }).catch((error) => {
      library = undefined;
      throw error;
    });
  return library;
}
function store(key: string, action: 'read' | 'save' | 'delete', bytes?: ArrayBuffer) {
  return new Promise<ArrayBuffer | undefined>((resolve, reject) => {
    const open = indexedDB.open('iln-pdfs', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('sources');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('sources', action === 'read' ? 'readonly' : 'readwrite');
      const sources = tx.objectStore('sources');
      const req =
        action === 'read'
          ? sources.get(key)
          : action === 'save'
            ? sources.put(bytes, key)
            : sources.delete(key);
      tx.oncomplete = () => resolve(action === 'read' ? req.result : undefined);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
export async function browserPdfBytes(key: string) {
  if (/^(blob:|data:application\/pdf)/i.test(key)) return (await fetch(key)).arrayBuffer();
  const bytes = await store(key, 'read');
  if (!bytes) throw Error('PDF source unavailable. Please import the original PDF again.');
  return bytes;
}
let active: { key: string; doc: Promise<PdfDocument>; users: number } | undefined;
async function withPdf<T>(key: string, run: (doc: PdfDocument) => Promise<T>) {
  if (active?.key !== key) {
    const previous = active;
    if (previous && !previous.users) void previous.doc.then((d) => d.destroy()).catch(() => {});
    const doc = Promise.all([pdfJs(), browserPdfBytes(key)]).then(
      ([api, data]) => api.getDocument({ data, isEvalSupported: false }).promise,
    );
    active = { key, doc, users: 0 };
  }
  const entry = active;
  entry.users++;
  try {
    return await run(await entry.doc);
  } catch (error) {
    if (active === entry) active = undefined;
    throw error;
  } finally {
    if (!--entry.users && active !== entry) void entry.doc.then((d) => d.destroy()).catch(() => {});
  }
}
export async function deleteBrowserPdf(key: string) {
  if (!key.startsWith('idb-pdf:')) return;
  const previous = active;
  if (previous?.key === key) {
    active = undefined;
    if (!previous.users) void previous.doc.then((d) => d.destroy()).catch(() => {});
  }
  await store(key, 'delete');
}
export async function saveBrowserPdf(uri: string) {
  const key = 'idb-pdf:' + createId('pdf');
  try {
    await store(key, 'save', await browserPdfBytes(uri));
    return key;
  } finally {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  }
}
export async function inspectBrowserPdf(key: string) {
  try {
    return await withPdf(key, async (doc) => {
      const pages: Viewport[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const { width, height } = page.getViewport({ scale: 1 });
        pages.push({ width, height });
      }
      if (!pages.length) throw Error('Empty PDF');
      return pages;
    });
  } catch (error) {
    await deleteBrowserPdf(key);
    throw error;
  }
}
export function renderBrowserPdf(key: string, index: number) {
  return withPdf(key, async (doc) => {
    const page = await doc.getPage(index + 1);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(3, 2048 / Math.max(size.width, size.height)),
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw Error('Canvas unavailable');
    try {
      await page.render({ canvasContext: context, viewport }).promise;
      return canvas.toDataURL('image/jpeg', 0.94);
    } finally {
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  });
}
