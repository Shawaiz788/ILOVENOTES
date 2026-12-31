import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { notesDb } from '../../data/db/database';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { leave, moderate, useMeet } from './session';
import type { Safety } from './transport';
import { supportEmail } from '../settings/privacy.json';

const key = 'meet_safety_v1';
async function saveSafety(safety: Safety) {
  const value = JSON.stringify(safety);
  await notesDb.setSetting(key, value);
  // The web storage fallback may be read-only or full.
  if ((await notesDb.getSetting(key)) !== value)
    throw new Error('Unable to save meeting preferences.');
}

export function getSafety(accept: false): Promise<Safety | null>;
export function getSafety(): Promise<Safety>;
export async function getSafety(accept = true): Promise<Safety | null> {
  const raw = await notesDb.getSetting(key);
  if (raw) return JSON.parse(raw);
  if (!accept) return null;
  const safety = { install: randomUUID(), blocks: [] };
  await saveSafety(safety);
  return safety;
}

export function MeetingSafety() {
  const { palette: p } = useTheme();
  const { participants, room } = useMeet();
  const [selected, select] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  if (!room) return null;
  const host = room.host === room.id;
  const target = participants.find((v) => v.id === selected);
  async function block() {
    if (!target) return;
    try {
      const safety = await getSafety();
      const blocks = [...new Set([...safety.blocks, target.ref])];
      if (blocks.length > 400) {
        setError('Block list full. Leave the room and contact support.');
        return;
      }
      await saveSafety({ ...safety, blocks });
      if (useMeet.getState().room !== room) return;
      if (host) moderate('block', target.id);
      else leave('Participant blocked. You left the meeting.');
      select('');
    } catch {
      setError('Could not save this block. Leave the room and try again.');
    }
  }
  const button = (label: string, action: () => void, danger = false, id = label) => (
    <Pressable
      key={id}
      accessibilityRole="button"
      onPress={action}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        backgroundColor: danger ? p.dangerSoft : p.bgSubtle,
        borderRadius: 12,
        paddingHorizontal: 12,
      }}
    >
      <Text style={{ color: danger ? p.danger : p.textPrimary, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '700', color: p.textPrimary }}>Report or block</Text>
      {target ? (
        <>
          <Text style={{ color: p.textPrimary }}>{target.name}</Text>
          {confirm ? (
            <>
              <Text style={{ color: p.textSecondary }}>
                This prevents future meetings together on these installations. Saved copies remain.
              </Text>
              {button(host ? 'Block and remove' : 'Block and leave', () => void block(), true)}
            </>
          ) : (
            <>
              <Text style={{ color: p.textSecondary }}>
                Choose a reason to send a report about this person or their content. Reports include
                the reason, meeting type, time and two safety IDs. No pages or audio are attached.
              </Text>
              {['Harassment', 'Offensive content', 'Unsafe behavior', 'Spam'].map((reason) =>
                button('Report · ' + reason, () => {
                  moderate('report', target.id, reason);
                  select('');
                }),
              )}
              {button('Block participant', () => setConfirm(true), true)}
            </>
          )}
          {button('Cancel', () => select(''))}
          {error && <Text style={{ color: p.danger }}>{error}</Text>}
        </>
      ) : (
        <>
          {participants.length < 2 && (
            <Text style={{ color: p.textSecondary }}>No other participants yet.</Text>
          )}
          {participants
            .filter((v) => v.id !== room.id)
            .map((v) =>
              button(
                v.name + (v.id === room.host ? ' (host)' : ''),
                () => {
                  select(v.id);
                  setConfirm(false);
                  setError('');
                },
                false,
                v.id,
              ),
            )}
        </>
      )}
      <Text selectable style={{ color: p.textSecondary }}>
        For follow-up or urgent concerns, contact {supportEmail}. Keep room codes private.
      </Text>
    </View>
  );
}
