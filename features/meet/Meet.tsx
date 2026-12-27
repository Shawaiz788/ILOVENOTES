import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  ChevronRight,
  Mic,
  MicOff,
  NotebookPen,
  Presentation,
  Share2,
  Users,
  X,
  Volume2,
} from 'lucide-react-native';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { IconButton } from '../../ui/components/IconButton';
import { notesDb } from '../../data/db/database';
import { GuestPage } from './GuestPage';
import { publish } from './publish';
import { useMeet, broadcast, configuredUrl, leave, listen, startRoom, toggleMic } from './session';
import type { Start } from './transport';

const serverKey = 'meet_server';
export function Meet({ notebookId }: { notebookId?: string }) {
  const { palette: p } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, show] = useState(false);
  const [code, input] = useState('');
  const [base, setBase] = useState<string>(configuredUrl);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [focused, setFocused] = useState(false);
  const state = useMeet();
  const { room, board, mic, busy, pending, error, notice, blocked, linked, count, paused } = state;
  const host = !!room && room.host === room.id;
  const guest = !!room && !host;
  const voice = room?.mode === 'class';
  const title = voice ? 'Live class' : 'Shared notes';
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      if (host && notebookId && !paused) return publish(notebookId, broadcast);
    }, [host, notebookId, paused]),
  );
  useEffect(() => {
    if (!configuredUrl && visible)
      void notesDb
        .getSetting(serverKey)
        .then((url) => {
          if (url) setBase((old) => old || url);
        })
        .catch(() => {});
  }, [visible]);

  const start = (request: Start) => {
    show(true);
    setCopied(false);
    setConfirm(false);
    startRoom(request, base);
    if (!configuredUrl && useMeet.getState().pending)
      void notesDb.setSetting(serverKey, base.trim()).catch(() => {});
  };
  const close = () => {
    if (guest) {
      leave();
      input('');
    }
    if (!room) leave();
    setCopied(false);
    setConfirm(false);
    show(false);
  };
  const share = async () => {
    if (!room) return;
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(room.code);
        setCopied(true);
      } else
        await Share.share({
          message:
            'Join my ' + title.toLowerCase() + ' in I Love Notes. Open Meet and enter ' + room.code,
        });
    } catch {
      useMeet.setState({ notice: 'Select the code above to copy it manually.' });
    }
  };
  const row = (
    label: string,
    action: () => void,
    Icon?: typeof Users,
    detail?: string,
    kind: 'normal' | 'primary' | 'danger' = 'normal',
    disabled = false,
  ) => {
    const ink = kind === 'danger' ? p.danger : kind === 'primary' ? p.textOnAccent : p.textPrimary;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={detail}
        disabled={disabled}
        onPress={action}
        style={({ pressed }) => [
          styles.row,
          {
            opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
            backgroundColor:
              kind === 'primary' ? p.accent : kind === 'danger' ? p.dangerSoft : p.bgSubtle,
          },
        ]}
      >
        {Icon && <Icon size={21} color={kind === 'normal' ? p.accent : ink} />}
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            style={{
              fontWeight: '600',
              fontSize: 16,
              color: ink,
              textAlign: Icon ? 'left' : 'center',
            }}
          >
            {label}
          </Text>
          {detail && (
            <Text style={{ fontSize: 14, lineHeight: 19, color: p.textSecondary }}>{detail}</Text>
          )}
        </View>
        {detail && <ChevronRight color={p.textSecondary} size={18} />}
      </Pressable>
    );
  };
  const field = [
    styles.field,
    { backgroundColor: p.bgCanvas, borderColor: p.border, color: p.textPrimary },
  ];
  const hint = { color: p.textSecondary, fontSize: 14, lineHeight: 20 };
  const micButton = voice ? (
    <IconButton
      icon={mic ? <Mic color={p.success} size={20} /> : <MicOff color={p.textPrimary} size={20} />}
      disabled={busy}
      onPress={() => void toggleMic()}
      accessibilityLabel={mic ? 'Mute microphone' : 'Unmute microphone'}
    />
  ) : null;
  const feedback = (
    <>
      {blocked && row('Enable sound', () => void listen(), Volume2)}
      {notice && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss message"
          onPress={() => useMeet.setState({ notice: '' })}
        >
          <Text accessibilityLiveRegion="polite" style={[hint, { padding: 6, color: p.danger }]}>
            {notice} ×
          </Text>
        </Pressable>
      )}
    </>
  );
  const safe = {
    paddingTop: insets.top,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };
  const compactLabel = host ? (board ? 'Live' : 'Paused') : 'Meet';
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 6 }}>
        <Pressable
          testID="meet-open"
          accessibilityRole="button"
          accessibilityLabel={room ? 'Open session controls' : 'Start or join a meeting'}
          onPress={() => show(true)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: pressed ? p.bgSubtle : host ? p.successSoft : p.accentSoft },
          ]}
        >
          <Users size={17} color={host ? p.success : p.accent} />
          <Text
            style={{ color: host ? p.success : p.textPrimary, fontWeight: '600', fontSize: 14 }}
          >
            {compactLabel}
          </Text>
          {blocked || notice || board?.missing ? <Text style={{ color: p.danger }}>!</Text> : null}
        </Pressable>
        {host && micButton}
      </View>
      <Modal
        transparent
        animationType="fade"
        visible={focused && (visible || !!error || guest)}
        onRequestClose={close}
        supportedOrientations={[
          'portrait',
          'landscape',
          'portrait-upside-down',
          'landscape-left',
          'landscape-right',
        ]}
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          {guest ? (
            <View style={[{ flex: 1, backgroundColor: p.bgSurface }, safe]}>
              <View style={styles.guestHeader}>
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    style={{ fontWeight: '700', fontSize: 17, color: p.textPrimary }}
                  >
                    {title}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: p.textSecondary }}>
                    {board
                      ? 'Page ' + board.number + (voice ? ' · View only' : ' · Saved by host')
                      : linked
                        ? 'Connected'
                        : 'Connecting…'}
                  </Text>
                </View>
                {micButton}
                <Pressable
                  onPress={close}
                  accessibilityRole="button"
                  style={[styles.button, { backgroundColor: p.dangerSoft }]}
                >
                  <Text style={{ color: p.danger, fontWeight: '600' }}>Leave</Text>
                </Pressable>
              </View>
              {feedback}
              {board ? (
                <GuestPage board={board} edit={!voice} key={board.page.id} />
              ) : (
                <View style={styles.wait}>
                  {linked ? (
                    <NotebookPen size={34} color={p.accent} />
                  ) : (
                    <ActivityIndicator color={p.accent} />
                  )}
                  <Text style={{ color: p.textPrimary, fontWeight: '600', textAlign: 'center' }}>
                    {linked ? 'Waiting for the host to open a page' : 'Connecting to the host…'}
                  </Text>
                  {voice && !mic && <Text style={hint}>Your microphone is muted.</Text>}
                </View>
              )}
            </View>
          ) : (
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={[styles.scrim, safe, { backgroundColor: p.bgOverlay }]}
            >
              <View style={[styles.sheet, { backgroundColor: p.bgSurface }]}>
                <View style={styles.guestHeader}>
                  <Text
                    accessibilityRole="header"
                    style={{ color: p.textPrimary, fontWeight: '700', fontSize: 22, flex: 1 }}
                  >
                    {room ? title : 'Meet'}
                  </Text>
                  <IconButton
                    accessibilityLabel={pending ? 'Cancel connection' : 'Close'}
                    icon={<X size={20} color={p.textPrimary} />}
                    onPress={close}
                  />
                </View>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ gap: 12, paddingHorizontal: 18, paddingBottom: 20 }}
                >
                  {pending ? (
                    <View style={styles.wait}>
                      <ActivityIndicator color={p.accent} />
                      <Text style={hint}>
                        Connecting… A sleeping server can take a minute to start.
                      </Text>
                      {row('Cancel', close)}
                    </View>
                  ) : room ? (
                    <>
                      <View
                        style={{
                          backgroundColor: p.accentSoft,
                          padding: 16,
                          borderRadius: 16,
                          gap: 5,
                        }}
                      >
                        <Text style={hint}>
                          Room code · {count} connected {count === 1 ? 'guest' : 'guests'}
                        </Text>
                        <Text
                          selectable
                          adjustsFontSizeToFit
                          numberOfLines={1}
                          style={{
                            color: p.textPrimary,
                            fontSize: 28,
                            fontWeight: '700',
                            letterSpacing: 2,
                          }}
                        >
                          {room.code.slice(0, 5)} {room.code.slice(5)}
                        </Text>
                        <Text style={hint}>
                          {voice
                            ? 'Anyone with the code can listen and speak.'
                            : 'Anyone with the code can write on your current page.'}
                        </Text>
                      </View>
                      {row(
                        Platform.OS === 'web'
                          ? copied
                            ? 'Code copied'
                            : 'Copy code'
                          : 'Share code',
                        () => void share(),
                        Share2,
                      )}
                      {voice &&
                        row(
                          mic ? 'Mute microphone' : 'Unmute microphone',
                          () => void toggleMic(),
                          mic ? Mic : MicOff,
                          undefined,
                          'normal',
                          busy,
                        )}
                      {feedback}
                      {row(
                        paused ? 'Resume page sharing' : 'Pause page sharing',
                        () => useMeet.setState({ paused: !paused }),
                        Presentation,
                      )}
                      <Text style={hint}>
                        {paused
                          ? 'Guests cannot see your pages until you resume.'
                          : notebookId
                            ? 'Guests follow the page you open. Return to the library to pause page sharing.'
                            : 'Page sharing is paused. Each notebook you open will go live until you end the session.'}
                        {voice ? ' Audio stays connected.' : ''}
                      </Text>
                      {board?.missing && (
                        <Text style={{ color: p.danger }}>
                          Some images are cropped, unavailable or too large to share.
                        </Text>
                      )}
                      {confirm ? (
                        <>
                          <Text style={{ color: p.textPrimary }}>
                            End this session for everyone?
                          </Text>
                          {row(
                            'End for everyone',
                            () => {
                              leave();
                              show(false);
                              setConfirm(false);
                            },
                            undefined,
                            undefined,
                            'danger',
                          )}
                          {row('Keep session open', () => setConfirm(false))}
                        </>
                      ) : (
                        <>
                          {row(
                            notebookId ? 'Back to notebook' : 'Choose a notebook',
                            close,
                            undefined,
                            undefined,
                            'primary',
                          )}
                          {row(
                            'End session',
                            () => setConfirm(true),
                            undefined,
                            undefined,
                            'danger',
                          )}
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {error && (
                        <Text accessibilityLiveRegion="polite" style={{ color: p.danger }}>
                          {error}
                        </Text>
                      )}
                      {!configuredUrl && (
                        <>
                          <Text style={hint}>Meeting server · one-time setup</Text>
                          <TextInput
                            accessibilityLabel="Meeting server URL"
                            style={field}
                            placeholder="https://your-service.onrender.com"
                            placeholderTextColor={p.textMuted}
                            autoCorrect={false}
                            autoCapitalize="none"
                            keyboardType="url"
                            value={base}
                            onChangeText={setBase}
                          />
                        </>
                      )}
                      {row(
                        'Start class',
                        () => start({ mode: 'class' }),
                        Presentation,
                        'Present pages with group audio. Everyone starts muted. Up to 6 people.',
                      )}
                      {row(
                        'Share notes',
                        () => start({ mode: 'notes' }),
                        NotebookPen,
                        'Write together without audio. Edits save in your notebook. Up to 12 people.',
                      )}
                      <Text style={hint}>
                        While hosting, every notebook you open shares its current page. Only share
                        codes with people you trust.
                      </Text>
                      <View
                        style={{
                          height: StyleSheet.hairlineWidth,
                          backgroundColor: p.border,
                          marginVertical: 2,
                        }}
                      />
                      <Text style={{ fontSize: 16, fontWeight: '600', color: p.textPrimary }}>
                        Join with code
                      </Text>
                      <TextInput
                        style={[...field, { letterSpacing: 2 }]}
                        accessibilityLabel="Room code"
                        value={code}
                        placeholder="Enter 10 characters"
                        placeholderTextColor={p.textMuted}
                        autoCorrect={false}
                        autoCapitalize="characters"
                        returnKeyType="go"
                        onChangeText={(v) =>
                          input(
                            v
                              .toUpperCase()
                              .replace(/[^A-Z2-9]/g, '')
                              .slice(0, 10),
                          )
                        }
                        onSubmitEditing={() => {
                          if (code.length === 10) start({ code });
                        }}
                      />
                      {row(
                        'Join',
                        () => start({ code }),
                        undefined,
                        undefined,
                        'primary',
                        code.length !== 10,
                      )}
                    </>
                  )}
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          )}
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    paddingHorizontal: 11,
    gap: 6,
    borderRadius: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    minHeight: 48,
    gap: 11,
    borderRadius: 14,
  },
  guestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 6,
    paddingVertical: 7,
  },
  field: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12, fontSize: 16 },
  wait: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, gap: 14 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: '94%', maxWidth: 460, maxHeight: '94%', borderRadius: 22, overflow: 'hidden' },
});
