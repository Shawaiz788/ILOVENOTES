// Use the actual workspace width, which can shrink when thumbnails are open.
export function pageHintLayout(width: number, height: number, controlsBottom: number) {
  // Reserve the larger left-hand page stepper on both sides to keep the hint centered.
  const besideControls = width >= 740;
  const bottom = controlsBottom + (besideControls ? 0 : 52);
  return {
    width: Math.max(0, Math.min(440, width - (besideControls ? 480 : 32))),
    maxTop: Math.max(0, height - bottom - 44),
  };
}

export function pageHintTop(pageEnd: number, height: number, maxTop: number) {
  'worklet';
  // Stay off screen while there are pages below the viewport.
  if (pageEnd > height) return height + 1;
  return Math.min(pageEnd + 12, maxTop);
}
