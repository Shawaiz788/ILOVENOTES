import React from 'react';
import { View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { IconButton } from './IconButton';
import { StudioSlider } from './StudioSlider';
import { useTheme } from '../theme/ThemeProvider';
import { createSoftShadow } from '../theme/tokens';

export function ZoomPanel({
  percent,
  onChange,
  bottom,
  right = 12,
}: {
  percent: number;
  onChange: (scale: number) => void;
  bottom: number;
  right?: number;
}) {
  const { palette: p } = useTheme();
  return (
    <View
      testID="zoom-panel"
      style={[
        {
          position: 'absolute',
          right,
          bottom,
          width: '92%',
          maxWidth: 320,
          padding: 8,
          borderRadius: 18,
          borderColor: p.border,
          borderWidth: 1,
          backgroundColor: p.bgSurface,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          zIndex: 5,
        },
        createSoftShadow(p, 'md'),
      ]}
    >
      <IconButton
        accessibilityLabel="Decrease zoom"
        disabled={percent <= 50}
        icon={<Minus size={18} color={p.textPrimary} />}
        onPress={() => onChange(Math.max(50, percent - 10) / 100)}
      />
      <View style={{ flex: 1 }}>
        <StudioSlider
          label="Zoom"
          valueLabel={percent + '%'}
          min={50}
          max={450}
          step={1}
          value={percent}
          onChange={(value) => onChange(value / 100)}
        />
      </View>
      <IconButton
        accessibilityLabel="Increase zoom"
        disabled={percent >= 450}
        icon={<Plus size={18} color={p.textPrimary} />}
        onPress={() => onChange(Math.min(450, percent + 10) / 100)}
      />
    </View>
  );
}
