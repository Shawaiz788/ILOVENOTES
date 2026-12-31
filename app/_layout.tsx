import { Announcements } from '../features/updates/Announcements';
import { DepartureToast } from '../features/meet/Meet';
import React, { useEffect } from 'react';
import { WebScreen } from '../ui/LoadingBar';
import { Linking, Platform, StyleSheet, Text, View, Pressable } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { supportEmail } from '../features/settings/privacy.json';
import { version } from '../package.json';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useSettingsStore } from '../features/settings/settingsStore';
import { ThemeProvider, useTheme } from '../ui/theme/ThemeProvider';

// Keep notebook contents, stack traces and user identifiers out of feedback.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const subject = encodeURIComponent(
    'I Love Notes ' + version + ' · ' + Platform.OS + ' · Screen error',
  );
  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        backgroundColor: '#FFFBF6',
        padding: 28,
        gap: 18,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontSize: 23, fontWeight: '700', color: '#272331' }}
      >
        This screen stopped working
      </Text>
      <Text style={{ color: '#514951' }}>
        Try again. If it happens again, please tell us what you were doing. Leave private notes out
        of your report.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={{ paddingVertical: 14 }}
      >
        <Text style={{ color: '#A92E4D', fontWeight: '700' }}>Try again</Text>
      </Pressable>
      <Text
        selectable
        accessibilityRole="link"
        style={{ color: '#A92E4D' }}
        onPress={() =>
          void Linking.openURL('mailto:' + supportEmail + '?subject=' + subject).catch(() => {})
        }
      >
        Report a problem · {supportEmail}
      </Text>
    </View>
  );
}

function RootNavigator() {
  const [storageError, setStorageError] = React.useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const warn = () => setStorageError(true);
    window.addEventListener('notes:storage-error', warn);
    return () => window.removeEventListener('notes:storage-error', warn);
  }, []);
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
      {storageError && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setStorageError(false)}
          style={{ backgroundColor: '#86233f', padding: 14 }}
        >
          <Text accessibilityLiveRegion="assertive" style={{ color: 'white' }}>
            Browser storage failed. Download a backup in Settings before closing. Tap to dismiss.
          </Text>
        </Pressable>
      )}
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
