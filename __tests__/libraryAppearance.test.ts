import { libraryMetrics, libraryPalette } from '../features/library/libraryAppearance';
import { computeLayout } from '../ui/responsive/useLayout';
import { darkPalette, lightPalette } from '../ui/theme/tokens';

describe('Home screen', () => {
  test.each([
    [320, 568, 0],
    [390, 844, 0],
    [844, 390, 94],
    [600, 1024, 0],
    [768, 1024, 0],
    [1005, 706, 0],
    [1366, 1024, 0],
  ])('fits the grid and folder controls at %ix%i', (width, height, insets) => {
    const layout = computeLayout(width, height);
    const m = libraryMetrics(layout, insets);
    const content =
      width - insets - 2 * m.padding - (layout.showPersistentSidebar ? m.sidebarWidth : 0);
    expect(m.columns * m.cardWidth + (m.columns - 1) * m.gap).toBeLessThanOrEqual(content);
    expect(m.folderWidth + 8 + 44).toBeLessThanOrEqual(content);
    expect(m.cardWidth).toBeGreaterThanOrEqual(130);
  });

  it('stacks actions and search on phones and keeps both rows horizontal on tablets', () => {
    expect(libraryMetrics(computeLayout(320, 568), 0)).toMatchObject({
      stackActions: true,
      stackSearch: true,
      narrow: true,
    });
    expect(libraryMetrics(computeLayout(1005, 706), 0)).toMatchObject({
      stackActions: false,
      stackSearch: false,
      columns: 4,
    });
  });

  it('applies the home colors locally and respects light mode', () => {
    expect(libraryPalette(darkPalette)).toMatchObject({
      bgCanvas: '#131418',
      bgSidebar: '#191b20',
      control: '#23252c',
      textMuted: '#a4a7b0',
      accent: '#ff8098',
      accentSoft: '#3b222a',
    });
    expect(libraryPalette(lightPalette)).toMatchObject(lightPalette);
  });
});
