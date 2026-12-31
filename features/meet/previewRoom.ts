import type { Mode, Safety } from './transport';

export type RoomPreview =
  | { type: 'preview'; mode: Mode; limit: number; participants: { name: string; host: boolean }[] }
  | { type: 'unavailable' | 'offline' | 'loading' };

// One short-lived socket per lookup. Never create a peer or ask for microphone access.
export function previewRoom(
  url: string,
  code: string,
  done: (result: RoomPreview) => void,
  safety?: Safety,
) {
  let socket: WebSocket | undefined;
  let finished = false;
  let timeout: ReturnType<typeof setTimeout>;
  function finish(result?: RoomPreview) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    socket?.close();
    if (result) done(result);
  }
  const offline = () => finish({ type: 'offline' });
  try {
    const ws = new WebSocket(url);
    socket = ws;
    timeout = setTimeout(offline, 15000);
    ws.onopen = () => {
      if (finished) {
        ws.close();
        return;
      }
      ws.send(JSON.stringify({ type: 'preview', code, ...safety }));
    };
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'unavailable') return finish({ type: 'unavailable' });
        if (
          m.type === 'preview' &&
          ['notes', 'class'].includes(m.mode) &&
          m.limit === (m.mode === 'class' ? 6 : 12) &&
          Array.isArray(m.participants) &&
          m.participants.length > 0 &&
          m.participants.length <= m.limit &&
          m.participants.every(
            (p: { name: string; host: boolean }) =>
              typeof p.name === 'string' && typeof p.host === 'boolean',
          )
        )
          return finish(m);
      } catch {
        /* Older servers may reject preview requests. Keep direct join available. */
      }
      offline();
    };
    ws.onclose = offline;
    ws.onerror = offline;
  } catch {
    offline();
  }
  return () => finish();
}
