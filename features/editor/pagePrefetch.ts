// Only queued work is replaceable. Let running PDF renders finish and use
// their cached results, but don't rasterize every skipped page after a fling.
export function createPagePrefetcher(load: (id: string) => Promise<void>) {
  const running = new Set<string>();
  let queue: string[] = [];

  function pump() {
    while (running.size < 2 && queue.length) {
      const id = queue.shift()!;
      if (running.has(id)) continue;
      running.add(id);
      void load(id).catch(() => {
        // A failed speculative read can be retried on the next visit.
      }).finally(() => {
        running.delete(id);
        pump();
      });
    }
  }

  return (ids: string[]) => {
    queue = ids.filter(id => !running.has(id));
    pump();
  };
}
