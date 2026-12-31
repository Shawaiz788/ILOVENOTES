import { version } from '../../package.json';
import type { Safety } from './transport';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, StyleSheet } from 'react-native';
import { Check, RefreshCw, Users } from 'lucide-react-native';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { configuredUrl, signalUrl, type LastMeeting } from './session';
import { previewRoom, type RoomPreview } from './previewRoom';

type Props = {
  code: string;
  change: (value: string) => void;
  last: LastMeeting | null;
  save: boolean;
  toggleSave: () => void;
  join: () => void;
  active: boolean;
  safety: Safety;
};
export function JoinRoom({ code, change, last, save, toggleSave, join, active, safety }: Props) {
  const { palette: p } = useTheme();
  const [refresh, reload] = useState(0);
  const [result, setResult] = useState<{ code: string; data: RoomPreview } | null>(null);
  const rejoin = last?.code === code;
  const preview = result?.code === code && active ? result.data : null;
  const ready = code.length === 10;
  useEffect(() => {
    if (!active || !ready) return;
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => {
      try {
        cancel = previewRoom(
          signalUrl(configuredUrl),
          code,
          (data) => setResult({ code, data }),
          { ...safety, version, platform: Platform.OS },
        );
      } catch {
        setResult({ code, data: { type: 'offline' } });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      cancel?.();
    };
  }, [code, ready, active, refresh, safety]);
  const info = preview?.type === 'preview' ? preview : null;
  const full = info && info.participants.length >= info.limit;
  const disabled = !ready || !!full || preview?.type === 'unavailable';
  const hint = { color: p.textSecondary, fontSize: 14, lineHeight: 20 };
  const text = { color: p.textPrimary, fontSize: 15, fontWeight: '600' as const };
  function chooseCode(value: string) {
    setResult(null);
    change(value);
  }
  return (
    <>
      <View style={styles.line}>
        <Text style={text}>{rejoin ? 'Last meeting' : 'Room code'}</Text>
        {rejoin ? (
          <Pressable accessibilityRole="button" hitSlop={6} onPress={() => chooseCode('')}>
            <Text style={{ color: p.accent, fontWeight: '600' }}>Use another code</Text>
          </Pressable>
        ) : last ? (
          <Pressable accessibilityRole="button" hitSlop={6} onPress={() => chooseCode(last.code)}>
            <Text style={{ color: p.accent, fontWeight: '600' }}>Last meeting</Text>
          </Pressable>
        ) : null}
      </View>
      {rejoin ? (
        <View style={[styles.code, { backgroundColor: p.bgSubtle }]}>
          <Text style={[text, { letterSpacing: 1.6 }]}>
            {code.slice(0, 5)} {code.slice(5)}
          </Text>
          <Text style={hint}>{last.mode === 'class' ? 'Live class' : 'Shared notes'}</Text>
        </View>
      ) : (
        <TextInput
          accessibilityLabel="Room code"
          placeholder="Enter 10 characters"
          placeholderTextColor={p.textMuted}
          style={[
            styles.field,
            { color: p.textPrimary, backgroundColor: p.bgCanvas, borderColor: p.border },
          ]}
          value={code}
          onChangeText={(v) =>
            chooseCode(
              v
                .toUpperCase()
                .replace(/[^A-Z2-9]/g, '')
                .slice(0, 10),
            )
          }
          autoCorrect={false}
          autoCapitalize="characters"
          returnKeyType="done"
        />
      )}
      {ready && (
        <View
          style={[styles.preview, { backgroundColor: p.bgSubtle }]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.line}>
            <Users color={p.textSecondary} size={18} />
            <Text style={[info ? text : hint, { flex: 1 }]}>
              {info
                ? (rejoin ? '' : info.mode === 'class' ? 'Live class   ' : 'Shared notes   ') +
                  info.participants.length +
                  ' of ' +
                  info.limit +
                  ' in room' +
                  (full ? ' (full)' : '')
                : preview?.type === 'unavailable'
                  ? 'Meeting ended or code not found.'
                  : preview?.type === 'offline'
                    ? 'Preview unavailable. You can still try joining.'
                    : 'Checking the room...'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh participants"
              onPress={() => {
                setResult(null);
                reload((v) => v + 1);
              }}
              style={styles.refresh}
            >
              <RefreshCw size={17} color={p.textSecondary} />
            </Pressable>
          </View>
          {info && (
            <Text style={[hint, { paddingBottom: 10 }]}>
              {info.participants
                .map((person) => person.name + (person.host ? ' (host)' : ''))
                .join(', ')}
            </Text>
          )}
        </View>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: save }}
        onPress={toggleSave}
        style={[styles.line, { minHeight: 44, justifyContent: 'flex-start' }]}
      >
        <View
          style={[
            styles.check,
            {
              borderColor: save ? p.accent : p.textSecondary,
              backgroundColor: save ? p.accent : 'transparent',
            },
          ]}
        >
          {save && <Check size={15} color={p.textOnAccent} />}
        </View>
        <Text style={text}>Save a local copy</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={join}
        style={({ pressed }) => [
          styles.join,
          { backgroundColor: p.accent, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={[text, { color: p.textOnAccent }]}>{rejoin ? 'Rejoin' : 'Join meeting'}</Text>
      </Pressable>
    </>
  );
}
const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  field: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 16,
    letterSpacing: 2,
  },
  code: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    flexWrap: 'wrap',
  },
  preview: { paddingHorizontal: 12, borderRadius: 12 },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  check: {
    height: 20,
    width: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  join: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
});
