// Render the first point immediately. During a burst, keep every input sample
// in the stroke but only build the most recent preview for the next display.
export function createPreviewFrame() {
  let frame: number | null = null;
  let pending: (() => void) | null = null;

  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    pending = null;
  }

  function flush() {
    const draw = pending;
    cancel();
    draw?.();
  }

  return {
    draw(render: () => void) {
      if (frame === null) {
        render();
        frame = requestAnimationFrame(tick);
      } else {
        pending = render;
      }
    },
    flush,
    cancel,
  };

  function tick() {
    const draw = pending;
    pending = null;
    frame = draw ? requestAnimationFrame(tick) : null;
    draw?.();
  }
}
