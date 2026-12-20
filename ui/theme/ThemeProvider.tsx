import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useSettingsStore } from '../../features/settings/settingsStore';
import {
  buildThemePalette,
  lightPalette,
  type ResolvedTheme,
  type ThemeMode,
  type ThemePalette,
} from './tokens';

interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  palette: ThemePalette;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeMode: 'system',
  resolvedTheme: 'light',
  isDark: false,
  palette: lightPalette,
  setThemeMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const themeMode = useSettingsStore((s) => s.themeMode);
  const accentColorId = useSettingsStore((s) => s.accentColorId);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);

  const value = useMemo<ThemeContextValue>(() => {
    const resolvedTheme: ResolvedTheme =
      themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
    return {
      themeMode,
      resolvedTheme,
      isDark: resolvedTheme === 'dark',
      palette: buildThemePalette(resolvedTheme, accentColorId),
      setThemeMode,
    };
  }, [themeMode, accentColorId, systemScheme, setThemeMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
