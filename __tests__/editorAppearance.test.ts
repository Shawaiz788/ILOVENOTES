import { editorPalette } from '../features/editor/editorAppearance';
import { computeCameraBounds } from '../engine/gestures/cameraMath';
import { PAGE_HINT_HEIGHT, pageHintLayout, pageHintTop } from '../ui/responsive/pageHint';
import { darkPalette, lightPalette } from '../ui/theme/tokens';

describe('Editor controls', () => {
  it('uses the dark editor colors and preserves the light theme', () => {
    expect(editorPalette(darkPalette)).toMatchObject({
      bgCanvas: '#131418',
      bgSurface: '#191b20',
      group: '#23252c',
      textSecondary: '#a4a7b0',
      accent: '#ff8098',
      accentSoft: '#3b222a',
    });
    expect(editorPalette(lightPalette)).toMatchObject(lightPalette);
  });

  test.each([
    [320, 400, 0],
    [390, 620, 34],
    [640, 220, 21],
    [600, 840, 20],
    [768, 900, 20],
    [1024, 640, 20],
  ])('keeps the hint clear of the controls and home indicator at %ix%i', (width, height, inset) => {
    const bottom = inset + 12;
    const hint = pageHintLayout(width, height, bottom);
    expect(hint.width).toBeGreaterThanOrEqual(260);
    // A page close to or below the viewport edge used to have the button drawn over it.
    for (const pageEnd of [hint.maxTop - 11, height - 10, height + 20]) {
      expect(pageHintTop(pageEnd, height, hint.maxTop)).toBeGreaterThan(height);
    }
    expect(pageHintTop(hint.maxTop - 12, height, hint.maxTop)).toBe(hint.maxTop);

    for (const zoom of [0.5, 1, 2, 4.5]) {
      const totalHeight = 1600;
      const bounds = computeCameraBounds({
        totalHeight,
        totalWidth: 768,
        viewportWidth: width,
        viewportHeight: height,
        fitScale: 0.8,
        zoom,
        viewMode: 'vertical',
        verticalEndPadding: hint.endPadding,
      });
      const pageEnd = bounds.minPanY + totalHeight * (0.8 * zoom);
      const top = pageHintTop(pageEnd, height, hint.maxTop);
      expect(top).toBeCloseTo(pageEnd + 12);
      expect(top + PAGE_HINT_HEIGHT).toBeLessThanOrEqual(height - bottom);
      expect(
        top + PAGE_HINT_HEIGHT <= height - bottom - 52 || (width - hint.width) / 2 >= 240,
      ).toBe(true);
    }
  });
});
