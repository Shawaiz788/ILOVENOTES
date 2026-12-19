import { computeLayout } from '../ui/responsive/useLayout';

describe('Responsive / Adaptive Layout Breakpoints (computeLayout)', () => {
  test('Small phone (360×640): compact, 2 columns, bottom toolbar, no persistent sidebar', () => {
    const l = computeLayout(360, 640);
    expect(l.breakpoint).toBe('compact');
    expect(l.orientation).toBe('portrait');
    expect(l.libraryColumns).toBe(2);
    expect(l.showPersistentSidebar).toBe(false);
    expect(l.editorToolbarMode).toBe('bottom');
    expect(l.showThumbnailSidePanel).toBe(false);
  });

  test('Large phone (430×932): compact, 2 columns, bottom toolbar', () => {
    const l = computeLayout(430, 932);
    expect(l.breakpoint).toBe('compact');
    expect(l.libraryColumns).toBe(2);
    expect(l.editorToolbarMode).toBe('bottom');
  });

  test('iPad mini portrait (744×1133): medium, 4 columns, floating top toolbar, thumbnail panel', () => {
    const l = computeLayout(744, 1133);
    expect(l.breakpoint).toBe('medium');
    expect(l.libraryColumns).toBeGreaterThanOrEqual(3);
    expect(l.showPersistentSidebar).toBe(false);
    expect(l.editorToolbarMode).toBe('floating-top');
    expect(l.showThumbnailSidePanel).toBe(true);
  });

  test('iPad Pro 13" portrait (1032×1376) & landscape (1376×1032): expanded, persistent sidebar, 4–5 columns', () => {
    const portrait = computeLayout(1032, 1376);
    expect(portrait.breakpoint).toBe('expanded');
    expect(portrait.showPersistentSidebar).toBe(true);
    expect(portrait.libraryColumns).toBeGreaterThanOrEqual(4);
    expect(portrait.editorToolbarMode).toBe('floating-top');

    const landscape = computeLayout(1376, 1032);
    expect(landscape.breakpoint).toBe('expanded');
    expect(landscape.orientation).toBe('landscape');
    expect(landscape.showPersistentSidebar).toBe(true);
    expect(landscape.libraryColumns).toBeGreaterThanOrEqual(5);
  });

  test('Android tablet landscape (1280×800): expanded with persistent sidebar', () => {
    const l = computeLayout(1280, 800);
    expect(l.breakpoint).toBe('expanded');
    expect(l.showPersistentSidebar).toBe(true);
    expect(l.libraryColumns).toBeGreaterThanOrEqual(4);
  });

  test('iPad Split View / Slide Over (420×1024): detects compact + isSplitView', () => {
    const l = computeLayout(420, 1024);
    expect(l.breakpoint).toBe('compact');
    expect(l.isSplitView).toBe(true);
    expect(l.showPersistentSidebar).toBe(false);
    expect(l.editorToolbarMode).toBe('bottom');
  });
});
