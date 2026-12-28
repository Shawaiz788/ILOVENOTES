import { notesDb } from '../../data/db/database';
import { savePageContentAtomic } from '../../data/storage/pageStorage';
import { useLibraryStore } from '../library/libraryStore';
import type { Board } from './protocol';

// Serialize checkpoints, coalescing edits while a previous write is in flight.
// Local page IDs are always allocated by the database, never supplied by a peer.
export function createCopy(title: string, report: (status: string) => void) {
  let notebook = '',
    pages: string[] = [],
    saved: Board[] = [];
  let complete = false;
  let pending: Board[] | undefined,
    running = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  async function persist(boards: Board[]) {
    const first = boards[0]!.page;
    if (!notebook) {
      const created = await notesDb.createNotebook({
        title,
        folderId: null,
        coverId: 'midnight_ink',
        paperSize: first.paperSize,
        defaultTemplateId: first.templateId,
        defaultPaperBackground: first.background,
      });
      notebook = created.notebook.id;
      pages = [created.firstPage.id];
    }
    for (const [i, b] of boards.entries()) {
      if (saved[i] === b) continue;
      if (!pages[i]) pages.push((await notesDb.addPage(notebook)).id);
      const pageId = pages[i]!;
      const {
        templateId,
        background,
        width,
        height,
        paperSize,
        rotation,
        lineSpacing,
        pdfImagePath,
      } = b.page;
      await savePageContentAtomic(
        { version: 1, pageId, objects: b.objects, strokes: b.strokes, updatedAt: Date.now() },
        true,
      );
      await notesDb.updatePageMeta(
        pageId,
        {
          templateId,
          background,
          width,
          height,
          paperSize,
          rotation,
          lineSpacing,
          pdfImagePath: pdfImagePath ?? null,
          strokeCount: b.strokes.length,
        },
        true,
      );
      saved[i] = b;
    }
    while (pages.length > boards.length) {
      await notesDb.deletePage(pages[pages.length - 1]!);
      pages.pop();
      saved.pop();
    }
    await useLibraryStore.getState().refresh();
  }
  async function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (running) return;
    running = true;
    try {
      while (pending) {
        const batch = pending;
        pending = undefined;
        try {
          await persist(batch);
          if (!pending) report(complete ? 'Saved locally' : 'Saving received pages...');
        } catch {
          report('Save failed. Check device storage.');
        }
      }
    } finally {
      running = false;
    }
  }
  return {
    flush,
    queue(boards: Board[], all = true) {
      if (!all && complete) return;
      complete = all;
      if (!boards.length) return;
      pending = boards;
      report('Saving...');
      if (!timer && !running) timer = setTimeout(() => void flush(), 1500);
    },
  };
}
