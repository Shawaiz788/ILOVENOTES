import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { editorPalette } from './editorAppearance';

export type PhotoAnchor = { x: number; top: number; bottom: number };
type Photo = { id: string; uri: string };
const recent = requireOptionalNativeModule<{
  list(): Promise<Photo[]>;
  select(id: string): Promise<string>;
}>('RecentPhotos');

async function loadPhotos() {
  if (!recent) return [];
  if (Platform.OS === 'ios') {
    const result = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!result.granted) return [];
  } else if (Platform.OS === 'android') {
    const { READ_MEDIA_IMAGES, READ_EXTERNAL_STORAGE, READ_MEDIA_VISUAL_USER_SELECTED } =
      PermissionsAndroid.PERMISSIONS;
    const permission = Platform.Version >= 33 ? READ_MEDIA_IMAGES : READ_EXTERNAL_STORAGE;
    const allowed =
      (await PermissionsAndroid.check(permission)) ||
      (Platform.Version >= 34 && (await PermissionsAndroid.check(READ_MEDIA_VISUAL_USER_SELECTED)));
    if (!allowed) {
      const result = await PermissionsAndroid.requestMultiple(
        Platform.Version >= 34 ? [permission, READ_MEDIA_VISUAL_USER_SELECTED] : [permission],
      );
      if (!Object.values(result).includes(PermissionsAndroid.RESULTS.GRANTED)) return [];
    }
  }
  return recent.list();
}

export function PhotoMenu({
  anchor,
  above,
  close,
  pick,
  insert,
}: {
  anchor: PhotoAnchor;
  above: boolean;
  close: () => void;
  pick: (source: 'camera' | 'library') => Promise<void>;
  insert: (uri: string, ratio: number) => Promise<void>;
}) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const palette = editorPalette(useTheme().palette);
  const w = Math.min(342, width - safe.left - safe.right - 16);
  const left = Math.max(safe.left + 8, Math.min(anchor.x - w / 2, width - safe.right - w - 8));
  const top = Math.max(
    safe.top + 4,
    Math.min(above ? anchor.top - 188 : anchor.bottom + 6, height - safe.bottom - 184),
  );

  useEffect(() => {
    let active = true;
    loadPhotos()
      .catch(() => [])
      .then((items) => {
        if (active) setPhotos(items);
      });
    return () => {
      active = false;
    };
  }, []);

  async function select(photo: Photo) {
    if (!recent || busy) return;
    setBusy(true);
    try {
      const uri = await recent.select(photo.id);
      const size = await Image.getSize(uri);
      await insert(uri, size.width / size.height);
      close();
    } catch {
      setBusy(false);
      Alert.alert('Could not load photo', 'Try selecting it from the full gallery.');
    }
  }

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]}>
      <Pressable
        accessibilityLabel="Close image menu"
        disabled={busy}
        style={StyleSheet.absoluteFill}
        onPress={close}
      />
      <View
        style={{
          position: 'absolute',
          top,
          left,
          width: w,
          borderRadius: 16,
          padding: 12,
          gap: 8,
          backgroundColor: palette.bgSurface,
        }}
      >
        <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>Recent photos</Text>
        <View style={{ height: 76, justifyContent: 'center' }}>
          {busy || !photos ? (
            <ActivityIndicator color={palette.accent} />
          ) : photos.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {photos.map((photo, i) => (
                <Pressable
                  key={photo.id}
                  accessibilityLabel={'Insert recent photo ' + (i + 1)}
                  onPress={() => void select(photo)}
                >
                  <Image
                    source={{ uri: photo.uri }}
                    resizeMethod="resize"
                    style={{ width: 76, height: 76, borderRadius: 10 }}
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Text style={{ color: palette.textSecondary }}>
              No recent photos available. Choose an image from the gallery.
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['library', 'camera'] as const).map((source) => (
            <Pressable
              key={source}
              disabled={busy}
              onPress={() => {
                close();
                void pick(source);
              }}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 12,
                backgroundColor: palette.group,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: palette.accent }}>
                {source === 'library' ? 'Full gallery' : 'Camera'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
