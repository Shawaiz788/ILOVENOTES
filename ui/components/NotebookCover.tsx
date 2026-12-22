/**
 * Tactile stationery notebook card used in the Library grid/list.
 * Supports 3 user-selectable display styles:
 * - `framed` (default): Cover color & bound spine framing a live preview of Page 1.
 * - `page`: Clean borderless full-bleed first-page preview.
 * - `cover`: Classic cloth hardcover with paper belly-band title & heart watermark.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Heart } from 'lucide-react-native';
import type {
  CoverStyleId,
  PageContent,
  PageMetadata,
  PaperBackgroundId,
  PaperTemplateId,
} from '../../data/models/types';
import type { NotebookCardStyle } from '../../features/library/libraryStore';
import { useTheme } from '../theme/ThemeProvider';
import {
  createSoftShadow,
  NOTEBOOK_COVERS,
  radii,
  spacing,
  typography,
} from '../theme/tokens';
import { FirstPagePreview } from './FirstPagePreview';

interface NotebookCoverProps {
  title: string;
  coverId: CoverStyleId;
  cardStyle?: NotebookCardStyle;
  firstPage?: PageMetadata | null;
  firstPageContent?: PageContent | null;
  defaultBackground?: PaperBackgroundId;
  defaultTemplateId?: PaperTemplateId;
  isFavorite?: boolean;
  pageCount?: number;
  compact?: boolean;
}

export function NotebookCover({
  title,
  coverId,
  cardStyle = 'framed',
  firstPage,
  firstPageContent,
  defaultBackground = 'cream',
  defaultTemplateId = 'lined',
  isFavorite = false,
  pageCount,
  compact = false,
}: NotebookCoverProps) {
  const { palette } = useTheme();
  const theme = NOTEBOOK_COVERS[coverId] ?? NOTEBOOK_COVERS.rose_quartz;

  // Style 2: Clean Full-Bleed First-Page Preview (no hardcover frame)
  if (cardStyle === 'page') {
    return (
      <View style={[styles.outerWrap, createSoftShadow(palette, 'md')]}>
        <View
          style={[
            styles.paperEdge,
            {
              backgroundColor: palette.mode === 'dark' ? '#DDD8CE' : '#FAF7F0',
              borderColor: palette.border,
            },
          ]}
        />
        <View
          style={[
            styles.pageOnlyBody,
            {
              borderColor: palette.border,
              backgroundColor: palette.bgSurface,
            },
          ]}
        >
          <FirstPagePreview
            page={firstPage}
            content={firstPageContent}
            fallbackBackground={defaultBackground}
            fallbackTemplateId={defaultTemplateId}
            compact={compact}
          />
          {isFavorite ? (
            <View style={styles.favoriteBadge} accessibilityLabel="Favorite notebook">
              <Heart size={compact ? 11 : 13} color="#FFFFFF" fill="#FFFFFF" />
            </View>
          ) : null}
          {!compact && typeof pageCount === 'number' ? (
            <View style={styles.pageCountPill}>
              <Text style={styles.pageCountPillText}>{pageCount}p</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  // Style 1 (Default): Stationery Cover Framing the First Page Preview
  if (cardStyle === 'framed') {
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
        {/* Main hardcover frame */}
        <View style={[styles.coverBody, { backgroundColor: theme.primary }]}>
          {/* Bound cloth spine */}
          <View style={[styles.spine, { backgroundColor: theme.spine }]} />

          {/* Decorative subtle crease highlight */}
          <View style={styles.spineCrease} />

          {/* Recessed inner frame window showing Page 1 */}
          <View
            style={[
              styles.frameWindowOuter,
              compact && styles.frameWindowOuterCompact,
            ]}
          >
            <View style={styles.frameWindowInner}>
              <FirstPagePreview
                page={firstPage}
                content={firstPageContent}
                fallbackBackground={defaultBackground}
                fallbackTemplateId={defaultTemplateId}
                compact={compact}
              />
            </View>
          </View>

          {/* Favorite heart badge */}
          {isFavorite ? (
            <View style={styles.favoriteBadge} accessibilityLabel="Favorite notebook">
              <Heart size={compact ? 11 : 13} color="#FFFFFF" fill="#FFFFFF" />
            </View>
          ) : null}

          {/* Compact page count badge */}
          {!compact && typeof pageCount === 'number' ? (
            <View style={styles.framedPagePill}>
              <Text style={styles.pageCountPillText}>{pageCount}p</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  // Style 3: Classic Stationery Cloth Cover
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
  pageOnlyBody: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'relative',
  },
  frameWindowOuter: {
    flex: 1,
    marginLeft: '17%',
    marginRight: '8%',
    marginVertical: '9%',
    borderRadius: radii.sm,
    padding: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  frameWindowOuterCompact: {
    marginLeft: '17%',
    marginRight: '8%',
    marginVertical: '8%',
    padding: 1,
    borderRadius: radii.xs,
  },
  frameWindowInner: {
    flex: 1,
    borderRadius: radii.xs,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(26, 27, 32, 0.14)',
  },
  pageCountPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(26, 27, 32, 0.62)',
  },
  framedPagePill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(26, 27, 32, 0.52)',
  },
  pageCountPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
});
