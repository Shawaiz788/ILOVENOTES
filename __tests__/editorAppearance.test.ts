import { editorPalette } from '../features/editor/editorAppearance';
import { pageHintLayout, pageHintTop } from '../ui/responsive/pageHint';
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
    [600, 840, 20],
    [768, 900, 20],
    [1024, 640, 20],
  ])('keeps the hint clear of the controls and home indicator at %ix%i', (width, height, inset) => {
    const bottom = inset + 12;
    const hint = pageHintLayout(width, height, bottom);
    const top = pageHintTop(height - 10, height, hint.maxTop);
    expect(top + 44).toBeLessThanOrEqual(height - bottom);
    expect(top + 44 <= height - bottom - 52 || (width - hint.width) / 2 >= 240).toBe(true);
    expect(hint.width).toBeGreaterThanOrEqual(260);
    expect(pageHintTop(height + 20, height, hint.maxTop)).toBeGreaterThan(height);
    expect(pageHintTop(100, height, hint.maxTop)).toBe(112);
  });
});
