/**
 * Adaptive Notebook Editor Screen for "I Love Notes".
 *
 * Integrates:
 * - Multi-page Vertical / Horizontal / Single-Page Skia canvas with fixed focal-point zoom
 * - Slide/pull past last page to add new page seamlessly
 * - CollaNote-style floating Favorite Pens Dock (globally persisted position & presets)
 * - Lasso Selection Action Bar (Copy, Paste, Duplicate, Recolor, Edit Table, Delete)
 * - Insert Image (Photos / Camera) & Insert/Edit Tables
 * - Tap-outside-to-dismiss toolbar with nib symbols & HSV Color Picker
 * - Crash-safe autosave flush & Vector PDF export
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeftRight,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Edit3,
  FileDown,
  Grid2x2,
  MoreHorizontal,
  Palette,
  Plus,
  Redo2,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react-native';
import { persistPickedImage } from '../../data/storage/mediaStorage';
import { SkiaPageCanvas, type SkiaPageCanvasHandle } from '../../engine/rendering/SkiaPageCanvas';
import { useKeyboardShortcuts } from '../../native/keyboardShortcuts';
import { IconButton } from '../../ui/components/IconButton';
import { useLayout } from '../../ui/responsive/useLayout';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  PEN_COLOR_SWATCHES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection, hapticSuccess } from '../../ui/utils/haptics';
import { useLibraryStore } from '../library/libraryStore';
import { exportNotebookToPdf } from '../pdf/pdfExporter';
import { useSettingsStore } from '../settings/settingsStore';
import { useEditorStore } from './editorStore';
import { EditorToolbar } from './EditorToolbar';
import { FavoritePensDock } from './FavoritePensDock';
import { PageOptionsSheet } from './PageOptionsSheet';
import { PageThumbnailsPanel } from './PageThumbnailsPanel';
import { EditTableModal, InsertTableModal } from './TableModals';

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
    objectsByPageId,
    isLoadingNotebook,
    saveStatus,
    zoomPercent,
    activeTool,
    lastPenTool,
    toolSettings,
    eraserRadius,
    eraserHighlighterOnly,
    lassoSelection,
    clipboard,
    canUndo,
    canRedo,
    openNotebook,
    closeEditor,
    selectPage,
    setCurrentPageIndexPassive,
    applyFavoritePen,
    setZoomPercent,
    commitStrokeOnPage,
    previewEraseOnPage,
    commitEraseBatchOnPage,
    commitScribbleEraseOnPage,
    setLassoSelection,
    clearSelection,
    previewPageState,
    commitPageState,
    duplicateLassoSelection,
    copyLassoSelection,
    pasteClipboard,
    recolorLassoSelection,
    deleteLassoSelection,
    addImageObject,
    addTableObject,
    updateTableCell,
    updateTableStructure,
    deleteObject,
    undo,
    redo,
    addPageAfterCurrent,
    appendNewPage,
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
    strokeSmoothingEnabled,
    holdToSmoothEnabled,
    scribbleToEraseEnabled,
    highlighterStraightAssist,
    defaultViewMode,
    favoritePens,
    favoriteDockPosition,
    showFavoriteDock,
    setStylusOnlyMode,
    setDefaultViewMode,
    addFavoritePen,
    removeFavoritePen,
    setFavoriteDockPosition,
    setShowFavoriteDock,
  } = useSettingsStore();

  const refreshLibrary = useLibraryStore((s) => s.refresh);

  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [insertTableOpen, setInsertTableOpen] = useState(false);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [lassoRecolorOpen, setLassoRecolorOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  useEffect(() => {
    void openNotebook(notebookId);
    return () => {
      void closeEditor().then(() => refreshLibrary());
    };
  }, [notebookId, openNotebook, closeEditor, refreshLibrary]);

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

  const handlePickImageFromSource = useCallback(
    async (source: 'library' | 'camera') => {
      try {
        if (source === 'camera') {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('Camera Permission', 'Please allow camera access in Settings to take a photo.');
            return;
          }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          });
          if (!result.canceled && result.assets[0]) {
            const asset = result.assets[0];
            const savedUri = await persistPickedImage(asset.uri);
            const ratio = asset.width && asset.height ? asset.width / asset.height : 1.33;
            addImageObject(savedUri, ratio);
            showToast('Image inserted — drag to move or resize');
          }
          return;
        }

        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Photos Permission', 'Please allow photo library access in Settings.');
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });
        if (!result.canceled && result.assets[0]) {
          const asset = result.assets[0];
          const savedUri = await persistPickedImage(asset.uri);
          const ratio = asset.width && asset.height ? asset.width / asset.height : 1.33;
          addImageObject(savedUri, ratio);
          showToast('Image inserted — drag to move or resize');
        }
      } catch (err) {
        Alert.alert(
          'Could Not Insert Image',
          err instanceof Error ? err.message : 'Please try again.',
        );
      }
    },
    [addImageObject, showToast],
  );

  const handleInsertImagePrompt = useCallback(() => {
    Alert.alert('Insert Image', 'Choose where to pick your image from:', [
      {
        text: 'Photo Library',
        onPress: () => {
          void handlePickImageFromSource('library');
        },
      },
      {
        text: 'Take Photo',
        onPress: () => {
          void handlePickImageFromSource('camera');
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, [handlePickImageFromSource]);

  const handlePullAddPage = useCallback(async () => {
    const added = await appendNewPage();
    if (added) {
      const nextIdx = useEditorStore.getState().pages.length - 1;
      setTimeout(() => {
        canvasRef.current?.scrollToPage(nextIdx);
      }, 60);
      showToast(`Added Page ${nextIdx + 1}`);
    }
  }, [appendNewPage, showToast]);

  const handleCycleViewMode = () => {
    void hapticSelection();
    const next =
      defaultViewMode === 'vertical'
        ? 'horizontal'
        : defaultViewMode === 'horizontal'
          ? 'single'
          : 'vertical';
    setDefaultViewMode(next);
    showToast(
      next === 'vertical'
        ? 'Vertical scroll — pull past last page to add'
        : next === 'horizontal'
          ? 'Horizontal pages — swipe left to add'
          : 'Single page focus mode',
    );
  };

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

  // Check if a table object is inside current lasso selection so we can show "Edit Table"
  const selectedTableObj = useMemo(() => {
    if (!lassoSelection) return null;
    const objs = objectsByPageId[lassoSelection.pageId] ?? [];
    for (const oid of lassoSelection.objectIds) {
      const found = objs.find((o) => o.id === oid && o.type === 'table');
      if (found) return found;
    }
    return null;
  }, [lassoSelection, objectsByPageId]);

  const editingTableObj = useMemo(() => {
    if (!editingTableId || !currentPage) return null;
    const pageId = lassoSelection?.pageId ?? currentPage.id;
    return (objectsByPageId[pageId] ?? []).find((o) => o.id === editingTableId) ?? null;
  }, [editingTableId, currentPage, lassoSelection, objectsByPageId]);

  // Refined studio desk backdrop so both White & Cream papers pop cleanly
  const canvasBackdrop = palette.mode === 'dark' ? '#0F1116' : '#E2DDD4';

  const ViewModeIcon =
    defaultViewMode === 'vertical'
      ? ArrowUpDown
      : defaultViewMode === 'horizontal'
        ? ArrowLeftRight
        : Square;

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
            icon={
              <Grid2x2
                size={20}
                color={thumbnailsOpen ? palette.accent : palette.textSecondary}
              />
            }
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
                {stylusOnlyMode ? ' · Stylus' : ''}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerRight}>
          <IconButton
            testID="editor-viewmode-btn"
            icon={<ViewModeIcon size={18} color={palette.textSecondary} />}
            onPress={handleCycleViewMode}
            accessibilityLabel={`Page view mode: ${defaultViewMode} (tap to switch)`}
          />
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

      {/* Main Workspace */}
      <View style={styles.workspace}>
        {layout.showThumbnailSidePanel ? (
          <PageThumbnailsPanel
            visible={thumbnailsOpen}
            mode="side-panel"
            width={layout.thumbnailPanelWidth}
            pages={pages}
            currentPageIndex={currentPageIndex}
            onSelectPage={(idx) => {
              void selectPage(idx).then(() => canvasRef.current?.scrollToPage(idx));
            }}
            onAddPage={() => {
              void addPageAfterCurrent().then((added) => {
                if (added) {
                  const idx = useEditorStore.getState().currentPageIndex;
                  setTimeout(() => canvasRef.current?.scrollToPage(idx), 50);
                }
              });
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

        <View style={styles.canvasWrap}>
          {isLoadingNotebook || !currentPage ? (
            <View style={[styles.loadingCanvas, { backgroundColor: canvasBackdrop }]}>
              <ActivityIndicator size="large" color={palette.accent} />
            </View>
          ) : (
            <>
              <SkiaPageCanvas
                ref={canvasRef}
                pages={pages}
                currentPageIndex={currentPageIndex}
                viewMode={defaultViewMode}
                strokesByPageId={strokesByPageId}
                objectsByPageId={objectsByPageId}
                tool={activeTool}
                color={activeColor}
                strokeWidth={activeWidth}
                eraserRadius={eraserRadius}
                eraserHighlighterOnly={eraserHighlighterOnly}
                strokeSmoothingEnabled={strokeSmoothingEnabled}
                holdToSmoothEnabled={holdToSmoothEnabled}
                scribbleToEraseEnabled={scribbleToEraseEnabled}
                highlighterStraightAssist={highlighterStraightAssist}
                stylusOnlyMode={stylusOnlyMode}
                autoDetectStylus={autoDetectStylus}
                lassoSelection={lassoSelection}
                onSelectLasso={(sel) => {
                  setLassoSelection(sel);
                  setLassoRecolorOpen(false);
                }}
                onCommitStroke={commitStrokeOnPage}
                onLiveErasePreview={previewEraseOnPage}
                onCommitEraseBatch={commitEraseBatchOnPage}
                onScribbleErase={(pid, ids) => {
                  commitScribbleEraseOnPage(pid, ids);
                  showToast(`Scribble erased ${ids.length} stroke${ids.length > 1 ? 's' : ''}`);
                }}
                onPreviewPageState={previewPageState}
                onCommitPageState={commitPageState}
                onActivePageChange={setCurrentPageIndexPassive}
                onPullAddPage={() => {
                  void handlePullAddPage();
                }}
                onCanvasTapOutside={() => {
                  setLassoRecolorOpen(false);
                }}
                onUndoShortcut={undo}
                onRedoShortcut={redo}
                onStylusDetected={() => showToast('Stylus detected — palm rejection active')}
                onHoldSnapFeedback={(kind) => {
                  const label =
                    kind === 'line'
                      ? 'Snapped to straight line'
                      : kind === 'ellipse'
                        ? 'Snapped to smooth ellipse'
                        : kind === 'rectangle'
                          ? 'Snapped to rectangle'
                          : kind === 'triangle'
                            ? 'Snapped to triangle'
                            : 'Stroke smoothed';
                  showToast(label);
                }}
                onZoomChange={setZoomPercent}
                canvasBgColor={canvasBackdrop}
              />

              {/* Floating Top Toolbar on Tablets (>=600dp) */}
              {layout.editorToolbarMode === 'floating-top' ? (
                <EditorToolbar
                  mode="floating-top"
                  onInsertImage={handleInsertImagePrompt}
                  onInsertTable={() => setInsertTableOpen(true)}
                />
              ) : null}

              {/* CollaNote-style Global Draggable Favorite Pens Dock */}
              {showFavoriteDock ? (
                <FavoritePensDock
                  presets={favoritePens}
                  position={favoriteDockPosition}
                  activeTool={activeTool}
                  activeColor={activeColor}
                  activeWidth={activeWidth}
                  toolbarAtBottom={layout.editorToolbarMode === 'bottom'}
                  onSelectPreset={applyFavoritePen}
                  onAddCurrent={() => {
                    addFavoritePen(activePenKey, activeColor, activeWidth);
                    showToast('Saved pen to global favorites');
                  }}
                  onRemovePreset={removeFavoritePen}
                  onChangePosition={(pos) => {
                    setFavoriteDockPosition(pos);
                    showToast('Favorites dock position saved');
                  }}
                />
              ) : null}

              {/* Floating Lasso Selection Action Bar */}
              {lassoSelection ? (
                <View
                  style={[
                    styles.lassoBarWrap,
                    { top: layout.editorToolbarMode === 'floating-top' ? 74 : spacing.sm },
                  ]}
                >
                  <View
                    style={[
                      styles.lassoBar,
                      createSoftShadow(palette, 'md'),
                      { backgroundColor: palette.bgSurface, borderColor: palette.accentBorder },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        void hapticSelection();
                        copyLassoSelection();
                        showToast('Copied selection to clipboard');
                      }}
                      style={styles.lassoBtn}
                      accessibilityLabel="Copy selection"
                    >
                      <ClipboardCopy size={16} color={palette.textPrimary} />
                      <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>Copy</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        void hapticImpact('light');
                        duplicateLassoSelection();
                      }}
                      style={styles.lassoBtn}
                      accessibilityLabel="Duplicate selection"
                    >
                      <CopyPlus size={16} color={palette.textPrimary} />
                      <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>
                        Duplicate
                      </Text>
                    </Pressable>

                    {lassoSelection.strokeIds.length > 0 ? (
                      <Pressable
                        onPress={() => {
                          void hapticSelection();
                          setLassoRecolorOpen((v) => !v);
                        }}
                        style={styles.lassoBtn}
                        accessibilityLabel="Recolor selected strokes"
                      >
                        <Palette size={16} color={palette.accent} />
                        <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>
                          Color
                        </Text>
                      </Pressable>
                    ) : null}

                    {selectedTableObj ? (
                      <Pressable
                        onPress={() => {
                          void hapticSelection();
                          setEditingTableId(selectedTableObj.id);
                        }}
                        style={styles.lassoBtn}
                        accessibilityLabel="Edit selected table cells"
                      >
                        <Edit3 size={16} color={palette.accent} />
                        <Text style={[styles.lassoBtnText, { color: palette.accent }]}>
                          Edit Table
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => {
                        void hapticImpact('medium');
                        deleteLassoSelection();
                      }}
                      style={styles.lassoBtn}
                      accessibilityLabel="Delete selection"
                    >
                      <Trash2 size={16} color={palette.danger} />
                    </Pressable>

                    <Pressable
                      onPress={() => clearSelection()}
                      style={styles.lassoBtn}
                      accessibilityLabel="Clear selection"
                    >
                      <X size={16} color={palette.textSecondary} />
                    </Pressable>
                  </View>

                  {lassoRecolorOpen ? (
                    <View
                      style={[
                        styles.recolorStrip,
                        createSoftShadow(palette, 'md'),
                        { backgroundColor: palette.bgSurface, borderColor: palette.border },
                      ]}
                    >
                      {PEN_COLOR_SWATCHES.map((hex) => (
                        <Pressable
                          key={hex}
                          onPress={() => {
                            void hapticSelection();
                            recolorLassoSelection(hex);
                            setLassoRecolorOpen(false);
                          }}
                          style={[
                            styles.recolorDot,
                            { backgroundColor: hex, borderColor: palette.border },
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : activeTool === 'lasso' && clipboard ? (
                <View
                  style={[
                    styles.lassoBarWrap,
                    { top: layout.editorToolbarMode === 'floating-top' ? 74 : spacing.sm },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      void hapticImpact('light');
                      pasteClipboard();
                    }}
                    style={[
                      styles.pastePill,
                      createSoftShadow(palette, 'md'),
                      { backgroundColor: palette.bgSurface, borderColor: palette.accentBorder },
                    ]}
                  >
                    <ClipboardPaste size={16} color={palette.accent} />
                    <Text style={[styles.lassoBtnText, { color: palette.accent }]}>
                      Paste Selection
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Bottom Page Stepper & Zoom Pill */}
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
                      const prev = currentPageIndex - 1;
                      void selectPage(prev).then(() => canvasRef.current?.scrollToPage(prev));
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
                      const next = currentPageIndex + 1;
                      void selectPage(next).then(() => canvasRef.current?.scrollToPage(next));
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
                      void addPageAfterCurrent().then((added) => {
                        if (added) {
                          const idx = useEditorStore.getState().currentPageIndex;
                          setTimeout(() => canvasRef.current?.scrollToPage(idx), 50);
                        }
                      });
                    }}
                    accessibilityLabel="Add new page"
                    style={styles.hudBtn}
                  >
                    <Plus size={16} color={palette.accent} />
                  </Pressable>
                </View>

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

          {/* Feedback Toast */}
          {toastMessage ? (
            <View
              pointerEvents="none"
              style={[
                styles.toast,
                createSoftShadow(palette, 'md'),
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: palette.accentBorder,
                  top:
                    layout.editorToolbarMode === 'floating-top'
                      ? lassoSelection
                        ? 130
                        : 76
                      : lassoSelection
                        ? 64
                        : spacing.sm,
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
          <EditorToolbar
            mode="bottom"
            bottomInset={insets.bottom}
            onInsertImage={handleInsertImagePrompt}
            onInsertTable={() => setInsertTableOpen(true)}
          />
        </View>
      ) : null}

      {/* Phone Slide-Up Thumbnails Sheet */}
      {!layout.showThumbnailSidePanel ? (
        <PageThumbnailsPanel
          visible={thumbnailsOpen}
          mode="sheet"
          pages={pages}
          currentPageIndex={currentPageIndex}
          onSelectPage={(idx) => {
            void selectPage(idx).then(() => canvasRef.current?.scrollToPage(idx));
          }}
          onAddPage={() => {
            void addPageAfterCurrent().then((added) => {
              if (added) {
                const idx = useEditorStore.getState().currentPageIndex;
                setTimeout(() => canvasRef.current?.scrollToPage(idx), 50);
              }
            });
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

      {/* Page, View Mode & Export Sheet */}
      <PageOptionsSheet
        visible={optionsOpen}
        page={currentPage}
        viewMode={defaultViewMode}
        stylusOnlyMode={stylusOnlyMode}
        showFavoriteDock={showFavoriteDock}
        isExporting={isExporting}
        onClose={() => setOptionsOpen(false)}
        onChangeViewMode={setDefaultViewMode}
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
        onToggleFavoriteDock={setShowFavoriteDock}
        onExportPdf={() => {
          void handleExportPdf();
        }}
      />

      {/* Insert & Edit Table Modals */}
      <InsertTableModal
        visible={insertTableOpen}
        onClose={() => setInsertTableOpen(false)}
        onInsert={(cfg) => {
          addTableObject(cfg);
          showToast('Table inserted — drag with Lasso or tap Edit Table');
        }}
      />
      <EditTableModal
        visible={editingTableId !== null}
        pageId={lassoSelection?.pageId ?? currentPage?.id ?? ''}
        tableObject={editingTableObj}
        onClose={() => setEditingTableId(null)}
        onUpdateCell={updateTableCell}
        onUpdateStructure={updateTableStructure}
        onDelete={deleteObject}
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
  lassoBarWrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center',
    zIndex: 18,
  },
  lassoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  lassoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
  },
  lassoBtnText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  recolorStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  recolorDot: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    borderWidth: 1,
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
    zIndex: 25,
  },
  toastText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
});
