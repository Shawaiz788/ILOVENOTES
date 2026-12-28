import React, { createContext, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme/ThemeProvider';

export function signalStartup(stage: 'opening' | 'ready' | 'error') {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('notes:startup', { detail: stage }));
  }
}

export function LoadingBar({ label }: { label: string }) {
  const { palette } = useTheme();
  if (Platform.OS !== 'web') return <ActivityIndicator size="large" color={palette.accent} />;
  return (
    <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 12 }}>
      <Text style={{ color: palette.textPrimary, fontSize: 15 }}>{label}</Text>
      <progress aria-label={label} style={{ accentColor: palette.accent, width: 180 }} />
    </View>
  );
}

// Expo lazy routes may have no content while their chunk downloads. Each
// stack entry owns its own fallback, including when returning via history.
const ScreenMounted = createContext<() => void>(() => {});
export function useScreenMounted() {
  const mounted = useContext(ScreenMounted);
  useEffect(() => mounted(), [mounted]);
}

export function WebScreen({ children }: React.PropsWithChildren) {
  const { palette } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [slow, setSlow] = useState(false);
  const markMounted = React.useCallback(() => setMounted(true), []);
  useEffect(() => {
    if (mounted) return;
    const timer = setTimeout(() => setSlow(true), 200);
    return () => clearTimeout(timer);
  }, [mounted]);
  return (
    <ScreenMounted.Provider value={markMounted}>
      {children}
      {slow && !mounted && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: palette.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <LoadingBar label="Opening screen…" />
        </View>
      )}
    </ScreenMounted.Provider>
  );
}
