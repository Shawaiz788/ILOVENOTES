import { createId } from '../models/id';
import type { Folder, Notebook, PageMetadata } from '../models/types';
import { deserializePageContent } from '../../engine/ink/serializer';

export type Library = { folders: Folder[]; notebooks: Notebook[]; pages: PageMetadata[] };
export type Archive = Library & {
  format: 'ilovenotes-library-1';
  ink: (string | null)[];
  pdfs: [string, string][];
};

function check(value: unknown): asserts value {
  if (!value) throw Error('This backup is incomplete or invalid.');
}

export function checkPage(raw: string, page: PageMetadata) {
  const data = JSON.parse(raw);
  check(data.v === 1 && data.pid === page.id && Array.isArray(data.s) && Array.isArray(data.o));
  for (const s of data.s) {
    check(Array.isArray(s.p) && s.p.length % 5 === 0 && s.p.every(Number.isFinite));
    check(typeof s.id === 'string' && typeof s.c === 'string' && !/url\s*\(/i.test(s.c));
    check(['fountain', 'ballpoint', 'pencil', 'brush', 'highlighter'].includes(s.tl));
    check(Number.isFinite(s.w) && s.w > 0 && Number.isFinite(s.o));
  }
  for (const obj of data.o) {
    check(obj && typeof obj.id === 'string' && obj.transform && obj.payload);
    const p = obj.payload;
    if (obj.type === 'image')
      check(typeof p.uri === 'string' && /^data:image\/[\w.+-]+;base64,/i.test(p.uri));
    if (obj.type === 'table') {
      for (const n of [p.cols, p.rows]) check(Number.isInteger(n) && n >= 1 && n <= 100);
      check(
        Array.isArray(p.cells) &&
          p.cells.every(
            (row: unknown) => Array.isArray(row) && row.every((cell) => typeof cell === 'string'),
          ),
      );
    }
  }
  return data.s.length as number;
}

export function parseArchive(text: string): Archive {
  const doc = JSON.parse(text) as Archive;
  check(doc?.format === 'ilovenotes-library-1');
  for (const list of [doc.folders, doc.notebooks, doc.pages]) {
    check(Array.isArray(list) && list.every((r) => typeof r?.id === 'string' && r.id));
    check(new Set(list.map((r) => r.id)).size === list.length);
  }
  check(doc.notebooks.length && Array.isArray(doc.ink) && doc.ink.length === doc.pages.length);
  check(Array.isArray(doc.pdfs));
  for (const [key, uri] of doc.pdfs) {
    check(
      typeof key === 'string' &&
        typeof uri === 'string' &&
        /^data:application\/pdf;base64,JVBER/i.test(uri),
    );
  }
  const pdfs = new Map(doc.pdfs);
  check(pdfs.size === doc.pdfs.length);
  const books = new Set(doc.notebooks.map((b) => b.id));
  const folders = new Map(doc.folders.map((f) => [f.id, f.parentId]));
  for (const f of doc.folders) {
    check(typeof f.name === 'string' && typeof f.color === 'string');
    const seen = new Set<string>();
    let id: string | null = f.id;
    while (id) {
      check(!seen.has(id) && folders.has(id));
      seen.add(id);
      id = folders.get(id) ?? null;
    }
  }
  for (const b of doc.notebooks) {
    check(
      typeof b.title === 'string' &&
        Array.isArray(b.tags) &&
        b.tags.every((tag) => typeof tag === 'string'),
    );
    check(typeof b.coverId === 'string' && ['a4', 'a5', 'letter'].includes(b.paperSize));
    check(doc.pages.some((p) => p.notebookId === b.id) && !b.lockInfo?.isLocked);
  }
  doc.pages.forEach((page, i) => {
    check(books.has(page.notebookId) && Number.isInteger(page.pageIndex) && page.pageIndex >= 0);
    for (const n of [page.width, page.height, page.lineSpacing])
      check(Number.isFinite(n) && n > 0 && n <= 50000);
    if (page.pdfSourcePath) check(pdfs.has(page.pdfSourcePath));
    const raw = doc.ink[i];
    if (raw === null) check(!page.strokeCount);
    else {
      check(typeof raw === 'string');
      checkPage(raw, page);
      deserializePageContent(raw, page.id);
    }
  });
  return doc;
}

// Write isolated copies first. The existing library changes only at the last atomic setItem.
export async function restoreArchive(
  doc: Archive,
  storage: Storage,
  metadataKey: string,
  savePdf: (uri: string) => Promise<string>,
  removePdf: (key: string) => Promise<void>,
) {
  const original = storage.getItem(metadataKey);
  check(original);
  const library = JSON.parse(original) as Library;
  const folders = new Map(doc.folders.map((f) => [f.id, createId('fld')]));
  const books = new Map(doc.notebooks.map((b) => [b.id, createId('nb')]));
  const parent = (id: string | null) => (id ? (folders.get(id) ?? null) : null);
  const sources = new Map<string, string>();
  const written: string[] = [];
  try {
    for (const [key, uri] of doc.pdfs) sources.set(key, await savePdf(uri));
    for (const f of doc.folders)
      library.folders.push({
        ...f,
        id: folders.get(f.id)!,
        parentId: parent(f.parentId),
        deletedAt: null,
      });
    for (const b of doc.notebooks)
      library.notebooks.push({
        ...b,
        id: books.get(b.id)!,
        folderId: parent(b.folderId),
        deletedAt: null,
        lockInfo: null,
      });
    doc.pages.forEach((p, i) => {
      const id = createId('pg');
      const key = 'iln_page_' + id;
      const raw = doc.ink[i];
      let strokeCount = 0;
      if (raw) {
        const data = JSON.parse(raw);
        strokeCount = data.s.length;
        check(storage.getItem(key) === null);
        storage.setItem(key, JSON.stringify({ ...data, pid: id }));
        written.push(key);
      }
      library.pages.push({
        ...p,
        id,
        notebookId: books.get(p.notebookId)!,
        strokeCount,
        dataPath: key,
        pdfImagePath: null,
        thumbnailPath: null,
        pdfSourcePath: p.pdfSourcePath ? sources.get(p.pdfSourcePath) : null,
      });
    });
    check(storage.getItem(metadataKey) === original);
    storage.setItem(metadataKey, JSON.stringify(library));
  } catch (error) {
    for (const key of written) storage.removeItem(key);
    await Promise.allSettled([...sources.values()].map((key) => removePdf(key)));
    throw error;
  }
}
