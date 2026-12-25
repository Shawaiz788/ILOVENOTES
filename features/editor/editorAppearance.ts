import type { ThemePalette } from '../../ui/theme/tokens';

export function editorPalette(theme: ThemePalette) {
  if (theme.mode === 'light') return { ...theme, group: theme.bgSubtle };
  return {
    ...theme,
    bgCanvas: '#131418',
    bgSurface: '#191b20',
    group: '#23252c',
    textSecondary: '#a4a7b0',
    textMuted: '#a4a7b0',
    accent: '#ff8098',
    accentSoft: '#3b222a',
  };
}
