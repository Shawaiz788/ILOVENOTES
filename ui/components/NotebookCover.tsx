/**
 * Tactile stationery notebook cover card used in the Library grid/list.
 * Features a bound left spine, cream paper belly-band label, subtle page-edge
 * thickness, heart motif watermark, and favorite badge.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Heart } from 'lucide-react-native';
import type { CoverStyleId } from '../../data/models/types';
import { useTheme } from '../theme/ThemeProvider';
import {
  createSoftShadow,
  NOTEBOOK_COVERS,
  radii,
  spacing,
  typography,
} from '../theme/tokens';

interface NotebookCoverProps {
  title: string;
  coverId: CoverStyleId;
  isFavorite?: boolean;
  pageCount?: number;
  compact?: boolean;
}

export function NotebookCover({
  title,
  coverId,
  isFavorite = false,
  pageCount,
  compact = false,
}: NotebookCoverProps) {
  const { palette } = useTheme();
  const theme = NOTEBOOK_COVERS[coverId] ?? NOTEBOOK_COVERS.rose_quartz;

  return (
    <View style={[styles.outerWrap, createSoftShadow(palette, 'md')]}>
      {/* Subtle stacked paper pages peeking on right edge */}
      <View
        style={[
          styles.paperEdge,
          {
            backgroundColor: palette.mode === 'dark' ? '#DDD8CE' : '#FAF7F0',
            borderColor: palette.border,
          },
        ]}
      />
      {/* Main hardcover body */}
      <View style={[styles.coverBody, { backgroundColor: theme.primary }]}>
        {/* Bound cloth spine */}
        <View style={[styles.spine, { backgroundColor: theme.spine }]} />

        {/* Decorative subtle crease highlight */}
        <View style={styles.spineCrease} />

        {/* Favorite heart badge */}
        {isFavorite ? (
          <View style={styles.favoriteBadge} accessibilityLabel="Favorite notebook">
            <Heart size={compact ? 12 : 14} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        ) : null}

        {/* Paper belly band with notebook title */}
        <View
          style={[
            styles.labelBand,
            compact && styles.labelBandCompact,
            { backgroundColor: theme.band },
          ]}
        >
          <Text
            numberOfLines={compact ? 1 : 2}
            style={[
              styles.labelTitle,
              compact && styles.labelTitleCompact,
            ]}
          >
            {title}
          </Text>
          {!compact && typeof pageCount === 'number' ? (
            <Text style={styles.labelMeta}>
              {pageCount} {pageCount === 1 ? 'page' : 'pages'}
            </Text>
          ) : null}
        </View>

        {/* Subtle heart emblem watermark at bottom-right */}
        {!compact ? (
          <View style={styles.watermark}>
            <Heart size={16} color={theme.accent} strokeWidth={1.75} opacity={0.55} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    width: '100%',
    aspectRatio: 0.74,
    position: 'relative',
  },
  paperEdge: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    right: -3,
    width: 8,
    borderTopRightRadius: radii.sm,
    borderBottomRightRadius: radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coverBody: {
    flex: 1,
    borderTopLeftRadius: radii.xs,
    borderBottomLeftRadius: radii.xs,
    borderTopRightRadius: radii.md,
    borderBottomRightRadius: radii.md,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  spine: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '12%',
  },
  spineCrease: {
    position: 'absolute',
    left: '12%',
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  favoriteBadge: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBand: {
    marginLeft: '18%',
    marginRight: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
  },
  labelBandCompact: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
  },
  labelTitle: {
    color: '#1A1B20',
    fontSize: typography.size.body,
    lineHeight: 20,
    fontWeight: typography.weight.semibold,
  },
  labelTitleCompact: {
    fontSize: typography.size.caption,
    lineHeight: 15,
  },
  labelMeta: {
    color: 'rgba(26, 27, 32, 0.58)',
    fontSize: typography.size.caption,
    lineHeight: typography.lineHeight.caption,
    fontWeight: typography.weight.regular,
    marginTop: spacing.xxs,
    fontVariant: ['tabular-nums'],
  },
  watermark: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
  },
});
