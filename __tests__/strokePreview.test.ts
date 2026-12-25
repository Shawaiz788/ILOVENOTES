import { createStrokePreview } from '../engine/ink/strokePreview';

function makePath(value: string) {
  return { value, set(svg: string) { this.value = svg; } };
}

test('the last live frame keeps its ink until the new picture replaces it', () => {
  const preview = createStrokePreview(makePath);
  const oldFrame = preview.getSnapshot();
  preview.draw('M 1 2 L 3 4');
  const frames: string[][] = [];
  const strokes: string[] = [];
  const unsubscribe = preview.subscribe(() => {
    frames.push([...strokes, preview.getSnapshot().value]);
  });
  preview.commit(() => {
    expect(oldFrame.value).toBe('M 1 2 L 3 4');
    strokes.push(oldFrame.value);
  });
  expect(frames).toEqual([['M 1 2 L 3 4', 'M 0 0']]);
  expect(oldFrame.value).toBe('M 1 2 L 3 4');
  unsubscribe();
});

test('rapid dots and cancellation cannot erase earlier pending frames', () => {
  const preview = createStrokePreview(makePath);
  const first = preview.getSnapshot();
  preview.draw('M 1 1 L 1 2');
  preview.commit(() => {});
  const second = preview.getSnapshot();
  preview.draw('M 3 3 L 3 4');
  preview.commit(() => {});
  preview.draw('M 5 5 L 5 6');
  preview.cancel();
  expect(first.value).toBe('M 1 1 L 1 2');
  expect(second.value).toBe('M 3 3 L 3 4');
  expect(preview.getSnapshot().value).toBe('M 0 0');
});
