import { createPreviewFrame } from '../engine/ink/previewFrame';

test('preview draws the first point immediately, coalesces bursts and finishes before the next stroke', () => {
  const callbacks = new Map<number, FrameRequestCallback>();
  let id = 0;
  const request = globalThis.requestAnimationFrame;
  const cancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (cb) => {
    callbacks.set(++id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (token) => {
    if (token != null) callbacks.delete(token);
  };
  try {
    const frame = createPreviewFrame();
    const drawn: number[] = [];
    for (let i = 1; i <= 20; i++) frame.draw(() => drawn.push(i));
    expect(drawn).toEqual([1]);
    expect(callbacks.size).toBe(1);
    const tick = callbacks.get(id)!;
    callbacks.delete(id);
    tick(16);
    expect(drawn).toEqual([1, 20]);
    frame.draw(() => drawn.push(21));
    frame.flush();
    expect(drawn).toEqual([1, 20, 21]);
    expect(callbacks.size).toBe(0);
    frame.draw(() => drawn.push(22));
    frame.draw(() => drawn.push(23));
    frame.cancel();
    expect(callbacks.size).toBe(0);
    expect(drawn).toEqual([1, 20, 21, 22]);
  } finally {
    globalThis.requestAnimationFrame = request;
    globalThis.cancelAnimationFrame = cancel;
  }
});
