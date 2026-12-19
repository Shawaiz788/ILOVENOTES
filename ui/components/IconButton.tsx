/**
 * Accessible 44×44pt minimum icon button with active pill state,
 * pointer hover feedback (iPadOS / desktop), and optional haptics.
 */

import React from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radii, touchTarget } from '../theme/tokens';
import { hapticSelection } from '../utils/haptics';

interface IconButtonProps {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  active?: boolean;
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  active = false,
  disabled = false,
  size = touchTarget.minSize,
  style,
  testID,
}: IconButtonProps) {
  const { palette } = useTheme();
  const safeSize = Math.max(size, touchTarget.minSize);

  const handlePress = () => {
    if (disabled) return;
    void hapticSelection();
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active, disabled }}
      style={(state) => {
        const hovered = 'hovered' in state && Boolean(state.hovered);
        const pressed = state.pressed;

        return [
          styles.base,
          {
            width: safeSize,
            height: safeSize,
            borderRadius: radii.md,
            backgroundColor: active
              ? palette.accentSoft
              : pressed || hovered
                ? palette.bgSubtle
                : 'transparent',
            borderWidth: active ? 1 : 0,
            borderColor: active ? palette.accentBorder : 'transparent',
            opacity: disabled ? 0.35 : 1,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
          style,
        ];
      }}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
