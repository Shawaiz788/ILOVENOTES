import type { PageMetadata, Stroke } from '../data/models/types';
import { publish } from '../features/meet/publish';
import { useEditorStore } from '../features/editor/editorStore';
import type { Board } from '../features/meet/protocol';

jest.mock('expo-file-system', () => ({ File: jest.fn() }));
jest.mock('../features/editor/editorStore', () => ({
  useEditorStore: { getState: jest.fn(), subscribe: jest.fn() },
}));

test('shares all pages without private paths and tracks focus independently', async () => {
  jest.useFakeTimers();
  const first = {
    id: 'first',
    width: 595,
    height: 842,
    lineSpacing: 20,
    notebookId: 'private',
    dataPath: 'local-path',
  } as PageMetadata;
  const second = { ...first, id: 'second' };
  const editor = {
    notebook: { id: 'private' },
    pages: [first, second],
    currentPageIndex: 0,
    loadedPageIds: { first: true, second: true },
    strokesByPageId: { first: [] as Stroke[], second: [{ id: 'hidden' } as Stroke] },
    objectsByPageId: { first: [{ type: 'image', payload: { uri: 'file:///secret', crop: {} } }] },
  };
  let changed: () => void = () => {};
  const unsubscribe = jest.fn();
  (useEditorStore.getState as jest.Mock).mockReturnValue(editor);
  (useEditorStore.subscribe as jest.Mock).mockImplementation((cb) => {
    changed = () => cb(editor, {});
    return unsubscribe;
  });
  const sent: (Board | null)[] = [];
  const layout = jest.fn();
  const close = publish('private', (value) => sent.push(value), layout, jest.fn());
  try {
    await Promise.resolve();
    expect(sent[0]?.number).toBe(1);
    expect(sent[0]?.missing).toBe(true);
    expect(JSON.stringify(sent)).not.toMatch(/local-path|private|secret/);
    expect(sent[1]?.strokes[0]?.id).toBe('hidden');
    expect(layout).toHaveBeenCalledWith(['first', 'second'], 'first', 'private');
    editor.strokesByPageId.first = [{ id: 'fresh' } as Stroke];
    changed();
    jest.advanceTimersByTime(60);
    expect(sent.at(-1)?.strokes[0]?.id).toBe('fresh');
    editor.currentPageIndex = 1;
    changed();
    jest.advanceTimersByTime(60);
    close();
    await Promise.resolve();
    expect(sent.at(-1)).toBeNull();
    expect(layout).toHaveBeenLastCalledWith(['first', 'second'], 'second', 'private');
    expect(unsubscribe).toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});
