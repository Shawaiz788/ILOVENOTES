/**
 * Accessible button component enforcing >=44pt touch target, soft tinted
 * shadows, subtle inner highlight on primary buttons, and pointer hover feedback.
 */

import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../theme/tokens';
import { hapticImpact } from '../utils/haptics';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  testID,
}: AppButtonProps) {
  const { palette, reduceMotion } = useTheme();
  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (isDisabled) return;
    void hapticImpact('light');
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={(state) => {
        const hovered = 'hovered' in state && Boolean(state.hovered);
        const pressed = state.pressed;

        let backgroundColor = palette.accent;
        let borderColor = 'transparent';
        let borderWidth = 0;

        if (variant === 'primary') {
          backgroundColor = !isDisabled && (pressed || hovered) ? palette.accentPressed : palette.accent;
          // Subtle inner top sheen simulated via crisp translucent border
          borderColor = 'rgba(255,255,255,0.22)';
          borderWidth = 1;
        } else if (variant === 'secondary') {
          backgroundColor = pressed || hovered ? palette.accentSoft : palette.bgSurface;
          borderColor = hovered ? palette.accentBorder : palette.border;
          borderWidth = 1;
        } else if (variant === 'ghost') {
          backgroundColor = pressed || hovered ? palette.bgSubtle : 'transparent';
        } else if (variant === 'danger') {
          backgroundColor = palette.dangerSoft;
          borderColor = palette.danger;
          borderWidth = 1;
        }

        return [
          styles.base,
          fullWidth && styles.fullWidth,
          variant === 'primary' && createSoftShadow(palette, 'accent'),
          {
            backgroundColor,
            borderColor,
            borderWidth,
            opacity: isDisabled ? 0.45 : pressed ? 0.92 : 1,
            transform: pressed && !reduceMotion ? [{ scale: 0.98 }] : undefined,
          },
          style,
        ];
      }}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' ? palette.textOnAccent : palette.accent}
        />
      ) : (
        <View style={styles.content}>
          {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
          <Text
            numberOfLines={1}
            style={[
              styles.label,
              {
                color:
                  variant === 'primary'
                    ? palette.textOnAccent
                    : variant === 'danger'
                      ? palette.danger
                      : palette.textPrimary,
              },
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget.minSize,
    minWidth: touchTarget.minSize,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    marginRight: spacing.xs,
  },
  label: {
    fontSize: typography.size.body,
    lineHeight: typography.lineHeight.body,
    fontWeight: typography.weight.semibold,
  },
});
