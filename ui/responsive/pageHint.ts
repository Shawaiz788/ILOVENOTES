export const PAGE_HINT_HEIGHT = 44;
const PAGE_HINT_GAP = 12;

// All dimensions are screen points. Only the page edge moves with the camera.
export function pageHintLayout(width: number, height: number, controlsBottom: number) {
  // Reserve the larger left-hand page stepper on both sides to keep the hint centered.
  const besideControls = width >= 740;
  const bottom = controlsBottom + (besideControls ? 0 : 52);
  const maxTop = height - bottom - PAGE_HINT_HEIGHT;
  return {
    width: Math.max(0, Math.min(440, width - (besideControls ? 480 : 32))),
    maxTop,
    // Leave enough scroll range to reveal the button even on short screens.
    endPadding: bottom + PAGE_HINT_HEIGHT + PAGE_HINT_GAP + 4,
  };
}

export function pageHintTop(pageEnd: number, height: number, maxTop: number) {
  'worklet';
  const top = pageEnd + PAGE_HINT_GAP;
  // Never clamp onto the paper or leave a partial button behind the controls.
  return top >= 0 && top <= maxTop ? top : height + 1;
}
