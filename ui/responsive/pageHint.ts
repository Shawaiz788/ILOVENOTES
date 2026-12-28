export const PAGE_HINT_HEIGHT = 44;

export function pageHintLayout(width: number, controlsBottom: number) {
  const besideControls = width >= 740;
  const bottom = controlsBottom + (besideControls ? 0 : 52);
  return {
    width: Math.max(0, Math.min(440, width - (besideControls ? 480 : 32))),
    height: PAGE_HINT_HEIGHT + bottom + 8,
  };
}

// Center the action with a 4% inset on each side of the rendered paper.
export function pageHintInset(viewportWidth: number, paperWidth: number) {
  'worklet';
  return Math.max(0, (viewportWidth - paperWidth * 0.92) / 2);
}

export function pageHintOffset(edge: number, height: number, required: number) {
  'worklet';
  // Keep the gap below the paper constant. Never clamp the button onto the page.
  return edge >= 0 && edge + required <= height ? edge : height + 1;
}
