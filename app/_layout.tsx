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
  const { isDark, palette } = useTheme();
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);

  useEffect(() => {
    void hydrateSettings();
  }, [hydrateSettings]);

  return (
    <>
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
          animation: 'fade',
        }}
      />
      <DepartureToast />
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
