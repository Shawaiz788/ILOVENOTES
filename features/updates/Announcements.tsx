import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { usePathname } from 'expo-router';
import { version } from '../../package.json';
import { notesDb } from '../../data/db/database';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { configuredUrl, signalUrl, useMeet } from '../meet/session';
import { supportEmail } from '../settings/privacy.json';
import { choosePrompt, type Prompt } from './policy';

const historyKey = 'dismissed_announcements_v1';
export function Announcements() {
  const { palette: p } = useTheme();
  const [prompt, show] = useState<Prompt | null>(null);
  const [error, setError] = useState('');
  const meeting = useMeet((s) => !!s.room || s.pending || s.panelOpen || !!s.error);
  const path = usePathname();
  const last = useRef(0);
  const request = useRef<AbortController | null>(null);
  const seen = useRef(new Set<string>());
  const required = useRef(false);
  const check = useCallback(async (force = false) => {
    if (!configuredUrl || request.current || (!force && Date.now() - last.current < 300000)) return;
    last.current = Date.now();
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const base = signalUrl(configuredUrl).replace(/^ws/, 'http').slice(0, -5);
      const response = await fetch(base + '/app/v1/' + Platform.OS + '/' + version, {
        signal: controller.signal,
        credentials: 'omit',
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!data || typeof data !== 'object' || !('notice' in data)) throw Error();
      const saved = await notesDb.getSetting(historyKey).catch(() => null);
      if (controller.signal.aborted) return;
      try {
        const keys = JSON.parse(saved || '[]');
        if (Array.isArray(keys))
          for (const k of keys) if (typeof k === 'string') seen.current.add(k);
      } catch {
        /* Discard corrupt history. */
      }
      const next = choosePrompt(data, Platform.OS, version, seen.current);
      required.current = !!next?.required;
      show(next);
      setError(force && next?.required ? 'This version still needs an update.' : '');
    } catch {
      if (force && request.current === controller)
        setError('Could not check for updates. Please try again.');
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }, []);
  useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check(required.current);
    });
    return () => {
      sub.remove();
      request.current?.abort();
      request.current = null;
      last.current = 0;
    };
  }, [check]);
  if (!prompt || meeting || (!prompt.required && path !== '/')) return null;
  function dismiss() {
    if (!prompt || prompt.required) return;
    seen.current.add(prompt.key);
    void notesDb.setSetting(historyKey, JSON.stringify([...seen.current])).catch(() => {});
    show(null);
  }
  return (
    <Modal
      transparent
      visible
      animationType="fade"
      onRequestClose={dismiss}
      supportedOrientations={[
        'portrait',
        'landscape',
        'landscape-left',
        'landscape-right',
        'portrait-upside-down',
      ]}
    >
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 22,
          backgroundColor: 'rgba(16,18,31,0.48)',
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 430,
            maxHeight: '90%',
            borderRadius: 24,
            backgroundColor: p.bgSurface,
          }}
        >
          <ScrollView contentContainerStyle={{ padding: 24, gap: 14 }}>
            <Text style={{ color: p.accent, fontWeight: '700' }}>I Love Notes</Text>
            <Text
              accessibilityRole="header"
              style={{ fontSize: 24, fontWeight: '700', color: p.textPrimary }}
            >
              {prompt.title}
            </Text>
            <Text selectable style={{ fontSize: 16, lineHeight: 24, color: p.textSecondary }}>
              {prompt.body}
            </Text>
            {error ? (
              <Text accessibilityLiveRegion="polite" style={{ color: p.danger }}>
                {error}
              </Text>
            ) : null}
            {prompt.url && (
              <Action
                text="Update app"
                primary
                run={() =>
                  void Linking.openURL(prompt.url!)
                    .then(dismiss)
                    .catch(() => setError('Open your app store and search for I Love Notes.'))
                }
              />
            )}
            {prompt.required ? (
              <>
                <Action text="Check again" run={() => void check(true)} />
                <Text
                  selectable
                  onPress={() =>
                    void Linking.openURL('mailto:' + supportEmail).catch(() =>
                      setError(supportEmail),
                    )
                  }
                  style={{ color: p.accent, textAlign: 'center' }}
                >
                  Help · {supportEmail}
                </Text>
              </>
            ) : (
              <Action text={prompt.url ? 'Later' : 'Got it'} run={dismiss} primary={!prompt.url} />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Action({
  text,
  run,
  primary = false,
}: {
  text: string;
  run: () => void;
  primary?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={run}
      style={({ pressed }) => ({
        minHeight: 48,
        justifyContent: 'center',
        borderRadius: 14,
        backgroundColor: primary ? p.accent : p.bgSubtle,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={{
          textAlign: 'center',
          fontSize: 16,
          fontWeight: '600',
          color: primary ? p.textOnAccent : p.textPrimary,
        }}
      >
        {text}
      </Text>
    </Pressable>
  );
}
