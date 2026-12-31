import { previewRoom } from '../features/meet/previewRoom';

const original = globalThis.WebSocket;
afterEach(() => {
  globalThis.WebSocket = original;
  jest.useRealTimers();
});

function preview() {
  const ws = { close: jest.fn(), send: jest.fn() } as unknown as WebSocket;
  globalThis.WebSocket = jest.fn(() => ws) as unknown as typeof WebSocket;
  const done = jest.fn();
  const cancel = previewRoom('wss://example.org/meet', 'ABCDEFGH23', done);
  ws.onopen!({} as Event);
  const receive = (msg: unknown) => ws.onmessage!({ data: JSON.stringify(msg) } as MessageEvent);
  return { ws, done, cancel, receive };
}

test('preview sends only the code and returns a roster once', () => {
  const { ws, done, receive } = preview();
  expect(ws.send).toHaveBeenCalledWith(JSON.stringify({ type: 'preview', code: 'ABCDEFGH23' }));
  const data = {
    type: 'preview',
    mode: 'class',
    limit: 6,
    participants: [{ host: true, name: 'Sara' }],
  };
  receive(data);
  ws.onclose!({} as CloseEvent);
  expect(done).toHaveBeenCalledTimes(1);
  expect(done).toHaveBeenCalledWith(data);
  expect(ws.close).toHaveBeenCalled();
});
test('changing the code ignores an earlier response', () => {
  const { cancel, receive, done } = preview();
  cancel();
  receive({ type: 'unavailable' });
  expect(done).not.toHaveBeenCalled();
});
test('old servers and timeouts fall back to manual joining', () => {
  jest.useFakeTimers();
  const old = preview();
  old.receive({ type: 'error', message: 'Invalid request.' });
  expect(old.done).toHaveBeenCalledWith({ type: 'offline' });
  const slow = preview();
  jest.advanceTimersByTime(15000);
  expect(slow.done).toHaveBeenCalledWith({ type: 'offline' });
});

test('room lookup sends the block list without a display name', () => {
  const ws = { close: jest.fn(), send: jest.fn() } as unknown as WebSocket;
  globalThis.WebSocket = jest.fn(() => ws) as unknown as typeof WebSocket;
  const safety = { install: 'a'.repeat(36), blocks: ['b'.repeat(32)] };
  const cancel = previewRoom('wss://example.org/meet', 'ABCDEFGH23', jest.fn(), safety);
  ws.onopen!({} as Event);
  expect(ws.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'preview', code: 'ABCDEFGH23', ...safety }),
  );
  cancel();
});
