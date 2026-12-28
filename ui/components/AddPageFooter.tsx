import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { PAGE_HINT_HEIGHT, pageHintLayout } from '../responsive/pageHint';
import { hapticImpact } from '../utils/haptics';

interface Props {
  width: number;
  controlsBottom: number;
  color: string;
  background: string;
  nextPage: number;
  horizontal: boolean;
  ready?: boolean;
  onAdd: () => void;
}

export function AddPageFooter({
  width,
  controlsBottom,
  color,
  background,
  nextPage,
  horizontal,
  ready,
  onAdd,
}: Props) {
  const { left, right } = useSafeAreaInsets();
  const window = useWindowDimensions();
  const layout = pageHintLayout((width || window.width) - left - right, controlsBottom);
  const [compact, setCompact] = React.useState(false);
  const action = ready ? 'Release' : horizontal ? 'Swipe left or tap' : 'Scroll down or tap';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.footer,
        {
          paddingLeft: left,
          paddingRight: right,
        },
      ]}
    >
      <Pressable
        onLayout={({ nativeEvent }) => setCompact(nativeEvent.layout.width < 240)}
        accessibilityRole="button"
        accessibilityLabel={`Add Page ${nextPage}`}
        onPress={() => {
          void hapticImpact('light');
          onAdd();
        }}
        style={[styles.button, { width: layout.width, backgroundColor: background }]}
      >
        <Plus size={16} color={color} />
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>
          {compact ? (ready ? 'Release' : `Add Page ${nextPage}`) : `${action} to add Page ${nextPage}`}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', paddingTop: 8, flexShrink: 0 },
  button: {
    maxWidth: '100%',
    height: PAGE_HINT_HEIGHT,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  label: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
