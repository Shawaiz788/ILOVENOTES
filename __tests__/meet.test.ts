import { frameReader, writeQueue } from '../features/meet/frames';
import { applyUpdate, guestStroke, update, type Board } from '../features/meet/protocol';
import type { Stroke, PageMetadata } from '../data/models/types';

const page = { id: 'p', width: 595, height: 842, lineSpacing: 16 } as PageMetadata;
const board: Board = { page, strokes: [], objects: [], missing: false, number: 1 };
const sample = {
  type: 'draw',
  page: 'p',
  stroke: {
    id: 'forged',
    tool: 'ballpoint',
    width: 2,
    color: '#223344',
    points: [{ x: 5, y: 6, t: 1, pressure: 0.5, tilt: 0 }],
  },
};
const pen = (id: string) => ({ ...guestStroke(sample, page, 'notes')!, id });

test('only guests in notes mode can add ink to the active page', () => {
  expect(guestStroke(sample, page, 'class')).toBeNull();
  expect(guestStroke({ ...sample, page: 'another' }, page, 'notes')).toBeNull();
  expect(
    guestStroke({ ...sample, stroke: { ...sample.stroke, width: Infinity } }, page, 'notes'),
  ).toBeNull();
  expect(
    guestStroke({ ...sample, stroke: { ...sample.stroke, points: [null] } }, page, 'notes'),
  ).toBeNull();
  const added = guestStroke(sample, page, 'notes')!;
  expect(added.id).not.toBe('forged');
  expect(added.points).toEqual(sample.stroke.points);
  expect(added.bbox.minX).toBeLessThan(5);
});
test('late join, concurrent appends, erase, reordering, undo, navigation and pause', () => {
  const a = pen('a'),
    b = pen('b'),
    c = pen('c');
  const pages: Stroke[][] = [
    [a],
    [a, b, c],
    [c, a],
    [a, b, c],
    [b, { ...a, color: '#227766' }],
    [],
  ];
  let current: Board | null = null;
  for (const strokes of pages) {
    const next: Board = { ...board, strokes };
    const diff = update(current, next)!;
    expect(applyUpdate(current, JSON.parse(JSON.stringify(diff)))).toEqual(next);
    expect(applyUpdate(null, update(null, next)!)).toEqual(next);
    current = next;
  }
  expect(applyUpdate(board, { type: 'ink', page: 'old', add: [b], remove: [] })).toBe(board);
  expect(applyUpdate(board, update(board, null)!)).toBeNull();
});
test('do not accept host file references or remote tracking pixels', () => {
  for (const uri of ['file:///private/example', 'https://example.org/pixel']) {
    expect(() =>
      applyUpdate(null, {
        type: 'page',
        board: { ...board, page: { ...page, pdfImagePath: uri } },
      }),
    ).toThrow();
  }
});
test('large messages survive chunking including split emoji and invalid frames are bounded', () => {
  const message = JSON.stringify('a'.repeat(4094) + '📝' + 'a'.repeat(8000));
  const result: unknown[] = [];
  const read = frameReader((value) => result.push(value));
  const channel = {
    readyState: 'open',
    bufferedAmount: 0,
    send: (value: string) => read(value),
  } as RTCDataChannel;
  const writer = writeQueue(channel, () => {
    throw Error('send failed');
  });
  writer.send(message);
  writer.send('null');
  expect(result).toEqual([JSON.parse(message), null]);
  expect(() => read('!')).toThrow();
  expect(() => frameReader(() => {}, 4)('+12345')).toThrow();
});
