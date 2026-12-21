/**
 * Goodnotes & CollaNote-inspired Sticker Studio Modal for "I Love Notes".
 *
 * Features:
 * - Instant search across sticker labels, categories & tags
 * - Filter tabs for All, Recent, Favorites, plus all 7 curated stationery packs
 * - Responsive 3-column (compact) / 4-column (tablet) live vector `StickerSvg` grid
 * - Quick Favorite star toggle + persistent SQLite/localStorage Recent & Favorites (`sticker_prefs_v1`)
 * - Thumb-zone quick controls for Size (`S`, `M`, `L`), Opacity (`100%`, `85%`, `65%`), and Flip H
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import {
  Clock,
  FlipHorizontal2,
  Search,
  Sparkles,
  Star,
  Sticker,
  X,
} from 'lucide-react-native';
import { notesDb } from '../../data/db/database';
import type { StickerCategoryId, StickerObjectPayload } from '../../data/models/types';
import {
  getStickerById,
  searchStickers,
  STICKER_CATALOG,
  STICKER_CATEGORIES,
  type StickerDefinition,
} from '../../engine/ink/stickers';
import { StickerSvg } from '../../ui/components/StickerSvg';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';

export interface StickerLibraryModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectSticker: (
    payload: StickerObjectPayload,
    size: { width: number; height: number },
  ) => void;
}

type FilterTabId = 'all' | 'recent' | 'favorites' | StickerCategoryId;
type SizePresetId = 'S' | 'M' | 'L';

interface StickerPrefs {
  recentIds: string[];
  favoriteIds: string[];
}

const STICKER_PREFS_KEY = 'sticker_prefs_v1';
const MAX_RECENT_STICKERS = 24;

const SIZE_PRESETS: readonly { id: SizePresetId; label: string; scale: number }[] = [
  { id: 'S', label: 'S', scale: 0.72 },
  { id: 'M', label: 'M', scale: 1.0 },
  { id: 'L', label: 'L', scale: 1.4 },
] as const;

const OPACITY_PRESETS: readonly { label: string; value: number }[] = [
  { label: '100%', value: 1 },
  { label: '85%', value: 0.85 },
  { label: '65%', value: 0.65 },
] as const;

const SUGGESTED_TAGS = ['washi', 'heart', 'todo', 'sticky', 'star', 'arrow'] as const;

function parseStickerPrefs(raw: string | null): StickerPrefs {
  if (!raw) return { recentIds: [], favoriteIds: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<StickerPrefs>;
    const recentIds = Array.isArray(parsed.recentIds)
      ? parsed.recentIds.filter((id): id is string => typeof id === 'string' && Boolean(getStickerById(id)))
      : [];
    const favoriteIds = Array.isArray(parsed.favoriteIds)
      ? parsed.favoriteIds.filter((id): id is string => typeof id === 'string' && Boolean(getStickerById(id)))
      : [];
    return {
      recentIds: recentIds.slice(0, MAX_RECENT_STICKERS),
      favoriteIds,
    };
  } catch {
    return { recentIds: [], favoriteIds: [] };
  }
}

interface StickerGridTileProps {
  sticker: StickerDefinition;
  isFavorite: boolean;
  opacity: number;
  flipX: boolean;
  columns: number;
  onSelect: (sticker: StickerDefinition) => void;
  onToggleFavorite: (stickerId: string) => void;
}

const StickerGridTile = React.memo(function StickerGridTile({
  sticker,
  isFavorite,
  opacity,
  flipX,
  columns,
  onSelect,
  onToggleFavorite,
}: StickerGridTileProps) {
  const { palette, isDark } = useTheme();
  const thumbW = columns >= 4 ? 76 : 70;
  const thumbH = columns >= 4 ? 58 : 54;

  return (
    <View style={[styles.tileOuter, { flex: 1 / columns }]}>
      <Pressable
        onPress={() => onSelect(sticker)}
        accessibilityRole="button"
        accessibilityLabel={`Insert ${sticker.label} sticker`}
        style={({ pressed }) => [
          styles.tileCard,
          {
            backgroundColor: palette.bgSurface,
            borderColor: isFavorite ? palette.accentBorder : palette.border,
            opacity: pressed ? 0.82 : 1,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          },
        ]}
      >
        <View
          style={[
            styles.tileWell,
            { backgroundColor: isDark ? '#262A36' : '#FCF9F2' },
          ]}
        >
          <StickerSvg
            sticker={sticker}
            width={thumbW}
            height={thumbH}
            opacity={opacity}
            flipX={flipX}
          />
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite(sticker.id);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              isFavorite ? `Remove ${sticker.label} from favorites` : `Favorite ${sticker.label}`
            }
            style={[
              styles.favBadgeBtn,
              {
                backgroundColor: isFavorite
                  ? palette.accentSoft
                  : isDark
                    ? 'rgba(20, 22, 30, 0.56)'
                    : 'rgba(255, 255, 255, 0.86)',
              },
            ]}
          >
            <Star
              size={13}
              color={isFavorite ? palette.accent : palette.textMuted}
              fill={isFavorite ? palette.accent : 'none'}
            />
          </Pressable>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.tileLabel, { color: palette.textBody }]}
        >
          {sticker.label}
        </Text>
      </Pressable>
    </View>
  );
});

function StickerLibraryBody({
  onClose,
  onSelectSticker,
}: Omit<StickerLibraryModalProps, 'visible'>) {
  const { palette, isDark } = useTheme();
  const layout = useLayout();
  const columns = layout.isCompact ? 3 : 4;

  const [activeTab, setActiveTab] = useState<FilterTabId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sizePreset, setSizePreset] = useState<SizePresetId>('M');
  const [opacity, setOpacity] = useState<number>(1);
  const [flipX, setFlipX] = useState<boolean>(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void notesDb
      .getSetting(STICKER_PREFS_KEY)
      .then((raw) => {
        if (!active) return;
        const prefs = parseStickerPrefs(raw);
        setRecentIds(prefs.recentIds);
        setFavoriteIds(prefs.favoriteIds);
      })
      .catch(() => {
        // Ignore storage read errors cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const persistPrefs = useCallback((nextRecent: string[], nextFavorites: string[]) => {
    const payload: StickerPrefs = {
      recentIds: nextRecent.slice(0, MAX_RECENT_STICKERS),
      favoriteIds: nextFavorites,
    };
    void notesDb.setSetting(STICKER_PREFS_KEY, JSON.stringify(payload)).catch(() => {
      // Non-fatal persistence error
    });
  }, []);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const handleToggleFavorite = useCallback(
    (stickerId: string) => {
      void hapticSelection();
      setFavoriteIds((prev) => {
        const exists = prev.includes(stickerId);
        const next = exists
          ? prev.filter((id) => id !== stickerId)
          : [stickerId, ...prev];
        persistPrefs(recentIds, next);
        return next;
      });
    },
    [persistPrefs, recentIds],
  );

  const handleSelectSticker = useCallback(
    (sticker: StickerDefinition) => {
      void hapticImpact('light');
      const nextRecent = [
        sticker.id,
        ...recentIds.filter((id) => id !== sticker.id),
      ].slice(0, MAX_RECENT_STICKERS);
      setRecentIds(nextRecent);
      persistPrefs(nextRecent, favoriteIds);

      const scale = SIZE_PRESETS.find((p) => p.id === sizePreset)?.scale ?? 1;
      const width = Math.max(36, Math.round(sticker.defaultWidth * scale));
      const height = Math.max(24, Math.round(sticker.defaultHeight * scale));

      const payload: StickerObjectPayload = {
        stickerId: sticker.id,
        categoryId: sticker.categoryId,
        label: sticker.label,
        opacity,
        flipX,
        tintColor: null,
      };
      onSelectSticker(payload, { width, height });
      onClose();
    },
    [recentIds, favoriteIds, persistPrefs, sizePreset, opacity, flipX, onSelectSticker, onClose],
  );

  const displayedStickers = useMemo<StickerDefinition[]>(() => {
    const q = searchQuery.trim();
    if (activeTab === 'recent') {
      const recentList = recentIds
        .map((id) => getStickerById(id))
        .filter((s): s is StickerDefinition => Boolean(s));
      if (!q) return recentList;
      const qLower = q.toLowerCase();
      return recentList.filter((s) =>
        `${s.label} ${s.categoryId} ${s.tags.join(' ')}`.toLowerCase().includes(qLower),
      );
    }

    if (activeTab === 'favorites') {
      const favList = favoriteIds
        .map((id) => getStickerById(id))
        .filter((s): s is StickerDefinition => Boolean(s));
      if (!q) return favList;
      const qLower = q.toLowerCase();
      return favList.filter((s) =>
        `${s.label} ${s.categoryId} ${s.tags.join(' ')}`.toLowerCase().includes(qLower),
      );
    }

    return searchStickers(q, activeTab);
  }, [activeTab, searchQuery, recentIds, favoriteIds]);

  const renderTile = useCallback(
    ({ item }: ListRenderItemInfo<StickerDefinition>) => (
      <StickerGridTile
        sticker={item}
        isFavorite={favoriteSet.has(item.id)}
        opacity={opacity}
        flipX={flipX}
        columns={columns}
        onSelect={handleSelectSticker}
        onToggleFavorite={handleToggleFavorite}
      />
    ),
    [favoriteSet, opacity, flipX, columns, handleSelectSticker, handleToggleFavorite],
  );

  const renderEmptyState = () => {
    if (searchQuery.trim().length > 0) {
      return (
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIconCircle, { backgroundColor: palette.accentSoft }]}>
            <Search size={22} color={palette.accent} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
            No stickers matched &ldquo;{searchQuery.trim()}&rdquo;
          </Text>
          <Text style={[styles.emptyBody, { color: palette.textSecondary }]}>
            Try one of these popular stationery tags or browse all 7 packs.
          </Text>
          <View style={styles.suggestRow}>
            {SUGGESTED_TAGS.map((tag) => (
              <Pressable
                key={tag}
                onPress={() => {
                  void hapticSelection();
                  setActiveTab('all');
                  setSearchQuery(tag);
                }}
                style={[
                  styles.suggestPill,
                  { backgroundColor: palette.bgSurface, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.suggestText, { color: palette.textBody }]}>#{tag}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={() => {
              void hapticSelection();
              setSearchQuery('');
              setActiveTab('all');
            }}
            style={[styles.emptyCta, { backgroundColor: palette.accent }]}
          >
            <Text style={styles.emptyCtaText}>Clear Search</Text>
          </Pressable>
        </View>
      );
    }

    if (activeTab === 'recent') {
      return (
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIconCircle, { backgroundColor: palette.accentSoft }]}>
            <Clock size={22} color={palette.accent} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
            No recent stickers yet
          </Text>
          <Text style={[styles.emptyBody, { color: palette.textSecondary }]}>
            Stickers you place on your notes appear here automatically for quick reuse.
          </Text>
          <Pressable
            onPress={() => {
              void hapticSelection();
              setActiveTab('all');
            }}
            style={[styles.emptyCta, { backgroundColor: palette.accent }]}
          >
            <Text style={styles.emptyCtaText}>Browse All Stickers</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.emptyWrap}>
        <View style={[styles.emptyIconCircle, { backgroundColor: palette.accentSoft }]}>
          <Star size={22} color={palette.accent} />
        </View>
        <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
          No favorite stickers yet
        </Text>
        <Text style={[styles.emptyBody, { color: palette.textSecondary }]}>
          Tap the star icon on any sticker card to pin your go-to essentials right here.
        </Text>
        <Pressable
          onPress={() => {
            void hapticSelection();
            setActiveTab('all');
          }}
          style={[styles.emptyCta, { backgroundColor: palette.accent }]}
        >
          <Text style={styles.emptyCtaText}>Explore Sticker Packs</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.card,
        createSoftShadow(palette, 'lg'),
        {
          backgroundColor: palette.bgElevated,
          borderColor: palette.border,
          maxWidth: layout.isCompact ? 480 : 640,
        },
      ]}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
        <View style={styles.headerLeft}>
          <View style={[styles.headerIcon, { backgroundColor: palette.accentSoft }]}>
            <Sticker size={18} color={palette.accent} />
          </View>
          <View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Sticker Studio</Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
              {STICKER_CATALOG.length} crisp vector stationery stickers
            </Text>
          </View>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close sticker studio"
          style={[styles.closeBtn, { backgroundColor: palette.bgSubtle }]}
        >
          <X size={18} color={palette.textSecondary} />
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: isDark ? palette.bgSurface : palette.bgCanvas,
              borderColor: palette.border,
            },
          ]}
        >
          <Search size={16} color={palette.textSecondary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search washi, sticky, study, cat, arrow..."
            placeholderTextColor={palette.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.searchInput, { color: palette.textPrimary }]}
            accessibilityLabel="Search stickers"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              accessibilityLabel="Clear search query"
              style={styles.clearSearchBtn}
            >
              <X size={14} color={palette.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Category Filter Tabs */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}
        >
          {/* All */}
          <Pressable
            onPress={() => {
              void hapticSelection();
              setActiveTab('all');
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'all' }}
            style={[
              styles.tabChip,
              {
                backgroundColor: activeTab === 'all' ? palette.accent : palette.bgSurface,
                borderColor: activeTab === 'all' ? palette.accent : palette.border,
              },
            ]}
          >
            <Sparkles
              size={13}
              color={activeTab === 'all' ? '#FFFFFF' : palette.accent}
            />
            <Text
              style={[
                styles.tabText,
                { color: activeTab === 'all' ? '#FFFFFF' : palette.textBody },
              ]}
            >
              All
            </Text>
          </Pressable>

          {/* Recent */}
          <Pressable
            onPress={() => {
              void hapticSelection();
              setActiveTab('recent');
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'recent' }}
            style={[
              styles.tabChip,
              {
                backgroundColor: activeTab === 'recent' ? palette.accent : palette.bgSurface,
                borderColor: activeTab === 'recent' ? palette.accent : palette.border,
              },
            ]}
          >
            <Clock
              size={13}
              color={activeTab === 'recent' ? '#FFFFFF' : palette.textSecondary}
            />
            <Text
              style={[
                styles.tabText,
                { color: activeTab === 'recent' ? '#FFFFFF' : palette.textBody },
              ]}
            >
              Recent{recentIds.length > 0 ? ` (${recentIds.length})` : ''}
            </Text>
          </Pressable>

          {/* Favorites */}
          <Pressable
            onPress={() => {
              void hapticSelection();
              setActiveTab('favorites');
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'favorites' }}
            style={[
              styles.tabChip,
              {
                backgroundColor: activeTab === 'favorites' ? palette.accent : palette.bgSurface,
                borderColor: activeTab === 'favorites' ? palette.accent : palette.border,
              },
            ]}
          >
            <Star
              size={13}
              color={activeTab === 'favorites' ? '#FFFFFF' : palette.accent}
              fill={activeTab === 'favorites' ? '#FFFFFF' : 'none'}
            />
            <Text
              style={[
                styles.tabText,
                { color: activeTab === 'favorites' ? '#FFFFFF' : palette.textBody },
              ]}
            >
              Favorites{favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ''}
            </Text>
          </Pressable>

          {/* 7 Curated Stationery Packs */}
          {STICKER_CATEGORIES.map((cat) => {
            const active = activeTab === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  void hapticSelection();
                  setActiveTab(cat.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? cat.accent : palette.bgSurface,
                    borderColor: active ? cat.accent : palette.border,
                  },
                ]}
              >
                <Text style={styles.tabEmoji}>{cat.emoji}</Text>
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? '#FFFFFF' : palette.textBody },
                  ]}
                >
                  {layout.isCompact ? cat.shortLabel : cat.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Live Vector Sticker Grid */}
      <FlatList
        key={`sticker_grid_${columns}`}
        data={displayedStickers}
        keyExtractor={(item) => item.id}
        numColumns={columns}
        renderItem={renderTile}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.gridContent,
          displayedStickers.length === 0 ? styles.gridEmptyContainer : null,
        ]}
        columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
        ListEmptyComponent={renderEmptyState}
        initialNumToRender={16}
        maxToRenderPerBatch={16}
        windowSize={7}
      />

      {/* Thumb-Zone Quick Controls: Size (S/M/L), Opacity (100/85/65%), Flip H */}
      <View
        style={[
          styles.controlsFooter,
          {
            backgroundColor: isDark ? palette.bgSurface : palette.bgCanvas,
            borderTopColor: palette.borderSubtle,
          },
        ]}
      >
        {/* Size Presets */}
        <View style={styles.controlGroup}>
          <Text style={[styles.controlLabel, { color: palette.textSecondary }]}>SIZE</Text>
          <View style={styles.segmentRow}>
            {SIZE_PRESETS.map((sz) => {
              const active = sizePreset === sz.id;
              return (
                <Pressable
                  key={sz.id}
                  onPress={() => {
                    void hapticSelection();
                    setSizePreset(sz.id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Size ${sz.label}`}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.bgElevated,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? '#FFFFFF' : palette.textPrimary },
                    ]}
                  >
                    {sz.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Opacity Presets */}
        <View style={styles.controlGroup}>
          <Text style={[styles.controlLabel, { color: palette.textSecondary }]}>OPACITY</Text>
          <View style={styles.segmentRow}>
            {OPACITY_PRESETS.map((op) => {
              const active = Math.abs(opacity - op.value) < 0.01;
              return (
                <Pressable
                  key={op.label}
                  onPress={() => {
                    void hapticSelection();
                    setOpacity(op.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Opacity ${op.label}`}
                  style={[
                    styles.segmentBtn,
                    styles.opacityBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.bgElevated,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? '#FFFFFF' : palette.textPrimary },
                    ]}
                  >
                    {op.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Horizontal Flip Toggle */}
        <View style={styles.controlGroup}>
          <Text style={[styles.controlLabel, { color: palette.textSecondary }]}>FLIP</Text>
          <Pressable
            onPress={() => {
              void hapticSelection();
              setFlipX((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: flipX }}
            accessibilityLabel="Flip sticker horizontally"
            style={[
              styles.segmentBtn,
              styles.flipBtn,
              {
                backgroundColor: flipX ? palette.accentSoft : palette.bgElevated,
                borderColor: flipX ? palette.accent : palette.border,
              },
            ]}
          >
            <FlipHorizontal2
              size={15}
              color={flipX ? palette.accent : palette.textSecondary}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function StickerLibraryModal(props: StickerLibraryModalProps) {
  const { visible, onClose, onSelectSticker } = props;
  const { palette } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()} style={styles.dialogWrap}>
          {visible ? (
            <StickerLibraryBody onClose={onClose} onSelectSticker={onSelectSticker} />
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  dialogWrap: {
    width: '100%',
    height: '86%',
    maxHeight: 740,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    height: '100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  subtitle: {
    fontSize: typography.size.caption,
  },
  closeBtn: {
    width: touchTarget.minSize - 6,
    height: touchTarget.minSize - 6,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.size.body,
    paddingVertical: spacing.xs,
  },
  clearSearchBtn: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsWrap: {
    paddingBottom: spacing.xs,
  },
  tabsContent: {
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
    alignItems: 'center',
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  tabEmoji: {
    fontSize: 13,
  },
  tabText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  gridContent: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  gridEmptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  gridRow: {
    justifyContent: 'flex-start',
  },
  tileOuter: {
    padding: spacing.xxs,
  },
  tileCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: 6,
    alignItems: 'center',
  },
  tileWell: {
    width: '100%',
    height: 76,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  favBadgeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.regular,
    marginTop: 6,
    paddingHorizontal: 2,
    textAlign: 'center',
  },
  controlsFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  controlGroup: {
    gap: 4,
  },
  controlLabel: {
    fontSize: 10,
    fontWeight: typography.weight.semibold,
    letterSpacing: 0.7,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 6,
  },
  segmentBtn: {
    minWidth: 36,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  opacityBtn: {
    minWidth: 46,
    paddingHorizontal: 8,
  },
  flipBtn: {
    minWidth: 40,
  },
  segmentText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: typography.size.body,
    textAlign: 'center',
    maxWidth: 340,
    lineHeight: typography.lineHeight.body,
  },
  suggestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xxs,
  },
  suggestPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  suggestText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  emptyCta: {
    marginTop: spacing.xs,
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
});
