import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { FirstPagePreview } from '../../ui/components/FirstPagePreview';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { radii, spacing } from '../../ui/theme/tokens';
import { useEditorStore } from '../editor/editorStore';

export function ExportPreview({ index }: { index: number }) {
  const { palette } = useTheme();
  const page = useEditorStore((s) => s.pages[index]);
  const id = page?.id;
  const loaded = useEditorStore((s) => id && s.loadedPageIds[id]);
  const strokes = useEditorStore((s) => (id ? s.strokesByPageId[id] : undefined));
  const objects = useEditorStore((s) => (id ? s.objectsByPageId[id] : undefined));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!id) return;
    let active = true;
    void useEditorStore
      .getState()
      .ensurePageLoaded(id)
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (!page || failed)
    return <Text style={{ color: palette.textSecondary }}>Preview unavailable</Text>;
  const scale = Math.min(180 / page.width, 144 / page.height);
  return (
    <View
      style={{
        alignItems: 'center',
        padding: spacing.sm,
        gap: spacing.xs,
        borderRadius: radii.md,
        backgroundColor: palette.bgSubtle,
      }}
    >
      <View
        testID={`export-preview-${index + 1}`}
        style={{ width: page.width * scale, height: page.height * scale, justifyContent: 'center' }}
      >
        {loaded ? (
          <FirstPagePreview
            page={page}
            content={{
              version: 1,
              pageId: page.id,
              updatedAt: page.updatedAt,
              strokes: strokes ?? [],
              objects: objects ?? [],
            }}
            fullDetail
          />
        ) : (
          <ActivityIndicator color={palette.accent} />
        )}
      </View>
      <Text style={{ color: palette.textSecondary, fontSize: 12 }}>Preview · Page {index + 1}</Text>
    </View>
  );
}
