/**
 * Adaptive Page Thumbnails & Page Management Panel for "I Love Notes".
 * - On tablets (medium/expanded): renders as a sleek collapsible left side panel.
 * - On phones (compact): renders inside a slide-up modal sheet with 2-column cards.
 * Supports switching pages, adding, duplicating, deleting, and reordering pages.
 */

import React from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import type { PageMetadata } from '../../data/models/types';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  PAPER_PALETTES,
  radii,
  spacing,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

interface PageThumbnailsPanelProps {
  visible: boolean;
  mode: 'side-panel' | 'sheet';
  width?: number;
  pages: PageMetadata[];
  currentPageIndex: number;
  onSelectPage: (index: number) => void;
  onAddPage: () => void;
  onDuplicatePage: (index: number) => void;
  onDeletePage: (pageId: string) => void;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onClose: () => void;
}

export function PageThumbnailsPanel({
  visible,
  mode,
  width = 212,
  pages,
  currentPageIndex,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onMovePage,
  onClose,
}: PageThumbnailsPanelProps) {
  const { palette } = useTheme();

  if (!visible) return null;

  const renderPageCard = ({ item, index }: { item: PageMetadata; index: number }) => {
    const active = index === currentPageIndex;
    const paper = PAPER_PALETTES[item.background] ?? PAPER_PALETTES.white;

    return (
      <View
        style={[
          styles.thumbCard,
          mode === 'sheet' && styles.thumbCardGrid,
          {
            backgroundColor: active ? palette.accentSoft : palette.bgSurface,
            borderColor: active ? palette.accent : palette.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            void hapticSelection();
            onSelectPage(index);
            if (mode === 'sheet') onClose();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Go to page ${index + 1}`}
          style={[
            styles.pagePreview,
            {
              backgroundColor: paper.fill,
              borderColor: palette.border,
              aspectRatio: item.width / Math.max(item.height, 1),
            },
          ]}
        >
          {/* Minimal visual template cue */}
          {item.templateId === 'lined' || item.templateId === 'cornell' || item.templateId === 'todo' ? (
            <View style={styles.previewLines}>
              {[0, 1, 2, 3, 4].map((n) => (
                <View key={n} style={[styles.previewLine, { backgroundColor: paper.lineColor }]} />
              ))}
            </View>
          ) : item.templateId === 'grid' ? (
            <View style={styles.previewLines}>
              {[0, 1, 2, 3].map((n) => (
                <View key={n} style={[styles.previewLine, { backgroundColor: paper.lineColor }]} />
              ))}
            </View>
          ) : null}

          <View style={[styles.pageNumPill, { backgroundColor: active ? palette.accent : 'rgba(26,27,32,0.7)' }]}>
            <Text style={styles.pageNumText}>{index + 1}</Text>
          </View>
          {item.strokeCount > 0 ? (
            <Text style={[styles.strokeBadge, { color: paper.defaultInk }]}>
              {item.strokeCount} ink
            </Text>
          ) : null}
        </Pressable>

        {/* Page quick controls: reorder, duplicate, delete */}
        <View style={styles.cardActions}>
          <Pressable
            disabled={index === 0}
            onPress={() => onMovePage(index, index - 1)}
            accessibilityLabel={`Move page ${index + 1} earlier`}
            style={[styles.miniBtn, { opacity: index === 0 ? 0.3 : 1 }]}
          >
            <ArrowUp size={14} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            disabled={index === pages.length - 1}
            onPress={() => onMovePage(index, index + 1)}
            accessibilityLabel={`Move page ${index + 1} later`}
            style={[styles.miniBtn, { opacity: index === pages.length - 1 ? 0.3 : 1 }]}
          >
            <ArrowDown size={14} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => onDuplicatePage(index)}
            accessibilityLabel={`Duplicate page ${index + 1}`}
            style={styles.miniBtn}
          >
            <Copy size={14} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            disabled={pages.length <= 1}
            onPress={() => onDeletePage(item.id)}
            accessibilityLabel={`Delete page ${index + 1}`}
            style={[styles.miniBtn, { opacity: pages.length <= 1 ? 0.3 : 1 }]}
          >
            <Trash2 size={14} color={palette.danger} />
          </Pressable>
        </View>
      </View>
    );
  };

  const panelBody = (
    <View
      style={[
        styles.panel,
        mode === 'side-panel'
          ? {
              width,
              backgroundColor: palette.bgSidebar,
              borderRightColor: palette.borderSubtle,
              borderRightWidth: StyleSheet.hairlineWidth,
            }
          : [
              styles.sheetBox,
              createSoftShadow(palette, 'lg'),
              { backgroundColor: palette.bgSurface, borderColor: palette.border },
            ],
      ]}
    >
      <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>
          Pages ({pages.length})
        </Text>
        <IconButton
          icon={<X size={18} color={palette.textSecondary} />}
          onPress={onClose}
          accessibilityLabel="Close pages panel"
        />
      </View>

      <FlatList
        data={pages}
        keyExtractor={(p) => p.id}
        numColumns={mode === 'sheet' ? 2 : 1}
        key={mode}
        renderItem={renderPageCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
        <AppButton
          label="Add Page"
          fullWidth
          onPress={() => {
            onAddPage();
            if (mode === 'sheet') onClose();
          }}
          icon={<Plus size={16} color={palette.textOnAccent} />}
        />
      </View>
    </View>
  );

  if (mode === 'side-panel') {
    return panelBody;
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.sheetBackdrop, { backgroundColor: palette.bgOverlay }]}
        onPress={onClose}
      >
        <Pressable style={styles.sheetInner} onPress={(e) => e.stopPropagation()}>
          {panelBody}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetInner: {
    height: '72%',
    width: '100%',
  },
  sheetBox: {
    flex: 1,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.md,
    paddingRight: spacing.xxs,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: typography.size.body,
    fontWeight: typography.weight.semibold,
  },
  listContent: {
    padding: spacing.sm,
    gap: spacing.sm,
  },
  thumbCard: {
    borderRadius: radii.md,
    borderWidth: 1.5,
    padding: spacing.xs,
    marginBottom: spacing.xs,
  },
  thumbCardGrid: {
    flex: 1,
    marginHorizontal: spacing.xxs,
  },
  pagePreview: {
    width: '100%',
    maxHeight: 150,
    borderRadius: radii.xs,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  previewLines: {
    gap: 8,
    width: '100%',
  },
  previewLine: {
    height: 1,
    width: '100%',
  },
  pageNumPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  strokeBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    fontSize: 10,
    opacity: 0.6,
    fontVariant: ['tabular-nums'],
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: spacing.xs,
  },
  miniBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
  },
  footer: {
    padding: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
