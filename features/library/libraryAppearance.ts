import type { LayoutInfo } from '../../ui/responsive/useLayout';
import type { ThemePalette } from '../../ui/theme/tokens';

// Keep the library treatment local and respect the user's light-mode preference.
export function libraryPalette(theme: ThemePalette) {
  if (theme.mode === 'light') {
    return {
      ...theme,
      control: theme.bgSurface,
      selected: theme.bgSubtle,
      folder: theme.bgSurface,
    };
  }
  return {
    ...theme,
    bgCanvas: '#131418',
    bgSidebar: '#191b20',
    bgSurface: '#191b20',
    bgSubtle: '#292b33',
    control: '#23252c',
    selected: '#383b45',
    folder: '#1c1e24',
    textPrimary: '#f5f5f7',
    textSecondary: '#a4a7b0',
    textMuted: '#a4a7b0',
    accent: '#ff8098',
    accentSoft: '#3b222a',
    textOnAccent: '#191016',
  };
}

export function libraryMetrics(layout: LayoutInfo, safeInsets: number) {
  const sidebarWidth = layout.showPersistentSidebar
    ? Math.min(260, Math.max(208, Math.round(layout.width * 0.203)))
    : layout.sidebarWidth;
  const padding = layout.isCompact ? 16 : 26;
  const width =
    layout.width - safeInsets - padding * 2 - (layout.showPersistentSidebar ? sidebarWidth : 0);
  const gap = layout.isCompact ? 16 : 26;
  const columns = Math.max(
    1,
    Math.min(layout.libraryColumns, Math.floor((width + gap) / (130 + gap))),
  );
  const cardWidth = Math.min(
    layout.isCompact ? 208 : layout.width < 1100 ? 156 : 188,
    Math.floor((width - (columns - 1) * gap) / columns),
  );
  return {
    sidebarWidth,
    padding,
    gap,
    columns,
    cardWidth,
    stackActions: width < 460,
    stackSearch: width < 510,
    narrow: width < 350,
    folderWidth: Math.min(220, width - 52),
  };
}
