import { editorPalette } from '../features/editor/editorAppearance';
import { PAGE_HINT_HEIGHT, pageHintInset, pageHintLayout, pageHintOffset } from '../ui/responsive/pageHint';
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

  it('follows the last edge only while the button fits below it', () => {
    expect(pageHintOffset(400, 600, 100)).toBe(400);
    expect(pageHintOffset(500, 600, 100)).toBe(500);
    for (const edge of [-1, 501, 800]) {
      expect(pageHintOffset(edge, 600, 100)).toBeGreaterThan(600);
    }
  });

  test('keeps the add action inside the paper as zoom changes', () => {
    expect(1024 - 2 * pageHintInset(1024, 300)).toBeCloseTo(276);
    expect(390 - 2 * pageHintInset(390, 390)).toBeCloseTo(358.8);
    expect(pageHintInset(390, 780)).toBe(0);
  });

  test.each([320, 390, 600, 739, 740, 768, 1024, 1366])(
    'reserves a fixed footer clear of controls at width %i',
    (width) => {
      const bottom = 34 + 12;
      const footer = pageHintLayout(width, bottom);
      expect(PAGE_HINT_HEIGHT).toBe(44);
      expect(footer.width).toBeGreaterThanOrEqual(260);
      expect(footer.width).toBeLessThanOrEqual(width - 32);
      const below = footer.height - 8 - PAGE_HINT_HEIGHT;
      expect(below).toBeGreaterThanOrEqual(bottom);
      expect(below >= bottom + 52 || (width - footer.width) / 2 >= 240).toBe(true);
      expect(pageHintLayout(width, 12).height).toBe(footer.height - 34);
    },
  );
});
