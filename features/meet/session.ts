import { create } from 'zustand';
import type { Stroke } from '../../data/models/types';
import { useEditorStore } from '../editor/editorStore';
import { connect, type Ready, type Start } from './transport';
import { applyUpdate, guestStroke, update, type Board, type Update } from './protocol';

type State = {
  paused: boolean;
  pending: boolean;
  room: Ready | null;
  count: number;
  board: Board | null;
  notice: string;
  error: string;
  mic: boolean;
  busy: boolean;
  blocked: boolean;
  linked: boolean;
};
const initial: State = {
  paused: false,
  pending: false,
  room: null,
  count: 0,
  board: null,
  notice: '',
  error: '',
  mic: false,
  busy: false,
  blocked: false,
  linked: false,
};
export const useMeet = create<State>(() => initial);
const set = useMeet.setState,
  get = useMeet.getState;
let connection: ReturnType<typeof connect> | undefined;
let published: Board | null = null;
const own = new Map<string, Set<string>>();
export const configuredUrl: string = process.env.EXPO_PUBLIC_MEET_URL?.trim() || '';
export function signalUrl(base: string) {
  const url = base
    .trim()
    .replace(/\/+$/, '')
    .replace(/^https:/, 'wss:')
    .replace(/^http:/, 'ws:');
  if (
    !/^wss:\/\/[a-z0-9.-]+(:\d+)?(\/meet)?$/i.test(url) &&
    !/^ws:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/meet)?$/i.test(url)
  )
    throw Error('Enter the HTTPS address of your meeting server.');
  return url.endsWith('/meet') ? url : url + '/meet';
}

export function leave(error = '') {
  connection?.close();
  connection = undefined;
  published = null;
  own.clear();
  set({ ...initial, error });
}
export function startRoom(start: Start, base: string) {
  leave();
  let url;
  try {
    url = signalUrl(base);
  } catch {
    set({ error: 'Enter the HTTPS address of your meeting server.' });
    return;
  }
  set({ pending: true });
  try {
    connection = connect(url, start, {
      ready: (room) => set({ room, pending: false }),
      count: (count) => set({ count }),
      open: (id) => {
        const room = get().room;
        if (!room) return;
        if (room.id === room.host) connection?.send({ type: 'page', board: published }, id);
        else if (id === room.host) set({ linked: true });
      },
      message: (id, value) => {
        const { room, board } = get();
        if (!room) return;
        if (room.id !== room.host) {
          if (id === room.host) set({ board: applyUpdate(board, value as Update) });
          return;
        }
        if (room.mode !== 'notes' || !published) return;
        const editor = useEditorStore.getState();
        const page = editor.pages[editor.currentPageIndex];
        if (
          !page ||
          page.id !== published.page.id ||
          editor.isLoadingNotebook ||
          !editor.loadedPageIds[page.id]
        )
          return;
        const msg = value as { type: string; page: string };
        if (msg.page !== page.id) return;
        const mine = own.get(id) ?? new Set<string>();
        if (msg.type === 'undo') {
          const stroke = editor.strokesByPageId[page.id]
            ?.slice()
            .reverse()
            .find((s) => mine.has(s.id));
          if (stroke) {
            editor.commitScribbleEraseOnPage(page.id, [stroke.id]);
            mine.delete(stroke.id);
          }
          return;
        }
        const valid = guestStroke(value, page, room.mode);
        if (valid) {
          mine.add(valid.id);
          own.set(id, mine);
          editor.commitStrokeOnPage(page.id, valid);
        }
      },
      notice: (notice) => set({ notice }),
      blocked: () => set({ blocked: true }),
      end: leave,
    });
  } catch {
    leave(
      'This build cannot start WebRTC. Install the latest app build or use a supported browser.',
    );
  }
}
export function broadcast(board: Board | null) {
  const room = get().room;
  if (!room || room.id !== room.host) return;
  if (published?.page.id !== board?.page.id) own.clear();
  const change = update(published, board);
  published = board;
  if (change) connection?.send(change);
  if (get().board?.page !== board?.page) set({ board });
}
export function draw(page: string, stroke?: Stroke) {
  const { room } = get();
  if (room?.mode === 'notes' && room.id !== room.host)
    connection?.send({ type: stroke ? 'draw' : 'undo', page, stroke }, room.host);
}
export async function toggleMic() {
  const current = connection;
  if (!current || get().busy) return;
  set({ busy: true, notice: '' });
  try {
    const mic = await current.microphone(!get().mic);
    if (current === connection) set({ mic });
  } catch {
    if (current === connection)
      set({ notice: 'Microphone unavailable. Allow microphone access and try again.' });
  } finally {
    if (current === connection) set({ busy: false });
  }
}
export async function listen() {
  const current = connection;
  try {
    await current?.play();
    if (current === connection) set({ blocked: false });
  } catch {
    set({ notice: 'Allow audio playback in your browser.' });
  }
}
