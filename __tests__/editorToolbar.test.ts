import {
  fixedHeaderLayout,
  readToolbarPlacement,
  visibleToolCount,
} from '../ui/responsive/editorToolbar';

describe('editor toolbar', () => {
  test.each(['fixed', 'floating', 'collapsible'])('restores %s', (value) => {
    expect(readToolbarPlacement(value)).toBe(value);
  });

  it('uses fixed by default and preserves a preference for bottom tools', () => {
    for (const value of [undefined, null, 'top', 'unknown']) {
      expect(readToolbarPlacement(value)).toBe('fixed');
    }
    expect(readToolbarPlacement('bottom')).toBe('floating');
  });

  test.each([320, 360, 390, 430, 620, 768, 834, 1024, 1194, 1366, 1512])(
    'centers tools at %i points',
    (width) => {
      const { inset, wing, center } = fixedHeaderLayout(width);
      expect(inset + wing + center / 2).toBe(width / 2);
      expect(center).toBeGreaterThanOrEqual(8 + 44 * 2);
    },
  );

  it('balances asymmetric landscape insets', () => {
    const { inset, wing, center } = fixedHeaderLayout(844, 44, 0);
    expect(inset).toBeGreaterThanOrEqual(44);
    expect(inset + wing + center / 2).toBe(422);
  });

  it('reserves fixed space for both mode controls on tablets and phones', () => {
    for (const [width, expected] of [
      [1194, 100],
      [390, 44],
    ] as const) {
      const { center, modeWidth } = fixedHeaderLayout(width);
      expect(modeWidth).toBe(expected);
      expect(visibleToolCount(center - 2 * modeWidth, 'inline', Array(11).fill(44))).toBe(
        width === 1194 ? 8 : 1,
      );
    }
  });

  it('reserves touch targets for More and collapse on floating docks', () => {
    expect(visibleToolCount(360, 'bottom', Array(10).fill(44))).toBe(5);
    expect(visibleToolCount(180, 'side', [34, 34, 34])).toBe(1);
    expect(visibleToolCount(800, 'side', [44, 44, 100])).toBe(2);
  });
});
