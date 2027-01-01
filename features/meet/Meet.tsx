import { version } from '../../package.json';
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
  ChevronDown,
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
import { JoinRoom } from './JoinRoom';
import { GuestPage } from './GuestPage';
import { publish } from './publish';
import {
  lastMeetingKey,
  parseLastMeeting,
  useMeet,
  broadcast,
  layout,
  warn,
  restrict,
  saveLocally,
  leave,
  listen,
  startRoom,
  toggleMic,
} from './session';
import { MeetingSafety, getSafety } from './MeetingSafety';
import type { Safety, Start } from './transport';

export function DepartureToast({ inPanel = false }: { inPanel?: boolean }) {
  const message = useMeet((s) => (s.panelOpen === inPanel ? s.network || s.departure : ''));
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.toast, { bottom: insets.bottom + 22, left: insets.left + 16 }]}
    >
      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={3}
        style={{ color: 'white', fontSize: 14, fontWeight: '500' }}
      >
        {message}
      </Text>
    </View>
  );
}
const nameKey = 'meet_name';
export function HostMic() {
  const { palette: p } = useTheme();
  const room = useMeet((s) => s.room);
  const mic = useMeet((s) => s.mic);
  const busy = useMeet((s) => s.busy);
  if (room?.mode !== 'class' || room.host !== room.id) return null;
  return (
    <IconButton
      icon={mic ? <Mic color={p.success} size={20} /> : <MicOff color={p.textPrimary} size={20} />}
      disabled={busy}
      onPress={() => void toggleMic()}
      accessibilityLabel={mic ? 'Mute microphone' : 'Unmute microphone'}
    />
  );
}

export function Meet({
  notebookId,
  stacked,
  compact,
  iconOnly,
}: {
  notebookId?: string;
  stacked?: boolean;
  compact?: boolean;
  iconOnly?: boolean;
}) {
  const { palette: p, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [safety, setSafety] = useState<Safety | null | undefined>(undefined);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [showSafety, toggleSafety] = useState(false);
  const [visible, show] = useState(false);
  const [role, selectRole] = useState<'Host' | 'Join' | null>(null);
  const [draft, input] = useState<string | null>(null);
  const last = useMeet((s) => s.lastMeeting);
  const tab = role ?? (last ? 'Join' : 'Host');
  const code = draft ?? last?.code ?? '';
  const [name, setName] = useState('');
  const [save, setSave] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [focused, setFocused] = useState(false);
  const state = useMeet();
  const { room, board, mic, busy, pending, error, notice, blocked, linked, count, paused } = state;
  const { members, denied, boards, focus, status, saving, total, hostName } = state;
  const locked = !!room && denied.includes(room.id);
  const host = !!room && room.host === room.id;
  const guest = !!room && !host;
  const voice = room?.mode === 'class';
  const title = voice ? 'Live class' : 'Shared notes';
  const panelVisible = focused && (visible || !!error || guest);
  // Native modals sit above the root navigator. Mount a single toast in the visible layer.
  useEffect(() => {
    if (!panelVisible) return;
    useMeet.setState({ panelOpen: true });
    return () => useMeet.setState({ panelOpen: false });
  }, [panelVisible]);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      if (host && notebookId && !paused) return publish(notebookId, broadcast, layout, warn);
    }, [host, notebookId, paused]),
  );
  useEffect(() => {
    if (!panelVisible || room || pending) return;
    let active = true;
    void getSafety(false)
      .then((value) => {
        if (active) setSafety(value);
      })
      .catch(() => {
        if (active) {
          setSafety(null);
          useMeet.setState({ error: 'Meet needs local storage. Please check available space.' });
        }
      });
    if (!useMeet.getState().lastMeeting) {
      void notesDb
        .getSetting(lastMeetingKey)
        .then((raw) => {
          const saved = parseLastMeeting(raw);
          if (active && saved && !useMeet.getState().lastMeeting)
            useMeet.setState({ lastMeeting: saved });
        })
        .catch(() => {});
    }
    void notesDb
      .getSetting(nameKey)
      .then((value) => {
        if (active && value) setName((old) => old || value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [panelVisible, room, pending]);

  const start = (request: Start) => {
    if (!safety) return;
    toggleSafety(false);
    setRulesOpen(false);
    show(true);
    setCopied(false);
    setConfirm(false);
    if (!name.trim()) {
      useMeet.setState({ error: 'Enter your name to continue.' });
      return;
    }
    void notesDb.setSetting(nameKey, name.trim()).catch(() => {});
    selectRole('code' in request ? 'Join' : 'Host');
    startRoom(request, name, 'code' in request && save, {
      ...safety,
      version,
      platform: Platform.OS,
    });
    setSafety(undefined);
  };
  const close = () => {
    setRulesOpen(false);
    if (guest) {
      setSafety(undefined);
      leave();
      selectRole('Join');
      input(null);
      show(true);
      return;
    }
    if (!room) {
      setSafety(undefined);
      leave();
      input(null);
      selectRole(null);
      setSave(false);
    }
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
      disabled={busy || locked}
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
  const library = !notebookId;
  const live = host && !!board;
  const ink = isDark && !live ? '#072F2C' : '#FFFFFF';
  const fill = live ? '#146447' : isDark ? '#80DACA' : '#096E67';
  const attention = state.network || blocked || notice || board?.missing;
  return (
    <>
      <View
        style={[
          styles.entry,
          library && styles.strip,
          library && { backgroundColor: isDark ? '#173D3E' : '#E3F3EF' },
        ]}
      >
        {library && (
          <Text
            numberOfLines={2}
            style={[styles.stripTitle, { color: isDark ? '#99E0D5' : '#0D665E' }]}
          >
            {host ? (voice ? 'Class in progress' : 'Sharing notes') : 'Start or join a session'}
          </Text>
        )}
        <Pressable
          testID="meet-open"
          accessibilityRole="button"
          accessibilityLabel={
            room ? compactLabel + ', open session controls' : 'Start or join a meeting'
          }
          onPress={() => show(true)}
          style={({ pressed }) => [
            styles.button,
            styles.launch,
            compact && { paddingHorizontal: 6, gap: 4, maxWidth: 76 },
            iconOnly && { width: 44, paddingHorizontal: 0 },
            {
              backgroundColor: fill,
              opacity: pressed ? 0.84 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            },
          ]}
        >
          {iconOnly ? (
            <Users size={20} color={ink} />
          ) : live ? (
            <View style={styles.liveDot} />
          ) : host ? null : (
            <Users size={compact ? 17 : 20} color={ink} />
          )}
          {!iconOnly && (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              style={{ color: ink, fontWeight: '600', fontSize: compact ? 14 : 15, flexShrink: 1 }}
            >
              {compactLabel}
            </Text>
          )}
          {attention ? <Text style={styles.alert}>!</Text> : null}
        </Pressable>
        {!stacked && <HostMic />}
      </View>
      <Modal
        transparent
        animationType="fade"
        visible={panelVisible}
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
                    {linked
                      ? (hostName || 'Host') + ' ' + boards.length + '/' + total + ' pages'
                      : 'Connecting...'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  style={styles.button}
                  onPress={() => toggleSafety(!showSafety)}
                >
                  <Text style={{ color: p.accent, fontWeight: '600' }}>
                    {showSafety ? 'Back' : 'Safety'}
                  </Text>
                </Pressable>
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
              <View
                style={{
                  paddingHorizontal: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Text style={[hint, { flex: 1 }]}>
                  {locked ? 'Host disabled your mic' : voice ? 'View only' : 'Shared editing'}
                </Text>
                {saving ? (
                  <Text style={[hint, { flexShrink: 1 }]}>{status}</Text>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={saveLocally}
                    style={{ paddingVertical: 10 }}
                  >
                    <Text style={{ color: p.accent, fontWeight: '600' }}>Save a local copy</Text>
                  </Pressable>
                )}
              </View>
              {showSafety ? (
                <ScrollView contentContainerStyle={{ padding: 16 }}>
                  <MeetingSafety />
                </ScrollView>
              ) : boards.length ? (
                <GuestPage
                  boards={boards}
                  focus={focus}
                  edit={!voice}
                  followHost={state.followHost}
                  onFollowHost={(followHost) => useMeet.setState({ followHost })}
                />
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
                          Room code / {count} connected {count === 1 ? 'guest' : 'guests'}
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
                            ? 'Students join muted and can unmute unless restricted.'
                            : 'Anyone with the code can write on all shared pages.'}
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
                      <Text style={{ fontWeight: '600', color: p.textPrimary }}>
                        Participants ({members.length + 1})
                      </Text>
                      {row(showSafety ? 'Hide safety controls' : 'Report or block', () =>
                        toggleSafety(!showSafety),
                      )}
                      {showSafety && <MeetingSafety />}
                      <Text style={hint}>{hostName} (host)</Text>
                      {voice &&
                        members.length > 0 &&
                        row(
                          denied.length === members.length
                            ? 'Allow everyone to speak'
                            : 'Disable all student mics',
                          () =>
                            restrict(
                              denied.length === members.length ? [] : members.map((m) => m.id),
                            ),
                          MicOff,
                        )}
                      {members.map((m) => {
                        const muted = denied.includes(m.id);
                        return (
                          <View
                            key={m.id}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                          >
                            <Text style={{ flex: 1, color: p.textPrimary }}>{m.name}</Text>
                            {voice && (
                              <Pressable
                                accessibilityRole="button"
                                style={[
                                  styles.button,
                                  { backgroundColor: muted ? p.accentSoft : p.bgSubtle },
                                ]}
                                onPress={() =>
                                  restrict(
                                    muted ? denied.filter((id) => id !== m.id) : [...denied, m.id],
                                  )
                                }
                              >
                                <Text style={{ color: p.textPrimary }}>
                                  {muted ? 'Allow mic' : 'Disable mic'}
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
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
                          ? 'Live sharing is paused. Guests keep any saved copies.'
                          : notebookId
                            ? 'Guests can browse and save all pages. Return to the library to pause sharing.'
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
                      <View
                        accessibilityRole="tablist"
                        style={{
                          flexDirection: 'row',
                          backgroundColor: p.bgSubtle,
                          borderRadius: 14,
                          padding: 4,
                          gap: 4,
                        }}
                      >
                        {(['Host', 'Join'] as const).map((option) => {
                          const selected = tab === option;
                          return (
                            <Pressable
                              key={option}
                              accessibilityRole="tab"
                              accessibilityState={{ selected }}
                              onPress={() => {
                                selectRole(option);
                                useMeet.setState({ error: '' });
                              }}
                              style={{
                                flex: 1,
                                minHeight: 44,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 7,
                                borderRadius: 11,
                                backgroundColor: selected ? p.bgSurface : 'transparent',
                                borderWidth: 1,
                                borderColor: selected ? p.border : 'transparent',
                              }}
                            >
                              {option === 'Host' ? (
                                <Presentation
                                  size={18}
                                  color={selected ? p.accent : p.textSecondary}
                                />
                              ) : (
                                <Users size={18} color={selected ? p.accent : p.textSecondary} />
                              )}
                              <Text
                                style={{
                                  fontWeight: '600',
                                  fontSize: 15,
                                  color: selected ? p.textPrimary : p.textSecondary,
                                }}
                              >
                                {option}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      {error && (
                        <Text accessibilityLiveRegion="polite" style={{ color: p.danger }}>
                          {error}
                        </Text>
                      )}
                      <Text style={hint}>Your name</Text>
                      <TextInput
                        accessibilityLabel="Your name"
                        style={field}
                        maxLength={40}
                        placeholder="Name shown in meetings"
                        placeholderTextColor={p.textMuted}
                        value={name}
                        onChangeText={setName}
                      />
                      <Text style={hint}>
                        Saved on this device. Anyone with the room code can preview your name.
                      </Text>
                      {safety === undefined ? null : safety ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded: rulesOpen }}
                          onPress={() => setRulesOpen((open) => !open)}
                          style={{
                            minHeight: 44,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Text style={{ color: p.textPrimary, fontWeight: '600' }}>
                            Meeting rules
                          </Text>
                          {rulesOpen ? (
                            <ChevronDown size={16} color={p.textSecondary} />
                          ) : (
                            <ChevronRight size={16} color={p.textSecondary} />
                          )}
                        </Pressable>
                      ) : (
                        <Text style={{ color: p.textPrimary, fontWeight: '700' }}>
                          Meeting rules
                        </Text>
                      )}
                      {(safety === null || rulesOpen) && (
                        <>
                          <Text style={hint}>
                            Use a nickname and invite only people you trust. No harassment, hate,
                            threats, sexual or violent content, spam, or sharing material without
                            permission. Report or block anyone who breaks these rules. Violations
                            can lead to removal or suspension.
                          </Text>
                          <Text style={hint}>
                            Meet sends your name, a random installation ID and block list to the
                            room service. People with the code can preview names. Participants can
                            see each other’s network addresses, hear unmuted audio and keep copies
                            of all shared pages. Hosting shares each notebook you open. See Settings
                            for privacy details.
                          </Text>
                        </>
                      )}
                      {safety === undefined ? (
                        <ActivityIndicator color={p.accent} />
                      ) : !safety ? (
                        row(
                          'Agree and continue',
                          () => {
                            void getSafety()
                              .then(setSafety)
                              .catch(() =>
                                useMeet.setState({ error: 'Unable to save meeting preferences.' }),
                              );
                          },
                          undefined,
                          undefined,
                          'primary',
                        )
                      ) : tab === 'Host' ? (
                        <>
                          {row(
                            'Start class',
                            () => start({ mode: 'class' }),
                            Presentation,
                            'Teach with audio. Everyone starts muted. Up to 6 people.',
                          )}
                          {row(
                            'Share notes',
                            () => start({ mode: 'notes' }),
                            NotebookPen,
                            'Write together without audio. Up to 12 people.',
                          )}
                          <Text style={hint}>
                            While hosting, guests can browse and save every page of each notebook
                            you open. Only share codes with people you trust.
                          </Text>
                        </>
                      ) : (
                        <JoinRoom
                          code={code}
                          change={(value) => {
                            input(value);
                            useMeet.setState({ error: '' });
                          }}
                          last={last}
                          save={save}
                          toggleSave={() => setSave(!save)}
                          safety={safety}
                          active={panelVisible}
                          join={() => start({ code })}
                        />
                      )}
                    </>
                  )}
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          )}
          <DepartureToast inPanel />
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}
const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    zIndex: 1000,
    elevation: 6,
    backgroundColor: 'rgba(27,39,47,0.92)',
    maxWidth: '85%',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  strip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14 },
  stripTitle: { flex: 1, fontSize: 14, fontWeight: '600', marginRight: 4 },
  launch: { paddingHorizontal: 16, gap: 8, borderRadius: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#87FFC3' },
  alert: {
    position: 'absolute',
    right: -3,
    top: -3,
    width: 17,
    height: 17,
    lineHeight: 17,
    textAlign: 'center',
    borderRadius: 9,
    overflow: 'hidden',
    fontWeight: '700',
    backgroundColor: '#FFDC84',
    color: '#352706',
    fontSize: 12,
  },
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
