import { editorPalette } from '../features/editor/editorAppearance';
import { PAGE_HINT_HEIGHT, pageHintLayout } from '../ui/responsive/pageHint';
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
