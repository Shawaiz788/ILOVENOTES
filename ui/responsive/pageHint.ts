export const PAGE_HINT_HEIGHT = 44;

// The footer is a sibling of the drawing surface. Its dimensions never depend
// on page count, zoom, pan, or how far the user has pulled past the last page.
export function pageHintLayout(width: number, controlsBottom: number) {
  const besideControls = width >= 740;
  const bottom = controlsBottom + (besideControls ? 0 : 52);
  return {
    width: Math.max(0, Math.min(440, width - (besideControls ? 480 : 32))),
    height: PAGE_HINT_HEIGHT + bottom + 8,
  };
}
