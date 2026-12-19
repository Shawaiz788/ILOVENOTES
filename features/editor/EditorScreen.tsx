/**
 * Adaptive Notebook Editor Screen for "I Love Notes".
 *
 * Responsive layout driven by `useLayout()`:
 * - Tablets (medium/expanded): floating top toolbar + collapsible left thumbnail side panel
 * - Phones & Split View (compact): compact top header + thumb-zone bottom toolbar +
 *   slide-up page thumbnails sheet
 * Includes crash-safe autosave flush on app background/exit, keyboard shortcuts,
 * multi-finger undo/redo, palm rejection status badge, and celebratory PDF export feedback.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Grid2x2,
  MoreHorizontal,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
  ZoomIn,
} from 'lucide-react-native';
import { SkiaPageCanvas, type SkiaPageCanvasHandle } from '../../engine/rendering/SkiaPageCanvas';
import { useKeyboardShortcuts } from '../../native/keyboardShortcuts';
import { IconButton } from '../../ui/components/IconButton';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection, hapticSuccess } from '../../ui/utils/haptics';
import { useLibraryStore } from '../library/libraryStore';
import { exportNotebookToPdf } from '../pdf/pdfExporter';
import { useSettingsStore } from '../settings/settingsStore';
import { useEditorStore } from './editorStore';
import { EditorToolbar } from './EditorToolbar';
import { PageOptionsSheet } from './PageOptionsSheet';
import { PageThumbnailsPanel } from './PageThumbnailsPanel';

interface EditorScreenProps {
  notebookId: string;
}

export function EditorScreen({ notebookId }: EditorScreenProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const { palette } = useTheme();
  const canvasRef = useRef<SkiaPageCanvasHandle>(null);

  const {
    notebook,
    pages,
    currentPageIndex,
    strokesByPageId,
    isLoadingNotebook,
    saveStatus,
    zoomPercent,
    activeTool,
    lastPenTool,
    toolSettings,
    eraserRadius,
    eraserHighlighterOnly,
    canUndo,
    canRedo,
    openNotebook,
    closeEditor,
    selectPage,
    setZoomPercent,
    commitStroke,
    previewErase,
    commitEraseBatch,
    undo,
    redo,
    addPageAfterCurrent,
    duplicateCurrentPage,
    deletePage,
    movePage,
    rotateCurrentPage,
    updateCurrentPagePaper,
    flushSaveNow,
    loadAllPagesForExport,
  } = useEditorStore();

  const {
    stylusOnlyMode,
    autoDetectStylus,
    highlighterStraightAssist,
    setStylusOnlyMode,
  } = useSettingsStore();

  const refreshLibrary = useLibraryStore((s) => s.refresh);

  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  useEffect(() => {
    void openNotebook(notebookId);
    return () => {
      void closeEditor().then(() => refreshLibrary());
    };
  }, [notebookId, openNotebook, closeEditor, refreshLibrary]);

  // Crash-safe flush whenever the app moves to background/inactive
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        void flushSaveNow();
      }
    });
    return () => sub.remove();
  }, [flushSaveNow]);

  const handleExportPdf = useCallback(async () => {
    if (!notebook || isExporting) return;
    setIsExporting(true);
    try {
      const contents = await loadAllPagesForExport();
      const result = await exportNotebookToPdf(notebook, pages, contents);
      void hapticSuccess();
      setOptionsOpen(false);
      showToast(`Exported ${result.fileName} (${result.pageCount}p)`);
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof Error ? err.message : 'Unable to export PDF right now.',
      );
    } finally {
      setIsExporting(false);
    }
  }, [notebook, isExporting, loadAllPagesForExport, pages, showToast]);

  useKeyboardShortcuts({
    onUndo: undo,
    onRedo: redo,
    onNew: () => {
      void addPageAfterCurrent();
    },
    onExport: () => {
      void handleExportPdf();
    },
  });

  const handleBack = async () => {
    await flushSaveNow();
    await refreshLibrary();
    router.back();
  };

  const currentPage = pages[currentPageIndex] ?? null;
  const currentStrokes = currentPage ? strokesByPageId[currentPage.id] ?? [] : [];

  const activePenKey =
    activeTool === 'fountain' ||
    activeTool === 'ballpoint' ||
    activeTool === 'brush' ||
    activeTool === 'pencil' ||
    activeTool === 'highlighter'
      ? activeTool
      : lastPenTool;
  const activeColor = toolSettings[activePenKey].color;
  const activeWidth = toolSettings[activePenKey].width;

  const canvasBackdrop = palette.mode === 'dark' ? '#0D0E12' : '#E7E3DA';

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      {/* Top Navigation Header */}
      <View
        style={[
          styles.topHeader,
          {
            paddingTop: insets.top + spacing.xxs,
            paddingLeft: insets.left + spacing.xs,
            paddingRight: insets.right + spacing.xs,
            backgroundColor: palette.bgSurface,
            borderBottomColor: palette.borderSubtle,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          <IconButton
            testID="editor-back-btn"
            icon={<ChevronLeft size={22} color={palette.textPrimary} />}
            onPress={() => {
              void handleBack();
            }}
            accessibilityLabel="Back to Library"
          />
          <IconButton
            testID="editor-thumbnails-btn"
            active={thumbnailsOpen}
            icon={<Grid2x2 size={20} color={thumbnailsOpen ? palette.accent : palette.textSecondary} />}
            onPress={() => setThumbnailsOpen((v) => !v)}
            accessibilityLabel="Toggle page thumbnails"
          />
          <View style={styles.titleBlock}>
            <Text numberOfLines={1} style={[styles.nbTitle, { color: palette.textPrimary }]}>
              {notebook?.title ?? 'Loading...'}
            </Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      saveStatus === 'saved'
                        ? palette.success
                        : saveStatus === 'saving'
                          ? palette.warning
                          : palette.accent,
                  },
                ]}
              />
              <Text style={[styles.statusText, { color: palette.textSecondary }]}>
                {saveStatus === 'saved'
                  ? 'Saved'
                  : saveStatus === 'saving'
                    ? 'Saving...'
                    : 'Unsaved'}
                {stylusOnlyMode ? ' · Stylus only' : ''}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerRight}>
          <IconButton
            testID="editor-undo-btn"
            disabled={!canUndo}
            icon={<Undo2 size={20} color={palette.textPrimary} />}
            onPress={undo}
            accessibilityLabel="Undo"
          />
          <IconButton
            testID="editor-redo-btn"
            disabled={!canRedo}
            icon={<Redo2 size={20} color={palette.textPrimary} />}
            onPress={redo}
            accessibilityLabel="Redo"
          />
          {!layout.isCompact ? (
            <IconButton
              testID="editor-export-btn"
              disabled={isExporting}
              icon={<FileDown size={20} color={palette.textPrimary} />}
              onPress={() => {
                void handleExportPdf();
              }}
              accessibilityLabel="Export PDF"
            />
          ) : null}
          <IconButton
            testID="editor-options-btn"
            icon={<MoreHorizontal size={20} color={palette.textPrimary} />}
            onPress={() => setOptionsOpen(true)}
            accessibilityLabel="Page and export options"
          />
        </View>
      </View>

      {/* Main Workspace: Optional Side Panel + GPU Canvas */}
      <View style={styles.workspace}>
        {/* Tablet Thumbnail Side Panel */}
        {layout.showThumbnailSidePanel ? (
          <PageThumbnailsPanel
            visible={thumbnailsOpen}
            mode="side-panel"
            width={layout.thumbnailPanelWidth}
            pages={pages}
            currentPageIndex={currentPageIndex}
            onSelectPage={(idx) => {
              void selectPage(idx);
            }}
            onAddPage={() => {
              void addPageAfterCurrent();
            }}
            onDuplicatePage={(idx) => {
              void selectPage(idx).then(() => duplicateCurrentPage());
            }}
            onDeletePage={(id) => {
              void deletePage(id);
            }}
            onMovePage={(from, to) => {
              void movePage(from, to);
            }}
            onClose={() => setThumbnailsOpen(false)}
          />
        ) : null}

        {/* Canvas Container */}
        <View style={styles.canvasWrap}>
          {isLoadingNotebook || !currentPage ? (
            <View style={[styles.loadingCanvas, { backgroundColor: canvasBackdrop }]}>
              <ActivityIndicator size="large" color={palette.accent} />
            </View>
          ) : (
            <>
              <SkiaPageCanvas
                ref={canvasRef}
                page={currentPage}
                strokes={currentStrokes}
                tool={activeTool}
                color={activeColor}
                strokeWidth={activeWidth}
                eraserRadius={eraserRadius}
                eraserHighlighterOnly={eraserHighlighterOnly}
                highlighterStraightAssist={highlighterStraightAssist}
                stylusOnlyMode={stylusOnlyMode}
                autoDetectStylus={autoDetectStylus}
                onCommitStroke={commitStroke}
                onLiveErasePreview={previewErase}
                onCommitEraseBatch={commitEraseBatch}
                onUndoShortcut={undo}
                onRedoShortcut={redo}
                onStylusDetected={() => showToast('Stylus detected — palm rejection active')}
                onZoomChange={setZoomPercent}
                canvasBgColor={canvasBackdrop}
              />

              {/* Floating Top Toolbar on Tablets (>=600dp) */}
              {layout.editorToolbarMode === 'floating-top' ? (
                <EditorToolbar mode="floating-top" />
              ) : null}

              {/* Floating Bottom-Corner Page Stepper & Zoom Pill */}
              <View
                pointerEvents="box-none"
                style={[
                  styles.hudRow,
                  {
                    bottom:
                      layout.editorToolbarMode === 'bottom'
                        ? spacing.xs
                        : Math.max(insets.bottom, spacing.md),
                  },
                ]}
              >
                {/* Page Switcher Pill */}
                <View
                  style={[
                    styles.hudPill,
                    createSoftShadow(palette, 'sm'),
                    { backgroundColor: palette.bgSurface, borderColor: palette.border },
                  ]}
                >
                  <Pressable
                    disabled={currentPageIndex === 0}
                    onPress={() => {
                      void hapticSelection();
                      void selectPage(currentPageIndex - 1);
                    }}
                    accessibilityLabel="Previous page"
                    style={[styles.hudBtn, { opacity: currentPageIndex === 0 ? 0.3 : 1 }]}
                  >
                    <ChevronLeft size={16} color={palette.textPrimary} />
                  </Pressable>
                  <Pressable
                    onPress={() => setThumbnailsOpen(true)}
                    accessibilityLabel="Open page thumbnails"
                    style={styles.pageCounterHit}
                  >
                    <Text style={[styles.hudText, { color: palette.textPrimary }]}>
                      {currentPageIndex + 1} / {pages.length}
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={currentPageIndex >= pages.length - 1}
                    onPress={() => {
                      void hapticSelection();
                      void selectPage(currentPageIndex + 1);
                    }}
                    accessibilityLabel="Next page"
                    style={[
                      styles.hudBtn,
                      { opacity: currentPageIndex >= pages.length - 1 ? 0.3 : 1 },
                    ]}
                  >
                    <ChevronRight size={16} color={palette.textPrimary} />
                  </Pressable>
                  <View style={[styles.hudDivider, { backgroundColor: palette.border }]} />
                  <Pressable
                    testID="editor-add-page-btn"
                    onPress={() => {
                      void hapticSelection();
                      void addPageAfterCurrent();
                    }}
                    accessibilityLabel="Add new page"
                    style={styles.hudBtn}
                  >
                    <Plus size={16} color={palette.accent} />
                  </Pressable>
                </View>

                {/* Zoom Reset Pill */}
                <Pressable
                  onPress={() => {
                    void hapticSelection();
                    canvasRef.current?.resetZoom();
                  }}
                  accessibilityLabel={`Zoom ${zoomPercent} percent, tap to reset`}
                  style={[
                    styles.hudPill,
                    styles.zoomPill,
                    createSoftShadow(palette, 'sm'),
                    { backgroundColor: palette.bgSurface, borderColor: palette.border },
                  ]}
                >
                  <ZoomIn size={14} color={palette.textSecondary} />
                  <Text style={[styles.hudText, { color: palette.textPrimary }]}>
                    {zoomPercent}%
                  </Text>
                </Pressable>
              </View>
            </>
          )}

          {/* Celebratory Feedback Toast (Peak-End rule) */}
          {toastMessage ? (
            <View
              pointerEvents="none"
              style={[
                styles.toast,
                createSoftShadow(palette, 'md'),
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: palette.accentBorder,
                  top: layout.editorToolbarMode === 'floating-top' ? 76 : spacing.sm,
                },
              ]}
            >
              {toastMessage.startsWith('Exported') ? (
                <CheckCircle2 size={16} color={palette.success} />
              ) : (
                <Sparkles size={16} color={palette.accent} />
              )}
              <Text style={[styles.toastText, { color: palette.textPrimary }]}>{toastMessage}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Bottom Thumb-Zone Toolbar on Compact Screens (Phones & Split View) */}
      {layout.editorToolbarMode === 'bottom' ? (
        <View style={{ backgroundColor: canvasBackdrop }}>
          <EditorToolbar mode="bottom" bottomInset={insets.bottom} />
        </View>
      ) : null}

      {/* Compact Phone Slide-Up Thumbnails Sheet */}
      {!layout.showThumbnailSidePanel ? (
        <PageThumbnailsPanel
          visible={thumbnailsOpen}
          mode="sheet"
          pages={pages}
          currentPageIndex={currentPageIndex}
          onSelectPage={(idx) => {
            void selectPage(idx);
          }}
          onAddPage={() => {
            void addPageAfterCurrent();
          }}
          onDuplicatePage={(idx) => {
            void selectPage(idx).then(() => duplicateCurrentPage());
          }}
          onDeletePage={(id) => {
            void deletePage(id);
          }}
          onMovePage={(from, to) => {
            void movePage(from, to);
          }}
          onClose={() => setThumbnailsOpen(false)}
        />
      ) : null}

      {/* Page Template / Tone / Rotate / Export PDF Sheet */}
      <PageOptionsSheet
        visible={optionsOpen}
        page={currentPage}
        stylusOnlyMode={stylusOnlyMode}
        isExporting={isExporting}
        onClose={() => setOptionsOpen(false)}
        onChangeTemplate={(templateId) => {
          void updateCurrentPagePaper({ templateId });
        }}
        onChangeBackground={(background) => {
          void updateCurrentPagePaper({ background });
        }}
        onRotatePage={() => {
          void rotateCurrentPage();
        }}
        onDuplicatePage={() => {
          void duplicateCurrentPage();
        }}
        onAddPage={() => {
          void addPageAfterCurrent();
        }}
        onToggleStylusOnly={setStylusOnlyMode}
        onExportPdf={() => {
          void handleExportPdf();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.xxs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  titleBlock: {
    marginLeft: spacing.xs,
    flex: 1,
  },
  nbTitle: {
    fontSize: typography.size.body,
    lineHeight: 20,
    fontWeight: typography.weight.semibold,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    marginRight: 5,
  },
  statusText: {
    fontSize: typography.size.caption,
    lineHeight: 15,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  workspace: {
    flex: 1,
    flexDirection: 'row',
  },
  canvasWrap: {
    flex: 1,
    position: 'relative',
  },
  loadingCanvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudRow: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudPill: {
    minHeight: 40,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxs,
  },
  zoomPill: {
    paddingHorizontal: spacing.sm,
    gap: spacing.xxs,
  },
  hudBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageCounterHit: {
    paddingHorizontal: spacing.xs,
    minHeight: 36,
    justifyContent: 'center',
  },
  hudText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  hudDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
    marginHorizontal: 2,
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    minHeight: touchTarget.minSize,
  },
  toastText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
});
