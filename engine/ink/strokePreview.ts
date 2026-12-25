// A move alone is a valid, invisible Skia path, including for translucent pens.
const EMPTY_PATH = 'M 0 0';

/**
 * Each Skia recording keeps its own shared path. On commit, leave the previous
 * recording untouched until Skia replaces it with the new picture and a fresh
 * path. Clearing the same shared value would erase ink on the old recording.
 */
export function createStrokePreview<T extends { set(value: string): void }>(
  makePath: (initial: string) => T,
) {
  let path = makePath(EMPTY_PATH);
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => path,
    draw(svg: string) {
      path.set(svg || EMPTY_PATH);
    },
    cancel() {
      path.set(EMPTY_PATH);
    },
    commit(save: () => void) {
      // Rotate before the synchronous editor-store update. A fast next stroke
      // can start immediately without changing the one still on screen.
      path = makePath(EMPTY_PATH);
      save();
      listeners.forEach(listener => listener());
    },
  };
}
