import { parseArchive, restoreArchive } from '../data/storage/libraryBackup';

function example() {
  return {
    format: 'ilovenotes-library-1',
    folders: [{ id: 'class', name: 'Class', color: '#123456', parentId: null }],
    notebooks: [
      {
        id: 'original',
        folderId: 'class',
        title: 'Lab',
        coverId: 'rose_quartz',
        paperSize: 'a4',
        tags: [],
      },
    ],
    pages: [
      {
        id: 'page',
        notebookId: 'original',
        pageIndex: 0,
        width: 300,
        height: 400,
        lineSpacing: 24,
        strokeCount: 1,
        pdfSourcePath: 'source',
      },
    ],
    ink: [
      JSON.stringify({
        v: 1,
        pid: 'page',
        s: [{ tl: 'brush', id: 'a', w: 2, c: '#143a25', o: 1, p: [10, 12, 230, 0, 0] }],
        o: [],
      }),
    ],
    pdfs: [['source', 'data:application/pdf;base64,JVBERi0xLg==']],
  };
}
function setup() {
  const archive = parseArchive(JSON.stringify(example()));
  const data = new Map([
    ['db', JSON.stringify({ folders: [], notebooks: [{ id: 'original' }], pages: [] })],
  ]);
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  } as unknown as Storage;
  const remove = jest.fn(async () => {});
  const restore = () => restoreArchive(archive, storage, 'db', async () => 'idb-pdf:copy', remove);
  return { restore, storage, data, remove };
}

test('restore adds a new notebook, folder and editable page with its own PDF', async () => {
  const { restore, data } = setup();
  await restore();
  const lib = JSON.parse(data.get('db')!);
  expect(lib.notebooks[0].id).toBe('original');
  expect(lib.notebooks[1].id).not.toBe('original');
  expect(lib.notebooks[1].folderId).toEqual(lib.folders[0].id);
  expect(lib.pages[0].notebookId).toEqual(lib.notebooks[1].id);
  expect(lib.pages[0].pdfSourcePath).toBe('idb-pdf:copy');
  expect(JSON.parse(data.get(lib.pages[0].dataPath)!).pid).toBe(lib.pages[0].id);
});

test('storage exhaustion rolls back page and PDF copies, leaving existing data alone', async () => {
  const { restore, data, storage, remove } = setup();
  const before = new Map(data);
  const write = storage.setItem;
  storage.setItem = (k, v) => {
    if (k === 'db') throw Error('Quota');
    write(k, v);
  };
  await expect(restore()).rejects.toThrow('Quota');
  expect(data).toEqual(before);
  expect(remove).toHaveBeenCalledWith('idb-pdf:copy');
});

test('incomplete backups and folder cycles are rejected before writing', () => {
  const doc = example();
  for (const patch of [
    { ink: [] },
    { pdfs: [] },
    { ink: ['{}'] },
    { folders: [{ ...doc.folders[0], parentId: 'class' }] },
  ]) {
    expect(() => parseArchive(JSON.stringify({ ...doc, ...patch }))).toThrow();
  }
});
