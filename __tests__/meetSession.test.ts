import { connect } from '../features/meet/transport';
import { useEditorStore } from '../features/editor/editorStore';
import type { Board } from '../features/meet/protocol';
import { notesDb } from '../data/db/database';
import { savePageContentAtomic } from '../data/storage/pageStorage';
jest.mock('../features/editor/editorStore', () => ({ useEditorStore: { getState: jest.fn() } }));
jest.mock('../features/meet/transport', () => ({ connect: jest.fn() }));
jest.mock('../data/db/database', () => ({
  notesDb: {
    setSetting: jest.fn(async () => {}),
    createNotebook: jest.fn(async () => ({
      notebook: { id: 'local' },
      firstPage: { id: 'local1' },
    })),
    updatePageMeta: jest.fn(),
    addPage: jest.fn(async () => ({ id: 'local2' })),
    deletePage: jest.fn(),
  },
}));
jest.mock('../data/storage/pageStorage', () => ({ savePageContentAtomic: jest.fn() }));
jest.mock('../features/library/libraryStore', () => ({
  useLibraryStore: { getState: () => ({ refresh: jest.fn() }) },
}));
process.env.EXPO_PUBLIC_MEET_URL = 'https://example.org';
const session = jest.requireActual<typeof import('../features/meet/session')>(
  '../features/meet/session',
);
const link = { send: jest.fn(), close: jest.fn(), restrict: jest.fn(), microphone: jest.fn() };
const a = {
  page: { id: 'a', width: 595, height: 842, lineSpacing: 18 },
  number: 1,
  strokes: [],
  objects: [],
  missing: false,
} as unknown as Board;
const b = { ...a, number: 2, page: { ...a.page, id: 'b' } };
function setup(id: string, mode: 'class' | 'notes') {
  (connect as jest.Mock).mockReturnValue(link);
  session.startRoom({ mode }, 'Nora');
  const events = (connect as jest.Mock).mock.calls[0][2] as Parameters<typeof connect>[2];
  events.ready({ id, host: 'h', code: 'ABCDEFGH23', others: [], mode });
  events.open(id === 'h' ? 'g' : 'h');
  return events;
}
afterEach(() => {
  session.leave();
  jest.clearAllMocks();
  jest.useRealTimers();
});
test('requires a name and connects using the build URL only', () => {
  session.startRoom({ mode: 'class' }, '  ');
  expect(connect).not.toHaveBeenCalled();
  const events = setup('h', 'class');
  expect(connect).toHaveBeenCalledWith(
    'wss://example.org/meet',
    { mode: 'class', name: 'Nora' },
    expect.anything(),
  );
  events.message('g', { type: 'hello', name: 'Zara' });
  expect(session.useMeet.getState().members).toEqual([{ id: 'g', name: 'Zara' }]);
  session.restrict(['g']);
  expect(link.restrict).toHaveBeenCalledWith(['g'], []);
  jest.useFakeTimers();
  events.left?.('g');
  expect(session.useMeet.getState().departure).toBe('Zara left');
  expect(session.useMeet.getState().notice).toBe('');
  jest.advanceTimersByTime(2700);
  expect(session.useMeet.getState().departure).toBe('');
  expect(session.useMeet.getState().members).toEqual([]);
  expect(session.useMeet.getState().denied).toEqual([]);
});
test('host paces snapshots and accepts off-page notes without navigating', () => {
  const events = setup('h', 'notes');
  session.layout(['a', 'b'], 'a', 'private');
  session.broadcast(a);
  session.broadcast(b);
  expect(link.send).not.toHaveBeenCalledWith({ type: 'page', board: b }, 'g');
  events.message('g', { type: 'ack', page: 'a' });
  expect(link.send).toHaveBeenCalledWith({ type: 'page', board: b }, 'g');
  const commitStrokeOnPage = jest.fn();
  (useEditorStore.getState as jest.Mock).mockReturnValue({
    pages: [a.page, b.page],
    loadedPageIds: { b: true },
    commitStrokeOnPage,
  });
  const points = [{ x: 3, y: 2, t: 1, tilt: 0, pressure: 0.5 }];
  events.message('g', {
    type: 'draw',
    page: 'b',
    stroke: { tool: 'ballpoint', width: 2, color: '#223344', points },
  });
  expect(commitStrokeOnPage).toHaveBeenCalledWith('b', expect.objectContaining({ points }), true);
  jest.useFakeTimers();
  for (let i = 0; i < 10; i++) session.preview('a', points, 'ballpoint', '#112233', 2);
  expect(link.send.mock.calls.filter(([msg]) => msg.type === 'preview')).toHaveLength(1);
  jest.advanceTimersByTime(46);
  session.preview('a', points, 'ballpoint', '#112233', 2);
  session.preview();
  expect(link.send).toHaveBeenLastCalledWith({ type: 'preview', page: '' });
});
test('guest saves committed pages in order on disconnect, excluding transient previews', async () => {
  const events = setup('g', 'class');
  events.message('h', { type: 'policy', denied: ['g'] });
  await session.toggleMic();
  expect(link.microphone).not.toHaveBeenCalled();
  const layout = { type: 'layout', ids: ['a', 'b'], focus: 'b', book: 'book', name: 'Teacher' };
  events.message('h', layout);
  events.message('h', { type: 'page', board: b });
  events.message('h', { type: 'page', board: a });
  events.message('h', { ...layout, focus: 'a' });
  expect(session.useMeet.getState().boards).toEqual([a, b]);
  expect(notesDb.createNotebook).not.toHaveBeenCalled();
  session.saveLocally();
  events.message('h', { type: 'ink', page: 'b', add: [{ id: 'final' }], remove: [] });
  events.message('h', { type: 'preview', page: 'b', stroke: { id: 'temp' } });
  events.end('Disconnected');
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(notesDb.createNotebook).toHaveBeenCalledTimes(1);
  expect(savePageContentAtomic).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ pageId: 'local2', strokes: [{ id: 'final' }] }),
    true,
  );
});

test('a student can only open their own audio and a host restriction resets it', () => {
  const events = setup('h', 'class');
  events.message('g', { type: 'mic', enabled: true, id: 'h' });
  expect(link.restrict).toHaveBeenLastCalledWith([], ['g']);
  session.restrict(['g']);
  events.message('g', { type: 'mic', enabled: true });
  expect(link.restrict).toHaveBeenLastCalledWith(['g'], []);
  session.restrict([]);
  expect(link.restrict).toHaveBeenLastCalledWith([], []);
});
test('guest reports explicit mic changes to the host', async () => {
  setup('g', 'class');
  link.microphone.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await session.toggleMic();
  expect(link.send).toHaveBeenLastCalledWith({ type: 'mic', enabled: true }, 'h');
  await session.toggleMic();
  expect(link.send).toHaveBeenLastCalledWith({ type: 'mic', enabled: false }, 'h');
});

test('only a successful guest connection replaces the rejoin shortcut', () => {
  session.useMeet.setState({ lastMeeting: null });
  const events = setup('h', 'class');
  expect(notesDb.setSetting).not.toHaveBeenCalled();
  events.end('Ended');
  session.startRoom({ code: 'ABCDEFGH23' }, 'Nora');
  const guest = (connect as jest.Mock).mock.calls[1][2] as Parameters<typeof connect>[2];
  guest.ready({ id: 'g', host: 'h', mode: 'notes', code: 'ABCDEFGH23', others: ['h'] });
  expect(session.useMeet.getState().lastMeeting).toBeNull();
  guest.open('h');
  const last = { code: 'ABCDEFGH23', mode: 'notes' };
  expect(notesDb.setSetting).toHaveBeenCalledWith(session.lastMeetingKey, JSON.stringify(last));
  guest.end('Lost connection');
  expect(session.useMeet.getState().lastMeeting).toEqual(last);
  session.startRoom({ code: 'BBBBAAAA23' }, 'Nora');
  session.leave('Room not found');
  expect(session.useMeet.getState().lastMeeting).toEqual(last);
  expect(session.parseLastMeeting(JSON.stringify(last))).toEqual(last);
  expect(session.parseLastMeeting('{')).toBeNull();
});

test('uses the server roster over a peer-supplied name and acknowledges reports', () => {
  const events = setup('h', 'notes');
  const participant = { id: 'g', name: 'Robin', ref: '1'.repeat(32) };
  events.roster?.([participant]);
  events.message('g', { type: 'hello', name: 'Unfiltered name' });
  expect(session.useMeet.getState().members[0]?.name).toBe('Robin');
  events.reported?.();
  expect(session.useMeet.getState().notice).toContain('Report received');
  events.left?.('g');
  expect(session.useMeet.getState().participants).toEqual([]);
});

test('guest follow preference lasts across notebooks and resets when leaving the meeting', () => {
  const events = setup('g', 'notes');
  expect(session.useMeet.getState().followHost).toBe(false);
  session.useMeet.setState({ followHost: true });
  events.message('h', { type: 'layout', ids: ['a'], focus: 'a', book: 'one' });
  events.message('h', { type: 'layout', ids: ['b'], focus: 'b', book: 'two' });
  expect(session.useMeet.getState()).toMatchObject({ focus: 'b', followHost: true });
  session.leave();
  expect(session.useMeet.getState().followHost).toBe(false);
});
