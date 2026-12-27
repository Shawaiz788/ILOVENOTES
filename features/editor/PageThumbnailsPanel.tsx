/**
 * Adaptive Page Thumbnails & Page Management Panel for "I Love Notes".
 * - On tablets (medium/expanded): renders as a sleek collapsible left side panel.
 * - On phones (compact): renders inside a slide-up modal sheet with 2-column cards.
 * Supports switching pages, adding, duplicating, deleting, and reordering pages.
 */

import React from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from 'lucide-react-native';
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
  width = 168,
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
            backgroundColor: active ? palette.accentSoft : 'transparent',
            borderColor: 'transparent',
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
          {/* Real PDF bitmap thumbnail or crisp vector template ruling */}
          {item.pdfImagePath ? (
            <>
              <Image
                source={{ uri: item.pdfImagePath }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
              <View style={styles.pdfBadge}>
                <Text style={styles.pdfBadgeText}>PDF</Text>
              </View>
            </>
          ) : (
            <Svg width="100%" height="100%" viewBox="0 0 100 130" style={StyleSheet.absoluteFill}>
              {item.templateId === 'lined' ? (
                <>
                  <Line
                    x1={16}
                    y1={8}
                    x2={16}
                    y2={122}
                    stroke={paper.marginColor}
                    strokeWidth={0.9}
                  />
                  {[22, 36, 50, 64, 78, 92, 106, 120].map((y) => (
                    <Line
                      key={y}
                      x1={6}
                      y1={y}
                      x2={94}
                      y2={y}
                      stroke={paper.lineColor}
                      strokeWidth={0.8}
                    />
                  ))}
                </>
              ) : item.templateId === 'cornell' ? (
                <>
                  <Line x1={6} y1={22} x2={94} y2={22} stroke={paper.marginColor} strokeWidth={1} />
                  <Line
                    x1={30}
                    y1={22}
                    x2={30}
                    y2={106}
                    stroke={paper.marginColor}
                    strokeWidth={1}
                  />
                  <Line
                    x1={6}
                    y1={106}
                    x2={94}
                    y2={106}
                    stroke={paper.marginColor}
                    strokeWidth={1}
                  />
                  {[36, 50, 64, 78, 92].map((y) => (
                    <Line
                      key={y}
                      x1={34}
                      y1={y}
                      x2={94}
                      y2={y}
                      stroke={paper.lineColor}
                      strokeWidth={0.8}
                    />
                  ))}
                </>
              ) : item.templateId === 'grid' ? (
                <>
                  {[16, 32, 48, 64, 80].map((x) => (
                    <Line
                      key={`gx_${x}`}
                      x1={x}
                      y1={6}
                      x2={x}
                      y2={124}
                      stroke={paper.lineColor}
                      strokeWidth={0.7}
                    />
                  ))}
                  {[18, 34, 50, 66, 82, 98, 114].map((y) => (
                    <Line
                      key={`gy_${y}`}
                      x1={6}
                      y1={y}
                      x2={94}
                      y2={y}
                      stroke={paper.lineColor}
                      strokeWidth={0.7}
                    />
                  ))}
                </>
              ) : item.templateId === 'dotted' ? (
                [18, 36, 54, 72, 90, 108].flatMap((y) =>
                  [16, 34, 52, 70, 86].map((x) => (
                    <Circle key={`d_${x}_${y}`} cx={x} cy={y} r={1.25} fill={paper.lineColor} />
                  )),
                )
              ) : item.templateId === 'todo' ? (
                [24, 42, 60, 78, 96, 114].map((y) => (
                  <React.Fragment key={`td_${y}`}>
                    <Rect
                      x={12}
                      y={y - 5}
                      width={7}
                      height={7}
                      rx={1.5}
                      fill="none"
                      stroke={paper.marginColor}
                      strokeWidth={0.9}
                    />
                    <Line
                      x1={25}
                      y1={y}
                      x2={90}
                      y2={y}
                      stroke={paper.lineColor}
                      strokeWidth={0.85}
                    />
                  </React.Fragment>
                ))
              ) : null}
            </Svg>
          )}

          <View
            style={[
              styles.pageNumPill,
              { backgroundColor: active ? palette.accent : 'rgba(26,27,32,0.7)' },
            ]}
          >
            <Text style={styles.pageNumText}>{index + 1}</Text>
          </View>
          {item.strokeCount > 0 ? (
            <Text
              style={[
                styles.strokeBadge,
                { color: item.pdfImagePath ? '#FFFFFF' : paper.defaultInk },
              ]}
            >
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
            <ArrowUp size={15} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            disabled={index === pages.length - 1}

            onPress={() => onMovePage(index, index + 1)}
            accessibilityLabel={`Move page ${index + 1} later`}
            style={[styles.miniBtn, { opacity: index === pages.length - 1 ? 0.3 : 1 }]}
          >
            <ArrowDown size={15} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => onDuplicatePage(index)}
            accessibilityLabel={`Duplicate page ${index + 1}`}
            style={styles.miniBtn}
          >
            <Copy size={15} color={palette.textSecondary} />
          </Pressable>
          <Pressable
            disabled={pages.length <= 1}

            onPress={() => onDeletePage(item.id)}
            accessibilityLabel={`Delete page ${index + 1}`}
            style={[styles.miniBtn, { opacity: pages.length <= 1 ? 0.3 : 1 }]}
          >
            <Trash2 size={15} color={palette.danger} />
          </Pressable>
        </View>
      </View>
    );
  };

  const panelBody = (
    <View
      style={[
        mode === 'side-panel'
          ? {
              width,
              flexShrink: 0,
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
        <Text style={[styles.title, { flexShrink: 1, color: palette.textPrimary }]}>
          Pages ({pages.length})
        </Text>
        <IconButton
          icon={<X size={18} color={palette.textSecondary} />}
          onPress={onClose}
          accessibilityLabel="Close pages panel"
        />
      </View>

      <FlatList
        style={{ flex: 1 }}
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
    alignSelf: 'center',
    maxWidth: 116,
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
  pdfBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(226, 85, 110, 0.92)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: radii.xs,
  },
  pdfBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  miniBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
  },
  footer: {
    padding: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
