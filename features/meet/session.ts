import { notesDb } from '../../data/db/database';
import { createCopy } from './copy';
import { computeStrokeBBox } from '../../engine/ink/smoothing';
import { createId } from '../../data/models/id';
import { create } from 'zustand';
import type { Stroke } from '../../data/models/types';
import { useEditorStore } from '../editor/editorStore';
import { connect, type Participant, type Safety, type Ready, type Start } from './transport';
import { applyUpdate, guestStroke, update, type Board, type Update } from './protocol';

export const lastMeetingKey = 'meet_last_joined';
export type LastMeeting = Pick<Ready, 'code' | 'mode'>;
export function parseLastMeeting(raw: string | null): LastMeeting | null {
  try {
    const entry = JSON.parse(raw ?? 'null');
    if (
      typeof entry?.code === 'string' &&
      /^[A-Z2-9]{10}$/.test(entry.code) &&
      ['class', 'notes'].includes(entry.mode)
    )
      return { code: entry.code, mode: entry.mode };
  } catch {
    /* Ignore stale or corrupt settings. */
  }
  return null;
}
type Member = { id: string; name: string };
type State = {
  lastMeeting: LastMeeting | null;
  panelOpen: boolean;
  network: string;
  departure: string;
  participants: Participant[];
  members: Member[];
  denied: string[];
  boards: Board[];
  focus: string;
  followHost: boolean;
  total: number;
  hostName: string;
  saving: boolean;
  status: string;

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
  lastMeeting: null,
  panelOpen: false,
  network: '',
  departure: '',
  participants: [],
  members: [],
  denied: [],
  boards: [],
  focus: '',
  followHost: false,
  total: 0,
  hostName: '',
  saving: false,
  status: '',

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

const published = new Map<string, Board>();
let ids: string[] = [],
  book = '',
  name = '';
const aliases = new Map<string, string>();
const copies = new Map<string, ReturnType<typeof createCopy>>();
const transfers = new Map<string, { waiting?: string; queue: Set<string> }>();
export const usePreview = create<{ page: string; stroke: Stroke } | null>(() => null);
let lastPreview = 0;
let clearPreview: ReturnType<typeof setTimeout> | undefined;
export function preview(
  page?: string,
  points?: Stroke['points'],
  tool?: Stroke['tool'],
  color?: string,
  width?: number,
) {
  const room = get().room;
  if (!room || room.id !== room.host || get().paused) return;
  if (!page || !points?.length || !tool || !color || !width) {
    if (lastPreview) connection?.send({ type: 'preview', page: '' });
    lastPreview = 0;
    return;
  }
  if (!published.has(page) || Date.now() - lastPreview < 45) return;
  lastPreview = Date.now();
  const step = Math.ceil(points.length / 256);
  const samples =
    step === 1 ? points : points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const stroke: Stroke = {
    id: 'preview_' + lastPreview,
    points: samples,
    tool,
    color,
    width,
    opacity: tool === 'highlighter' ? 0.35 : 1,
    blendMode: tool === 'highlighter' ? 'multiply' : 'srcOver',
    createdAt: lastPreview,
    bbox: computeStrokeBBox(samples, width),
    nibVersion: 2,
  };
  connection?.send({ type: 'preview', page, stroke }, undefined, true);
}
function checkpoint() {
  const state = get();
  if (!state.saving || !book || !state.room || !state.boards.length) return;
  let copy = copies.get(book);
  if (!copy) {
    const key = book;
    const session = state.room;
    copy = createCopy(
      (session.mode === 'class' ? 'Class' : 'Shared notes') +
        ' ' +
        session.code +
        ' - ' +
        new Date().toLocaleDateString(),
      (status) => {
        if (get().room === session && book === key) set({ status });
        else if (status.startsWith('Save failed') && !get().room) set({ error: status });
      },
    );
    copies.set(book, copy);
  }
  copy.queue(state.boards, state.boards.length === ids.length);
}
export function saveLocally() {
  set({ saving: true, status: 'Waiting for pages...' });
  checkpoint();
}
const speakers = new Set<string>();
let departureTimer: ReturnType<typeof setTimeout> | undefined;
function policy(denied: string[], active: string[]) {
  connection?.restrict(denied, active);
  set({ denied, ...(denied.includes(get().room?.id ?? '') ? { mic: false } : {}) });
}
export function restrict(denied: string[]) {
  const { room } = get();
  if (!room || room.id !== room.host || room.mode !== 'class') return;
  for (const id of denied) speakers.delete(id);
  const active = [...speakers];
  policy(denied, active);
  connection?.send({ type: 'policy', denied, active });
}
// One full snapshot in flight per guest. Ink deltas stay ordered behind it.
function pump(id: string) {
  const transfer = transfers.get(id);
  if (!transfer || transfer.waiting) return;
  for (const key of transfer.queue) {
    transfer.queue.delete(key);
    const board = published.get(key);
    if (!board) continue;
    transfer.waiting = key;
    connection?.send({ type: 'page', board }, id);
    break;
  }
}
function manifest() {
  return { type: 'layout', ids, focus: get().focus, book, name };
}
export function layout(next: string[], focus: string, notebookId: string) {
  if (!get().room) return;
  if (!aliases.has(notebookId)) aliases.set(notebookId, createId('book'));
  book = aliases.get(notebookId)!;
  if (ids.length === next.length && ids.every((v, i) => v === next[i]) && get().focus === focus)
    return;
  ids = next;
  for (const key of published.keys()) if (!ids.includes(key)) published.delete(key);
  set({ focus, board: published.get(focus) ?? null });
  connection?.send(manifest());
}
export function warn() {
  set({ notice: 'Some notebook pages could not be loaded.' });
}
function receive(value: unknown, host: string) {
  const msg = value as {
    type: string;
    ids: string[];
    focus: string;
    book: string;
    name: string;
    denied: string[];
    active?: string[];
    page: string;
    stroke: Stroke;
  };
  const state = get();
  if (msg.type === 'identify') {
    connection?.send({ type: 'hello', name }, host);
    return;
  }
  if (msg.type === 'policy') {
    policy(msg.denied, msg.active ?? []);
    return;
  }
  if (msg.type === 'preview') {
    clearTimeout(clearPreview);
    clearPreview = undefined;
    if (msg.page && msg.stroke) usePreview.setState({ page: msg.page, stroke: msg.stroke }, true);
    else clearPreview = setTimeout(() => usePreview.setState(null, true), 100);
    return;
  }
  if (msg.type === 'layout') {
    if (book !== msg.book) {
      void copies.get(book)?.flush();
      usePreview.setState(null, true);
      set({ boards: [], status: state.saving ? 'Waiting for pages...' : '' });
    }
    book = msg.book;
    ids = msg.ids;
    const retained = new Map(get().boards.map((b) => [b.page.id, b]));
    const boards = ids.map((id) => retained.get(id)).filter((b): b is Board => !!b);
    set({
      boards,
      hostName: state.participants.find((p) => p.id === host)?.name ?? msg.name,
      focus: msg.focus,
      total: ids.length,
      board: retained.get(msg.focus) ?? null,
    });
    if (boards.length !== state.boards.length || boards.some((b, i) => b !== state.boards[i]))
      checkpoint();
    return;
  }
  const change = value as Update;
  if (change.type !== 'ink' && change.type !== 'page') return;
  const key = change.type === 'ink' ? change.page : change.board?.page.id;
  if (change.type === 'page' && key) connection?.send({ type: 'ack', page: key }, host);
  if (!key || !ids.includes(key)) return;
  const byId = new Map(state.boards.map((b) => [b.page.id, b]));
  const board = applyUpdate(byId.get(key) ?? null, change);
  if (!board) return;
  if (clearPreview && usePreview.getState()?.page === key) {
    clearTimeout(clearPreview);
    clearPreview = undefined;
    usePreview.setState(null, true);
  }
  byId.set(key, board);
  const boards = ids.map((id) => byId.get(id)).filter((b): b is Board => !!b);
  set({ boards, board: byId.get(state.focus) ?? null });

  checkpoint();
}

const own = new Map<string, Set<string>>();
export const configuredUrl: string =
  process.env.EXPO_PUBLIC_MEET_URL?.trim() || 'https://ilovenotes-meet.onrender.com';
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
    throw Error('Meet is currently unavailable. You can still use your personal notebooks.');
  return url.endsWith('/meet') ? url : url + '/meet';
}

export function leave(error = '') {
  clearTimeout(departureTimer);
  speakers.clear();
  connection?.close();
  connection = undefined;
  clearTimeout(clearPreview);
  clearPreview = undefined;
  published.clear();
  transfers.clear();
  aliases.clear();
  ids = [];
  book = '';
  lastPreview = 0;
  usePreview.setState(null, true);
  for (const copy of copies.values()) void copy.flush();
  copies.clear();
  own.clear();
  set({ ...initial, panelOpen: get().panelOpen, lastMeeting: get().lastMeeting, error });
}
export function moderate(type: 'block' | 'report', to: string, reason?: string) {
  connection?.moderate(type, to, reason);
}

export function startRoom(start: Start, displayName: string, saving = false, safety?: Safety) {
  leave();
  let url;
  try {
    name = displayName.trim().slice(0, 40);
    if (!name) {
      set({ error: 'Enter your name to continue.' });
      return;
    }
    url = signalUrl(configuredUrl);
  } catch {
    set({ error: 'Meet is currently unavailable. You can still use your personal notebooks.' });
    return;
  }
  set({ pending: true, hostName: name, saving, status: saving ? 'Waiting for pages...' : '' });
  try {
    connection = connect(
      url,
      { ...start, name, ...safety },
      {
        network: (network) => set({ network }),
        roster: (participants) => set({ participants }),
        reported: () => set({ notice: 'Report received. Thank you for letting us know.' }),
        ready: (room) => set({ room, pending: false }),
        count: (count) => set({ count }),
        open: (id) => {
          const room = get().room;
          if (!room) return;
          if (room.id === room.host) {
            set({ members: [...get().members, { id, name: 'Guest' }] });
            connection?.send({ type: 'policy', denied: get().denied, active: [...speakers] }, id);
            connection?.send({ type: 'identify' }, id);
            connection?.send(manifest(), id);
            transfers.set(id, { queue: new Set([get().focus, ...ids]) });
            pump(id);
          } else if (id === room.host) {
            const lastMeeting = { code: room.code, mode: room.mode };
            set({ linked: true, lastMeeting });
            void notesDb.setSetting(lastMeetingKey, JSON.stringify(lastMeeting)).catch(() => {});
            connection?.send({ type: 'hello', name }, id);
          }
        },
        left: (id) => {
          set({ participants: get().participants.filter((p) => p.id !== id) });
          transfers.delete(id);
          own.delete(id);
          const member = get().members.find((m) => m.id === id);
          if (member) {
            clearTimeout(departureTimer);
            set({
              departure: member.name + ' left',
              members: get().members.filter((m) => m.id !== id),
            });
            departureTimer = setTimeout(() => set({ departure: '' }), 2600);
          }
          if (speakers.delete(id) || get().denied.includes(id))
            restrict(get().denied.filter((v) => v !== id));
        },
        message: (id, value) => {
          const { room } = get();
          if (!room) return;
          if (room.id !== room.host) {
            if (id === room.host) receive(value, id);
            return;
          }
          const msg = value as { type: string; page: string; name: string; enabled?: boolean };
          if (msg.type === 'mic' && room.mode === 'class' && !get().denied.includes(id)) {
            if (msg.enabled === true) speakers.add(id);
            else speakers.delete(id);
            restrict(get().denied);
            return;
          }
          if (msg.type === 'hello' && typeof msg.name === 'string') {
            set({
              members: get().members.map((m) =>
                m.id === id
                  ? {
                      id,
                      name:
                        get().participants.find((p) => p.id === id)?.name ??
                        (msg.name.trim().slice(0, 40) || 'Guest'),
                    }
                  : m,
              ),
            });
            return;
          }
          if (msg.type === 'ack') {
            const t = transfers.get(id);
            if (t && t.waiting === msg.page) {
              t.waiting = undefined;
              pump(id);
            }
            return;
          }
          if (room.mode !== 'notes' || get().paused || !published.has(msg.page)) return;
          const editor = useEditorStore.getState();
          const page = editor.pages.find((p) => p.id === msg.page);
          if (!page || editor.isLoadingNotebook || !editor.loadedPageIds[page.id]) return;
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
            editor.commitStrokeOnPage(page.id, valid, true);
          }
        },
        blocked: () => set({ blocked: true }),
        end: leave,
      },
    );
  } catch {
    leave(
      'This build cannot start WebRTC. Install the latest app build or use a supported browser.',
    );
  }
}
export function broadcast(board: Board | null) {
  const room = get().room;
  if (!room || room.id !== room.host) return;
  if (!board) {
    preview();
    published.clear();
    own.clear();
    ids = [];
    book = '';
    for (const t of transfers.values()) {
      t.queue.clear();
      t.waiting = undefined;
    }
    set({ board: null, focus: '' });
    connection?.send(manifest());
    return;
  }
  const key = board.page.id;
  if (!ids.includes(key)) return;
  const change = update(published.get(key) ?? null, board);
  published.set(key, board);
  if (change)
    for (const [id, t] of transfers) {
      if (change.type === 'page') {
        t.queue.add(key);
        pump(id);
      } else if (!t.queue.has(key)) connection?.send(change, id);
    }
  if (get().focus === key && get().board?.page !== board.page) set({ board });
}
export function draw(page: string, stroke?: Stroke) {
  const { room } = get();
  if (room?.mode === 'notes' && room.id !== room.host)
    connection?.send({ type: stroke ? 'draw' : 'undo', page, stroke }, room.host);
}
export async function toggleMic() {
  const current = connection;
  if (!current || get().busy || get().denied.includes(get().room?.id ?? '')) return;
  set({ busy: true, notice: '' });
  try {
    const mic = await current.microphone(!get().mic);
    const room = get().room;
    if (current === connection && room) {
      const enabled = mic && !get().denied.includes(room.id);
      set({ mic: enabled });
      if (room.host === room.id) {
        if (enabled) speakers.add(room.id);
        else speakers.delete(room.id);
        restrict(get().denied);
      } else current.send({ type: 'mic', enabled }, room.host);
    }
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
