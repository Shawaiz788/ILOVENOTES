import { Announcements } from '../features/updates/Announcements';
import { DepartureToast } from '../features/meet/Meet';
import React, { useEffect } from 'react';
import { WebScreen } from '../ui/LoadingBar';
import { Platform, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useSettingsStore } from '../features/settings/settingsStore';
import { ThemeProvider, useTheme } from '../ui/theme/ThemeProvider';

function RootNavigator() {
  const { isDark, palette, reduceMotion } = useTheme();
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);

  useEffect(() => {
    void hydrateSettings();
  }, [hydrateSettings]);

  return (
    <>
      {Platform.OS === 'web' && (
        <style>{`
          [role="button"]:focus-visible {
            outline: 2px solid ${palette.accent};
            outline-offset: 1px;
          }
          [data-testid="new-notebook-title-input"]:focus,
          [data-testid="library-search"]:focus-within {
            outline: 2px solid ${palette.accent};
            outline-offset: -2px;
          }
          [data-testid="library-search"] input:focus { outline: none; }
          @media (prefers-reduced-motion: no-preference) {
            [role="button"] {
              transition: transform 120ms ease-out, opacity 120ms ease-out,
                background-color 140ms ease-out, border-color 140ms ease-out;
            }
            @media (hover: hover) and (pointer: fine) {
              [data-testid^="notebook-card-"]:hover { transform: translateY(-2px); }
            }
          }
        `}</style>
      )}
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenLayout={
          Platform.OS === 'web'
            ? ({ children, route }) =>
                ['index', 'editor/[notebookId]', 'settings'].includes(route.name) ? (
                  <WebScreen>{children}</WebScreen>
                ) : (
                  children
                )
            : undefined
        }
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.bgCanvas },
          animation: reduceMotion ? 'none' : 'fade',
        }}
      />
      <DepartureToast />
      <Announcements />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
