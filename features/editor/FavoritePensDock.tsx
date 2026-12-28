/**
 * CollaNote-style Floating Favorite Pens Dock for "I Love Notes".
 *
 * - Always visible on the notes canvas in the user's chosen corner/edge
 *   (top-left, top-right, mid-left, mid-right, bottom-left, bottom-right).
 * - Position AND favorite pen presets persist globally in SQLite across ALL notebooks!
 * - Single tap selects tool + color + thickness instantly; `+` saves the current pen;
 *   long-press removes a preset; dock-position button lets you pin to any corner/side.
 */

import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { Move, Plus } from 'lucide-react-native';
import type { FavoriteDockPosition, FavoritePenPreset, InkEffectId } from '../../data/models/types';
import { PenToolSymbol } from '../../ui/components/ToolIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editorPalette } from './editorAppearance';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { createSoftShadow, radii, spacing, typography } from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';

interface FavoritePensDockProps {
  presets: FavoritePenPreset[];
  position: FavoriteDockPosition;
  activeTool: string;
  activeColor: string;
  activeWidth: number;
  activeInkEffect: InkEffectId;
  bottomOffset: number;
  onSelectPreset: (preset: FavoritePenPreset) => void;
  onAddCurrent: () => void;
  onRemovePreset: (id: string) => void;
  onChangePosition: (pos: FavoriteDockPosition) => void;
}

const POSITION_OPTIONS: { id: FavoriteDockPosition; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'mid-left', label: 'Left Side' },
  { id: 'mid-right', label: 'Right Side' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

function renderEffectBadge(effect: InkEffectId | undefined, color: string) {
  if (!effect || effect === 'solid') return null;
  if (effect === 'rainbow') {
    return (
      <View
        style={[styles.effectMiniBadge, { backgroundColor: '#FF3B5C', borderColor: '#FFD60A' }]}
      />
    );
  }
  if (effect === 'neon') {
    return (
      <View style={[styles.effectMiniBadge, { backgroundColor: '#141626', borderColor: color }]} />
    );
  }
  if (effect === 'glitter') {
    return (
      <View
        style={[styles.effectMiniBadge, { backgroundColor: '#FFE066', borderColor: '#FFFFFF' }]}
      />
    );
  }
  if (effect === 'dotted' || effect === 'dashed') {
    return (
      <View
        style={[
          styles.effectMiniBadge,
          { backgroundColor: 'transparent', borderColor: color, borderStyle: 'dashed' },
        ]}
      />
    );
  }
  if (effect === 'outline') {
    return (
      <View style={[styles.effectMiniBadge, { backgroundColor: '#FFFFFF', borderColor: color }]} />
    );
  }
  if (effect === 'shadow') {
    return (
      <View style={[styles.effectMiniBadge, { backgroundColor: '#475569', borderColor: color }]} />
    );
  }
  return (
    <View style={[styles.effectMiniBadge, { backgroundColor: '#8B5CF6', borderColor: color }]} />
  );
}

export function FavoritePensDock({
  presets,
  position,
  activeTool,
  activeColor,
  activeWidth,
  activeInkEffect,
  bottomOffset,
  onSelectPreset,
  onAddCurrent,
  onRemovePreset,
  onChangePosition,
}: FavoritePensDockProps) {
  const palette = editorPalette(useTheme().palette);
  const insets = useSafeAreaInsets();
  const [pendingRemoval, setPendingRemoval] = useState<FavoritePenPreset | null>(null);
  const [posMenuOpen, setPosMenuOpen] = useState(false);

  const isVertical = position === 'mid-left' || position === 'mid-right';

  const containerPositionStyle: ViewStyle = (() => {
    const topOffset = spacing.sm;
    switch (position) {
      case 'top-left':
        return { top: topOffset, left: spacing.sm + insets.left };
      case 'top-right':
        return { top: topOffset, right: spacing.sm + insets.right };
      case 'mid-left':
        return {
          top: 8,
          bottom: bottomOffset,
          justifyContent: 'center',
          left: spacing.sm + insets.left,
        };
      case 'mid-right':
        return {
          top: 8,
          bottom: bottomOffset,
          justifyContent: 'center',
          right: spacing.sm + insets.right,
        };
      case 'bottom-left':
        return { bottom: bottomOffset, left: spacing.sm + insets.left };
      case 'bottom-right':
        return { bottom: bottomOffset, right: spacing.sm + insets.right };
    }
  })();

  const handleLongPress = (preset: FavoritePenPreset) => {
    void hapticImpact('medium');
    if (Platform.OS === 'web') {
      setPendingRemoval(preset);
      return;
    }
    Alert.alert('Remove Favorite Pen?', `Remove "${preset.label}" from your quick dock?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => onRemovePreset(preset.id),
      },
    ]);
  };

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[styles.anchor, containerPositionStyle, !isVertical && { maxWidth: '92%' }]}
      >
        <View
          style={[
            styles.dock,
            isVertical ? styles.dockVertical : styles.dockHorizontal,
            {
              backgroundColor: palette.group,
            },
          ]}
        >
          <ScrollView
            horizontal={!isVertical}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={isVertical ? styles.listVertical : styles.listHorizontal}
            style={isVertical ? styles.scrollVertLimit : styles.scrollHorizLimit}
          >
            {presets.map((preset) => {
              const isSelected =
                activeTool === preset.tool &&
                activeColor.toLowerCase() === preset.color.toLowerCase() &&
                Math.abs(activeWidth - preset.width) < 0.6 &&
                (preset.inkEffect ?? 'solid') === activeInkEffect;
              return (
                <Pressable
                  key={preset.id}
                  onPress={() => {
                    void hapticSelection();
                    onSelectPreset(preset);
                  }}
                  accessibilityRole="button"
                  accessibilityHint="Press and hold to remove from favorites"
                  onLongPress={() => handleLongPress(preset)}
                  accessibilityLabel={`Favorite pen ${preset.label}`}
                  style={[
                    styles.penBtn,
                    {
                      backgroundColor: isSelected ? palette.accentSoft : 'transparent',
                    },
                  ]}
                >
                  <PenToolSymbol
                    tool={preset.tool}
                    size={19}
                    color={isSelected ? palette.accent : palette.textPrimary}
                    inkColor={preset.color}
                  />
                  {renderEffectBadge(preset.inkEffect, preset.color)}
                  <View
                    style={[
                      styles.sizeDot,
                      {
                        backgroundColor: preset.color,
                        width: Math.min(10, Math.max(4, preset.width * 0.9)),
                        height: Math.min(10, Math.max(4, preset.width * 0.9)),
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </ScrollView>

          <View
            style={[
              isVertical ? styles.horizDivider : styles.vertDivider,
              { backgroundColor: palette.border },
            ]}
          />

          <Pressable
            onPress={() => {
              void hapticImpact('light');
              onAddCurrent();
            }}
            accessibilityLabel="Add current pen to favorites dock"
            style={styles.actionBtn}
          >
            <Plus size={16} color={palette.accent} />
          </Pressable>

          <Pressable
            onPress={() => {
              void hapticSelection();
              setPosMenuOpen((v) => !v);
            }}
            accessibilityLabel="Move favorites dock corner"
            style={[styles.actionBtn, posMenuOpen && { backgroundColor: palette.accentSoft }]}
          >
            <Move size={15} color={posMenuOpen ? palette.accent : palette.textSecondary} />
          </Pressable>
        </View>
      </View>
      {pendingRemoval && (
        <Modal transparent visible onRequestClose={() => setPendingRemoval(null)}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <Pressable
              accessibilityLabel="Dismiss removal"
              onPress={() => setPendingRemoval(null)}
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]}
            />
            <View
              style={{
                width: '100%',
                maxWidth: 340,
                padding: 20,
                borderRadius: 16,
                backgroundColor: palette.bgSurface,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{ color: palette.textPrimary, fontSize: 18, fontWeight: '600' }}
              >
                Remove favorite pen?
              </Text>
              <Text style={{ color: palette.textSecondary, marginVertical: 14 }}>
                Remove &quot;{pendingRemoval.label}&quot; from your favorites dock?
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.confirmButton}
                  onPress={() => setPendingRemoval(null)}
                >
                  <Text style={{ color: palette.textPrimary }}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.confirmButton, { backgroundColor: '#BC2946' }]}
                  onPress={() => {
                    onRemovePreset(pendingRemoval.id);
                    setPendingRemoval(null);
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '600' }}>Remove</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
      {posMenuOpen ? (
        <View style={styles.positionOverlay} pointerEvents="box-none">
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setPosMenuOpen(false)}
            accessibilityLabel="Close dock position picker"
          />
          <ScrollView
            style={[
              styles.posMenu,
              createSoftShadow(palette, 'lg'),
              {
                backgroundColor: palette.bgSurface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[styles.posTitle, { color: palette.textSecondary }]}>
              DOCK POSITION (SAVED)
            </Text>
            <View style={styles.posGrid}>
              {POSITION_OPTIONS.map((opt) => {
                const active = opt.id === position;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      void hapticSelection();
                      onChangePosition(opt.id);
                      setPosMenuOpen(false);
                    }}
                    style={[
                      styles.posChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgCanvas,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.posChipText,
                        {
                          color: active ? palette.accent : palette.textPrimary,
                          fontWeight: active
                            ? typography.weight.semibold
                            : typography.weight.regular,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  confirmButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  anchor: {
    position: 'absolute',
    zIndex: 15,
  },
  dock: {
    borderRadius: radii.md,
    padding: 4,
    alignItems: 'center',
  },
  dockVertical: {
    flexDirection: 'column',
    flexShrink: 1,
  },
  dockHorizontal: {
    flexDirection: 'row',
  },
  scrollVertLimit: {
    flexGrow: 0,
    maxHeight: 228,
    flexShrink: 1,
  },
  scrollHorizLimit: {
    flexGrow: 0,
    maxWidth: 232,
    flexShrink: 1,
  },
  listVertical: {
    flexDirection: 'column',
    gap: 2,
    alignItems: 'center',
  },
  listHorizontal: {
    flexDirection: 'row',
    gap: 2,
    alignItems: 'center',
  },
  penBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sizeDot: {
    position: 'absolute',
    bottom: 3,
    right: 3,
    borderRadius: radii.pill,
  },
  effectMiniBadge: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  horizDivider: {
    width: 24,
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  vertDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    marginHorizontal: 4,
  },
  actionBtn: {
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  positionOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  posMenu: {
    flexGrow: 0,
    maxHeight: '95%',
    width: 210,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.sm,
  },
  posTitle: {
    fontSize: 10,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.6,
    marginBottom: spacing.xs,
  },
  posGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  posChip: {
    width: '48%',
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  posChipText: {
    fontSize: 11,
  },
});
