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

import { LoadingBar, signalStartup, useScreenMounted } from '../../ui/LoadingBar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Animated,
  Easing,
  Platform,
  type PressableStateCallbackType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PhotoMenu, type PhotoAnchor } from './PhotoMenu';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeftRight,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  Edit3,
  FileDown,
  Grid2x2,
  Minimize2,
  MoreHorizontal,
  Palette,
  Plus,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react-native';
import { ZoomPanel } from '../../ui/components/ZoomPanel';
import { persistPickedImage } from '../../data/storage/mediaStorage';
import type {
  ImageObjectPayload,
  ShapeObjectPayload,
  StickerObjectPayload,
} from '../../data/models/types';
import type { MultiPageWorldLayout } from '../../engine/gestures/cameraMath';
import { DEFAULT_RULER_STATE, type RulerState } from '../../engine/gestures/rulerMath';
import {
  SkiaPageCanvas,
  type SkiaCameraState,
  type SkiaPageCanvasHandle,
} from '../../engine/rendering/SkiaPageCanvas';
import { useKeyboardShortcuts } from '../../native/keyboardShortcuts';
import { IconButton } from '../../ui/components/IconButton';
import { pageHintLayout } from '../../ui/responsive/pageHint';
import { useLayout } from '../../ui/responsive/useLayout';
import { editorPalette } from './editorAppearance';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  DESK_TONES,
  PEN_COLOR_SWATCHES,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection, hapticSuccess } from '../../ui/utils/haptics';
import { useLibraryStore } from '../library/libraryStore';
import { ExportPdfModal } from '../pdf/ExportPdfModal';
import { useSettingsStore } from '../settings/settingsStore';
import { CanvasObjectOverlay } from './CanvasObjectOverlay';
import { useEditorStore } from './editorStore';
import { fixedHeaderLayout } from '../../ui/responsive/editorToolbar';
import { EditorToolbar } from './EditorToolbar';
import { preview } from '../meet/session';
import { Meet, HostMic } from '../meet/Meet';
import { FavoritePensDock } from './FavoritePensDock';
import { ImageCropModal } from './ImageCropModal';
import { PageOptionsSheet } from './PageOptionsSheet';
import { PageThumbnailsPanel } from './PageThumbnailsPanel';
import { QuickOptionsMenu } from './QuickOptionsMenu';
import { RulerOverlay } from './RulerOverlay';
import { ShapeStudioModal } from './ShapeStudioModal';
import { StickerLibraryModal } from './StickerLibraryModal';
import { EditTableModal, InsertTableModal } from './TableModals';

interface EditorScreenProps {
  notebookId: string;
}

function FeedbackView({ style, ...props }: React.ComponentProps<typeof View>) {
  const { reduceMotion } = useTheme();
  const [progress] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion]);

  return (
    <Animated.View
      {...props}
      style={[
        style,
        !reduceMotion && {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] }) },
          ],
        },
      ]}
    />
  );
}

export function EditorScreen({ notebookId }: EditorScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const leavingRef = useRef(false);
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const palette = editorPalette(useTheme().palette);
  const canvasWrapRef = useRef<React.ComponentRef<typeof View>>(null);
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
    selectedObject,
    clipboard,
    canUndo,
    canRedo,
    openNotebook,
    closeEditor,
    selectPage,
    setCurrentPageIndexPassive,
    prefetchPages,
    applyFavoritePen,
    setZoomPercent,
    commitStrokeOnPage,
    previewEraseOnPage,
    commitEraseBatchOnPage,
    commitScribbleEraseOnPage,
    setLassoSelection,
    setSelectedObject,
    clearSelection,
    previewPageState,
    commitPageState,
    updateObjectTransform,
    updateImagePayload,
    duplicateObject,
    duplicateLassoSelection,
    copyLassoSelection,
    pasteClipboard,
    recolorLassoSelection,
    deleteLassoSelection,
    addImageObject,
    addTableObject,
    addShapeObject,
    updateShapePayload,
    addStickerObject,
    updateStickerPayload,
    updateTableCell,
    updateTableStructure,
    deleteObject,
    undo,
    redo,
    addPageAfterCurrent,
    appendNewPage,
    appendImportedPdfPages,
    duplicateCurrentPage,
    deletePage,
    movePage,
    rotateCurrentPage,
    updateCurrentPagePaper,
    flushSaveNow,
    loadAllPagesForExport,
  } = useEditorStore();

  const {
    deskToneId,
    toolbarPlacement,
    smartDarkMode,
    stylusOnlyMode,
    autoDetectStylus,
    strokeSmoothingEnabled,
    stabilizerLevel,
    holdToSmoothEnabled,
    holdToSnapDelayMs,
    scribbleMode,
    scribbleRadius,
    lassoMode,
    laserWidth,
    laserFadeAfterLift,
    laserColor,
    laserDurationMs,
    scribbleToEraseEnabled,
    highlighterStraightAssist,
    defaultViewMode,
    favoritePens,
    favoriteDockPosition,
    showFavoriteDock,
    setSmartDarkMode,
    setStylusOnlyMode,
    setStrokeSmoothingEnabled,
    setHoldToSmoothEnabled,
    setScribbleToEraseEnabled,
    setDefaultViewMode,
    addFavoritePen,
    removeFavoritePen,
    setFavoriteDockPosition,
    setShowFavoriteDock,
  } = useSettingsStore();

  const refreshLibrary = useLibraryStore((s) => s.refresh);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [insertTableOpen, setInsertTableOpen] = useState(false);
  const [shapeStudioMode, setShapeStudioMode] = useState<null | 'insert' | 'edit'>(null);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [rulerState, setRulerState] = useState<RulerState>(DEFAULT_RULER_STATE);
  const [importingPdf, setImportingPdf] = useState(false);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [croppingImageOpen, setCroppingImageOpen] = useState(false);
  const [lassoRecolorOpen, setLassoRecolorOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [temporaryMessage, setToastMessage] = useState<string | null>(null);
  const toastMessage = temporaryMessage ?? (saveStatus === 'failed'
    ? 'Could not save. Free browser space or export a PDF before closing.'
    : null);
  const [pageIndicatorVisible, setPageIndicatorVisible] = useState(false);
  const pageIndicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [canvasMeta, setCanvasMeta] = useState<{
    camera: SkiaCameraState;
    worldLayout: MultiPageWorldLayout;
    viewport: { width: number; height: number };
  } | null>(null);

  const handleCameraChange = useCallback(
    (
      camera: SkiaCameraState,
      worldLayout: MultiPageWorldLayout,
      viewport: { width: number; height: number },
    ) => {
      setCanvasMeta({ camera, worldLayout, viewport });
    },
    [],
  );

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage(msg);
    toastTimer.current = setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const handleActivePageScrollChange = useCallback(
    (index: number) => {
      setCurrentPageIndexPassive(index);
      if (pages.length > 1) {
        setPageIndicatorVisible(true);
        if (pageIndicatorTimerRef.current) clearTimeout(pageIndicatorTimerRef.current);
        pageIndicatorTimerRef.current = setTimeout(() => {
          setPageIndicatorVisible(false);
        }, 1100);
      }
    },
    [setCurrentPageIndexPassive, pages.length],
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (pageIndicatorTimerRef.current) clearTimeout(pageIndicatorTimerRef.current);
    };
  }, []);

  useScreenMounted();
  const [openedId, setOpenedId] = useState<string | null>(null);
  useEffect(() => {
    signalStartup('ready');
    let active = true;
    const finishOpening = () => {
      if (active) setOpenedId(notebookId);
    };
    void openNotebook(notebookId).then(finishOpening, finishOpening);
    return () => {
      active = false;
      void closeEditor().then(() => refreshLibrary());
    };
  }, [notebookId, openNotebook, closeEditor, refreshLibrary]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        void flushSaveNow();
      }
    });
    if (Platform.OS !== 'web') return () => sub.remove();
    const save = () => void flushSaveNow();
    const warn = (event: BeforeUnloadEvent) => {
      if (useEditorStore.getState().saveStatus === 'failed') {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('pagehide', save);
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('pagehide', save);
      window.removeEventListener('beforeunload', warn);
      sub.remove();
    };
  }, [flushSaveNow]);

  const handleExportPdf = useCallback(
    async (pageIndices?: number[]) => {
      if (!notebook || isExporting) return;
      setIsExporting(true);
      try {
        const contents = await loadAllPagesForExport();
        const pagesToExport =
          pageIndices && pageIndices.length > 0
            ? pageIndices
                .map((idx) => pages[idx])
                .filter((p): p is NonNullable<typeof p> => Boolean(p))
            : pages;
        const { exportNotebookToPdf } = await import('../pdf/pdfExporter');
        const result = await exportNotebookToPdf(notebook, pagesToExport, contents);
        void hapticSuccess();
        setExportModalOpen(false);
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
    },
    [
      notebook,
      isExporting,
      loadAllPagesForExport,
      pages,
      showToast,
      setExportModalOpen,
      setOptionsOpen,
    ],
  );

  const handlePickImageFromSource = useCallback(
    async (source: 'library' | 'camera') => {
      try {
        if (source === 'camera') {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert(
              'Camera Permission',
              'Please allow camera access in Settings to take a photo.',
            );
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

  const [photoAnchor, setPhotoAnchor] = useState<PhotoAnchor | null>(null);

  const handleToggleRuler = useCallback(() => {
    setRulerState((prev) => {
      if (prev.visible) {
        return { ...prev, visible: false };
      }
      const vw = canvasMeta?.viewport.width || 390;
      const vh = canvasMeta?.viewport.height || 700;
      return {
        visible: true,
        cx: vw * 0.5,
        cy: vh * 0.45,
        angleDeg: 0,
        length: Math.max(vw, vh) * 1.35,
        thickness: 58,
      };
    });
  }, [canvasMeta?.viewport.width, canvasMeta?.viewport.height]);

  const handleImportPdfPages = useCallback(async () => {
    if (importingPdf) return;
    setImportingPdf(true);
    try {
      const count = await appendImportedPdfPages(true);
      if (count > 0) {
        setOptionsOpen(false);
        showToast(`Imported ${count} PDF ${count === 1 ? 'page' : 'pages'}`);
      }
    } catch (err) {
      Alert.alert(
        'PDF Import Failed',
        err instanceof Error ? err.message : 'Unable to import PDF right now.',
      );
    } finally {
      setImportingPdf(false);
    }
  }, [importingPdf, appendImportedPdfPages, showToast, setOptionsOpen]);

  const navigateToPage = async (index: number) => {
    const id = pages[index]?.id;
    if (!id) return;
    await selectPage(index);
    // Loading an uncached PDF can finish after another selection or insert.
    const state = useEditorStore.getState();
    if (state.currentPageIndex === index && state.pages[index]?.id === id) {
      canvasRef.current?.scrollToPage(index);
    }
  };

  const addingPageRef = useRef(false);
  const insertPage = async () => {
    if (addingPageRef.current) return;
    addingPageRef.current = true;
    try {
      await addPageAfterCurrent();
    } catch {
      showToast('Could not insert a page. Please try again.');
    } finally {
      addingPageRef.current = false;
    }
  };
  const handlePullAddPage = useCallback(async () => {
    if (addingPageRef.current) return;
    addingPageRef.current = true;
    try {
      const added = await appendNewPage();
      if (added) {
        const nextIdx = useEditorStore.getState().pages.length - 1;
        showToast(`Added Page ${nextIdx + 1}`);
      }
    } catch {
      showToast('Could not add a page. Please try again.');
    } finally {
      addingPageRef.current = false;
    }
  }, [appendNewPage, showToast]);

  const handleCycleViewMode = () => {
    void hapticSelection();
    const next = defaultViewMode === 'horizontal' ? 'vertical' : 'horizontal';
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
      setExportModalOpen(true);
    },
  });

  const handleBack = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    try {
      await flushSaveNow();
      if (Platform.OS === 'web' && useEditorStore.getState().saveStatus === 'failed' &&
          !window.confirm('Changes could not be saved. Export a PDF before closing. Leave anyway?')) return;
      await refreshLibrary();
      // Browser Back may have already removed this screen during the save.
      if (!navigation.isFocused()) return;
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } finally {
      leavingRef.current = false;
    }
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
  const activeInkEffect = toolSettings[activePenKey].inkEffect ?? 'solid';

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
    const pageId = selectedObject?.pageId ?? lassoSelection?.pageId ?? currentPage.id;
    return (objectsByPageId[pageId] ?? []).find((o) => o.id === editingTableId) ?? null;
  }, [editingTableId, currentPage, selectedObject, lassoSelection, objectsByPageId]);

  const activeDirectObject = useMemo(() => {
    if (!selectedObject || !canvasMeta) return null;
    const obj = (objectsByPageId[selectedObject.pageId] ?? []).find(
      (o) => o.id === selectedObject.objectId,
    );
    const pageRect = canvasMeta.worldLayout.rects.find((r) => r.pageId === selectedObject.pageId);
    if (!obj || !pageRect) return null;
    return { obj, pageRect, pageId: selectedObject.pageId };
  }, [selectedObject, canvasMeta, objectsByPageId]);

  // Studio desk backdrop customized via DeskToneId (and darkened cleanly if Smart Dark Mode is active)
  const deskPreset = DESK_TONES[deskToneId] ?? DESK_TONES.linen;
  const canvasBackdrop =
    palette.mode === 'dark' && deskToneId === 'linen'
      ? palette.bgCanvas
      : palette.mode === 'dark' || smartDarkMode
        ? deskPreset.darkBg
        : deskPreset.lightBg;

  const fixed = toolbarPlacement === 'fixed';
  const floating = toolbarPlacement === 'floating';
  const [collapsedPlacement, setCollapsedPlacement] = useState<typeof toolbarPlacement | null>(null);
  const collapsed = collapsedPlacement === toolbarPlacement;
  if (collapsedPlacement && !collapsed) setCollapsedPlacement(null);
  const safeWidth = layout.width - insets.left - insets.right;
  const stackHeader = !fixed && safeWidth < 650;
  const workspaceWidth = canvasMeta?.viewport.width || layout.width;
  const workspaceHeight = canvasMeta?.viewport.height || layout.height - 100;
  const side = floating && workspaceWidth >= 650 && workspaceHeight >= 460;
  const rightSide = showFavoriteDock && favoriteDockPosition.endsWith('left');
  const bottomDock = floating && !side;
  const hudBottom = insets.bottom + (bottomDock ? 72 : 12);
  const compactLasso = workspaceWidth < (selectedTableObj ? 474 : 376);
  const lassoButtonStyle = (state: PressableStateCallbackType) => [
    styles.lassoBtn,
    (state.pressed || ('hovered' in state && Boolean(state.hovered))) && {
      backgroundColor: palette.bgSubtle,
    },
  ];
  const compactZoom = workspaceWidth - insets.left - insets.right < 370;
  const footer = pageHintLayout(workspaceWidth - insets.left - insets.right, hudBottom);
  const ViewModeIcon = defaultViewMode === 'horizontal' ? ArrowLeftRight : ArrowUpDown;
  const {
    wing,
    center,
    inset,
    showTitle,
    showQuick,
    showRedo,
    showExport,
    showOptions,
    modeWidth,
    iconMeet,
  } = fixedHeaderLayout(layout.width, insets.left, insets.right);

  const back = (
    <IconButton
      testID="editor-back-btn"
      icon={<ChevronLeft size={22} color={palette.textPrimary} />}
      onPress={() => {
        void handleBack();
      }}
      accessibilityLabel="Back to Library"
    />
  );
  const quick = (
    <IconButton
      testID="editor-quick-options-btn"
      active={quickMenuOpen || smartDarkMode}
      style={{
        borderWidth: 0,
        backgroundColor: quickMenuOpen || smartDarkMode ? palette.accentSoft : undefined,
      }}
      icon={
        <View style={styles.quickBtnWrap}>
          <SlidersHorizontal
            size={19}
            color={quickMenuOpen || smartDarkMode ? palette.accent : palette.textSecondary}
          />
          {smartDarkMode ? (
            <View
              style={[
                styles.smartDarkBadgeDot,
                { backgroundColor: palette.accent, borderColor: palette.bgSurface },
              ]}
            />
          ) : null}
        </View>
      }
      onPress={() => {
        void hapticSelection();
        setQuickMenuOpen((v) => !v);
      }}
      accessibilityLabel="Quick options and Smart Dark Mode"
    />
  );
  const pagesButton = (
    <IconButton
      testID="editor-thumbnails-btn"
      active={thumbnailsOpen}
      style={{
        borderWidth: 0,
        backgroundColor: thumbnailsOpen ? palette.accentSoft : undefined,
      }}
      icon={<Grid2x2 size={20} color={thumbnailsOpen ? palette.accent : palette.textSecondary} />}
      onPress={() => setThumbnailsOpen((v) => !v)}
      accessibilityLabel="Toggle page thumbnails"
    />
  );
  const title = (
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
        <Text numberOfLines={1} style={[styles.statusText, { color: palette.textSecondary }]}>
          {saveStatus === 'saved' ? 'Saved' : saveStatus === 'saving' ? 'Saving...' : saveStatus === 'failed' ? 'Save failed' : 'Unsaved'}
          {smartDarkMode ? ' · Night' : ''}
          {stylusOnlyMode ? ' · Pen only' : ''}
        </Text>
      </View>
    </View>
  );
  const viewButton = (
    <Pressable
      testID="editor-viewmode-btn"
      onPress={handleCycleViewMode}
      accessibilityRole="button"
      accessibilityLabel={`Page view mode: ${defaultViewMode} (tap to switch)`}
      style={[
        styles.viewModePill,
        fixed && modeWidth > 0 && { width: modeWidth },
        { backgroundColor: palette.group },
      ]}
    >
      <ViewModeIcon size={15} color={palette.textSecondary} />
      {(fixed ? modeWidth !== 44 : safeWidth >= 420) ? (
        <Text style={[styles.viewModePillText, { color: palette.textPrimary }]}>
          {defaultViewMode[0]!.toUpperCase()}
          {defaultViewMode.slice(1)}
        </Text>
      ) : null}
    </Pressable>
  );
  const undoButton = (
    <IconButton
      testID="editor-undo-btn"
      disabled={!canUndo}
      icon={<Undo2 size={19} color={palette.textPrimary} />}
      onPress={undo}
      accessibilityLabel="Undo"
    />
  );
  const redoButton = (
    <IconButton
      testID="editor-redo-btn"
      disabled={!canRedo}
      icon={<Redo2 size={19} color={palette.textPrimary} />}
      onPress={redo}
      accessibilityLabel="Redo"
    />
  );
  const exportButton = (
    <IconButton
      testID="editor-export-btn"
      disabled={isExporting}
      icon={<FileDown size={20} color={palette.textPrimary} />}
      onPress={() => setExportModalOpen(true)}
      accessibilityLabel="Export PDF"
    />
  );
  const optionsButton = (
    <IconButton
      testID="editor-options-btn"
      icon={<MoreHorizontal size={20} color={palette.textPrimary} />}
      onPress={() => setOptionsOpen(true)}
      accessibilityLabel="Page and export options"
    />
  );
  const toolbar = (
    <EditorToolbar
      mode={fixed ? 'inline' : side ? 'side' : floating ? 'bottom' : 'docked-top'}
      available={
        fixed
          ? center
          : side
            ? workspaceHeight - 96
            : workspaceWidth - insets.left - insets.right - 26
      }
      modeWidth={fixed ? modeWidth : 0}
      viewButton={fixed && modeWidth ? viewButton : null}
      rightSide={rightSide}
      bottomInset={insets.bottom}
      collapsed={!fixed && collapsed}
      onToggleCollapsed={() => setCollapsedPlacement(collapsed ? null : toolbarPlacement)}
      extraActions={
        fixed && !showExport
          ? (close) => (
              <>
                {!showTitle && <View style={{ width: '100%', flexDirection: 'row' }}>{title}</View>}
                {!showQuick &&
                  React.cloneElement(quick, {
                    onPress: () => {
                      close();
                      setQuickMenuOpen(true);
                    },
                  })}
                {!showRedo && redoButton}
                {!showExport &&
                  React.cloneElement(exportButton, {
                    onPress: () => {
                      close();
                      setExportModalOpen(true);
                    },
                  })}
                {!modeWidth && viewButton}
                {!showOptions &&
                  React.cloneElement(optionsButton, {
                    onPress: () => {
                      close();
                      setOptionsOpen(true);
                    },
                  })}
                {!showTitle && <HostMic />}
              </>
            )
          : undefined
      }
      rulerVisible={rulerState.visible}
      onToggleRuler={handleToggleRuler}
      onInsertShape={() => setShapeStudioMode('insert')}
      onInsertSticker={() => setStickerModalOpen(true)}
      onInsertImage={setPhotoAnchor}
      onInsertTable={() => setInsertTableOpen(true)}
      onToggleStylusOnly={(isPenOnly) =>
        showToast(
          isPenOnly ? 'Pen Only mode — finger scrolls & zooms' : 'Touch + Pen writing enabled',
        )
      }
      onFavoritePinResult={(added) =>
        showToast(added ? 'Saved pen to global favorites' : 'Already in your favorites')
      }
    />
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      <View
        testID="editor-header"
        style={[
          styles.topHeader,
          stackHeader && styles.stackedHeader,
          {
            paddingTop: insets.top + spacing.xxs,
            paddingLeft: fixed ? inset : insets.left + spacing.xs,
            paddingRight: fixed ? inset : insets.right + spacing.xs,
            backgroundColor: palette.bgSurface,
          },
        ]}
      >
        {fixed ? (
          <>
            <View style={{ width: wing, flexDirection: 'row', alignItems: 'center' }}>
              {back}
              {showQuick && quick}
              {pagesButton}
              {showTitle && title}
              {showTitle && <HostMic />}
            </View>
            <View style={{ flex: 1, alignItems: 'center' }}>{toolbar}</View>
            <View
              style={{
                width: wing,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
            >
              {undoButton}
              {showRedo && redoButton}
              {showExport && exportButton}
              <Meet notebookId={notebookId} stacked compact={iconMeet} iconOnly={iconMeet} />
              {showOptions && optionsButton}
            </View>
          </>
        ) : (
          <>
            <View style={[styles.headerLeft, stackHeader && styles.stackedLeft]}>
              {back}
              {quick}
              {pagesButton}
              {title}
              {stackHeader && <HostMic />}
              {!floating && collapsed && (
                <IconButton
                  testID="toolbar-collapse"
                  icon={<ChevronDown size={18} color={palette.textPrimary} />}
                  accessibilityLabel="Show toolbar"
                  onPress={() => setCollapsedPlacement(null)}
                />
              )}
            </View>
            <View
              style={[
                styles.headerRight,
                stackHeader && styles.spread,
                safeWidth < 360 && { gap: 0 },
              ]}
            >
              {viewButton}
              <View style={[styles.undoGroup, { backgroundColor: palette.group }]}>
                {undoButton}
                {redoButton}
              </View>
              {exportButton}
              <Meet notebookId={notebookId} stacked={stackHeader} compact={safeWidth < 360} />
              {optionsButton}
            </View>
          </>
        )}
      </View>
      {toolbarPlacement === 'collapsible' && !collapsed && toolbar}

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
              void navigateToPage(idx);
            }}
            onAddPage={() => {
              void insertPage();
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

        <View ref={canvasWrapRef} style={styles.canvasWrap}>
          {isLoadingNotebook || !currentPage ? (
            <View style={[styles.loadingCanvas, { backgroundColor: canvasBackdrop }]}>
              {openedId === notebookId && !isLoadingNotebook ? (
                <Text style={{ color: palette.textPrimary }}>This notebook couldn’t be opened.</Text>
              ) : (
                <LoadingBar label="Opening notebook…" />
              )}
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
                inkEffect={activeInkEffect}
                eraserRadius={eraserRadius}
                eraserHighlighterOnly={eraserHighlighterOnly}
                strokeSmoothingEnabled={strokeSmoothingEnabled}
                stabilizerLevel={stabilizerLevel}
                holdToSmoothEnabled={holdToSmoothEnabled}
                holdToSnapDelayMs={holdToSnapDelayMs}
                scribbleMode={scribbleMode}
                scribbleRadius={scribbleRadius}
                lassoMode={lassoMode}
                laserWidth={laserWidth}
                laserFadeAfterLift={laserFadeAfterLift}
                laserColor={laserColor}
                laserDurationMs={laserDurationMs}
                rulerState={rulerState}
                scribbleToEraseEnabled={scribbleToEraseEnabled}
                highlighterStraightAssist={highlighterStraightAssist}
                stylusOnlyMode={stylusOnlyMode}
                autoDetectStylus={autoDetectStylus}
                lassoSelection={lassoSelection}
                selectedObject={selectedObject}
                onSelectLasso={(sel) => {
                  setLassoSelection(sel);
                  setLassoRecolorOpen(false);
                }}
                onSelectObject={(sel) => {
                  setSelectedObject(sel);
                  setLassoRecolorOpen(false);
                }}
                onInkPreview={preview}
                onCommitStroke={commitStrokeOnPage}
                onLiveErasePreview={previewEraseOnPage}
                onCommitEraseBatch={commitEraseBatchOnPage}
                onScribbleErase={(pid, ids) => {
                  commitScribbleEraseOnPage(pid, ids);
                  showToast(`Scribble erased ${ids.length} stroke${ids.length > 1 ? 's' : ''}`);
                }}
                onPreviewPageState={previewPageState}
                onCommitPageState={commitPageState}
                onActivePageChange={handleActivePageScrollChange}
                onPrefetchPages={prefetchPages}
                onPullAddPage={() => {
                  void handlePullAddPage();
                }}
                onCanvasTapOutside={() => {
                  setZoomOpen(false);
                  setLassoRecolorOpen(false);
                }}
                onUndoShortcut={undo}
                onRedoShortcut={redo}
                onStylusDetected={() => showToast('Stylus detected — palm rejection active')}
                onHoldSnapFeedback={(kind) => {
                  const labels: Record<typeof kind, string> = {
                    line: 'Snapped to straight line',
                    circle: 'Snapped to circle',
                    ellipse: 'Snapped to smooth ellipse',
                    square: 'Snapped to square',
                    rectangle: 'Snapped to rectangle',
                    triangle: 'Snapped to triangle',
                    star: 'Snapped to 5-point star',
                    heart: 'Snapped to heart',
                  };
                  showToast(labels[kind]);
                }}
                onZoomChange={setZoomPercent}
                onCameraChange={handleCameraChange}
                canvasBgColor={canvasBackdrop}
                controlsBottom={hudBottom}
                hintColor={palette.accent}
                hintBackground={palette.accentSoft}
                smartDarkMode={smartDarkMode}
              />

              {/* Interactive Magnetic Studio Ruler Overlay */}
              {rulerState.visible && canvasMeta ? (
                <RulerOverlay
                  canvasWrapRef={canvasWrapRef}
                  ruler={rulerState}
                  viewport={canvasMeta.viewport}
                  onChange={setRulerState}
                  onClose={() => setRulerState((prev) => ({ ...prev, visible: false }))}
                />
              ) : null}

              {/* Direct Tap-to-Edit Interactive Overlay for Images, Tables & Custom Shapes */}
              {activeDirectObject && canvasMeta ? (
                <CanvasObjectOverlay
                  pageId={activeDirectObject.pageId}
                  object={activeDirectObject.obj}
                  pageRect={activeDirectObject.pageRect}
                  camera={canvasMeta.camera}
                  viewport={canvasMeta.viewport}
                  onCommitTransform={updateObjectTransform}
                  onCropImage={() => setCroppingImageOpen(true)}
                  onRotateImage={() => {
                    const p = activeDirectObject.obj.payload as unknown as ImageObjectPayload;
                    const nextRot = (((p.rotation ?? 0) + 90) % 360) as 0 | 90 | 180 | 270;
                    updateImagePayload(activeDirectObject.pageId, activeDirectObject.obj.id, {
                      rotation: nextRot,
                    });
                  }}
                  onEditShape={() => setShapeStudioMode('edit')}
                  onRotateShape={() => {
                    const t = activeDirectObject.obj.transform;
                    updateObjectTransform(activeDirectObject.pageId, activeDirectObject.obj.id, {
                      ...t,
                      rotation: ((t.rotation ?? 0) + 45) % 360,
                    });
                  }}
                  onFlipSticker={() => {
                    const p = activeDirectObject.obj.payload as unknown as StickerObjectPayload;
                    updateStickerPayload(activeDirectObject.pageId, activeDirectObject.obj.id, {
                      flipX: !p?.flipX,
                    });
                  }}
                  onRotateSticker={() => {
                    const t = activeDirectObject.obj.transform;
                    updateObjectTransform(activeDirectObject.pageId, activeDirectObject.obj.id, {
                      ...t,
                      rotation: ((t.rotation ?? 0) + 45) % 360,
                    });
                  }}
                  onEditTable={() => setEditingTableId(activeDirectObject.obj.id)}
                  onAddTableRow={() =>
                    updateTableStructure(
                      activeDirectObject.pageId,
                      activeDirectObject.obj.id,
                      'add_row',
                    )
                  }
                  onAddTableCol={() =>
                    updateTableStructure(
                      activeDirectObject.pageId,
                      activeDirectObject.obj.id,
                      'add_col',
                    )
                  }
                  onDuplicate={() =>
                    duplicateObject(activeDirectObject.pageId, activeDirectObject.obj.id)
                  }
                  onDelete={() =>
                    deleteObject(activeDirectObject.pageId, activeDirectObject.obj.id)
                  }
                  onDone={() => setSelectedObject(null)}
                />
              ) : null}

              {floating && (
                <View
                  pointerEvents="box-none"
                  style={
                    side
                      ? {
                          position: 'absolute',
                          top: 8,
                          bottom: 80,
                          justifyContent: 'center',
                          ...(rightSide
                            ? { right: insets.right + 12 }
                            : { left: insets.left + 12 }),
                        }
                      : {
                          position: 'absolute',
                          bottom: insets.bottom + 10,
                          left: insets.left + 10,
                          right: insets.right + 10,
                          alignItems: 'center',
                        }
                  }
                >
                  {toolbar}
                </View>
              )}

              {/* Floating favorite pens */}
              {showFavoriteDock && !focusMode ? (
                <FavoritePensDock
                  presets={favoritePens}
                  position={favoriteDockPosition}
                  activeTool={activeTool}
                  activeColor={activeColor}
                  activeWidth={activeWidth}
                  activeInkEffect={activeInkEffect}
                  bottomOffset={footer.height}
                  onSelectPreset={applyFavoritePen}
                  onAddCurrent={() => {
                    const added = addFavoritePen(
                      activePenKey,
                      activeColor,
                      activeWidth,
                      undefined,
                      activeInkEffect,
                    );
                    showToast(
                      added ? 'Saved pen to global favorites' : 'Already in your favorites',
                    );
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
                <FeedbackView pointerEvents="box-none" style={styles.lassoBarWrap}>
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
                      accessibilityRole="button"
                      style={lassoButtonStyle}
                      accessibilityLabel="Copy selection"
                    >
                      <ClipboardCopy size={16} color={palette.textPrimary} />
                      {!compactLasso && (
                        <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>
                          Copy
                        </Text>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        void hapticImpact('light');
                        duplicateLassoSelection();
                      }}
                      accessibilityRole="button"
                      style={lassoButtonStyle}
                      accessibilityLabel="Duplicate selection"
                    >
                      <CopyPlus size={16} color={palette.textPrimary} />
                      {!compactLasso && (
                        <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>
                          Duplicate
                        </Text>
                      )}
                    </Pressable>

                    {lassoSelection.strokeIds.length > 0 ? (
                      <Pressable
                        onPress={() => {
                          void hapticSelection();
                          setLassoRecolorOpen((v) => !v);
                        }}
                        accessibilityRole="button"
                        style={lassoButtonStyle}
                        accessibilityState={{ expanded: lassoRecolorOpen }}
                        accessibilityLabel="Recolor selected strokes"
                      >
                        <Palette size={16} color={palette.accent} />
                        {!compactLasso && (
                          <Text style={[styles.lassoBtnText, { color: palette.textPrimary }]}>
                            Color
                          </Text>
                        )}
                      </Pressable>
                    ) : null}

                    {selectedTableObj ? (
                      <Pressable
                        onPress={() => {
                          void hapticSelection();
                          setEditingTableId(selectedTableObj.id);
                        }}
                        accessibilityRole="button"
                        style={lassoButtonStyle}
                        accessibilityLabel="Edit selected table cells"
                      >
                        <Edit3 size={16} color={palette.accent} />
                        {!compactLasso && (
                          <Text style={[styles.lassoBtnText, { color: palette.accent }]}>
                            Edit Table
                          </Text>
                        )}
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => {
                        void hapticImpact('medium');
                        deleteLassoSelection();
                      }}
                      accessibilityRole="button"
                      style={lassoButtonStyle}
                      accessibilityLabel="Delete selection"
                    >
                      <Trash2 size={16} color={palette.danger} />
                    </Pressable>

                    <Pressable
                      onPress={() => clearSelection()}
                      accessibilityRole="button"
                      style={lassoButtonStyle}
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
                          accessibilityRole="button"
                          accessibilityLabel={`Recolor selection ${hex}`}
                          hitSlop={4}
                          style={[
                            styles.recolorDot,
                            { backgroundColor: hex, borderColor: palette.border },
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                </FeedbackView>
              ) : activeTool === 'lasso' && clipboard ? (
                <FeedbackView pointerEvents="box-none" style={styles.lassoBarWrap}>
                  <Pressable
                    accessibilityRole="button"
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
                </FeedbackView>
              ) : null}

              {/* Bottom Page Stepper & Zoom Pill (or subtle Exit Focus pill) */}
              {focusMode ? (
                <Pressable
                  onPress={() => {
                    void hapticSelection();
                    setFocusMode(false);
                  }}
                  accessibilityLabel="Exit Focus Mode"
                  style={[
                    styles.exitFocusPill,
                    createSoftShadow(palette, 'sm'),
                    {
                      bottom: hudBottom,
                      backgroundColor: palette.bgSurface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Minimize2 size={14} color={palette.accent} />
                  <Text style={[styles.hudText, { color: palette.accent }]}>Exit Focus</Text>
                </Pressable>
              ) : (
                <View
                  pointerEvents="box-none"
                  style={[
                    styles.hudRow,
                    {
                      bottom: hudBottom,
                      left: insets.left + 12,
                      right: insets.right + 12,
                    },
                  ]}
                >
                  <View style={[styles.hudPill, { flexShrink: 1, backgroundColor: palette.group }]}>
                    <Pressable
                      disabled={currentPageIndex === 0}
                      onPress={() => {
                        void hapticSelection();
                        const prev = currentPageIndex - 1;
                        void navigateToPage(prev);
                      }}
                      accessibilityLabel="Previous page"
                      style={[styles.hudBtn, { opacity: currentPageIndex === 0 ? 0.3 : 1 }]}
                    >
                      <ChevronLeft size={16} color={palette.textPrimary} />
                    </Pressable>
                    <Pressable
                      onPress={() => setThumbnailsOpen(true)}
                      accessibilityLabel="Open page thumbnails"
                      style={[
                        styles.pageCounterHit,
                        { flexShrink: 1 },
                        compactZoom && { paddingHorizontal: 3 },
                      ]}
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
                        void navigateToPage(next);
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
                        void insertPage();
                      }}
                      accessibilityLabel="Add new page"
                      style={styles.hudBtn}
                    >
                      <Plus size={16} color={palette.accent} />
                    </Pressable>
                  </View>

                  <View style={[styles.hudPill, { backgroundColor: palette.group }]}>
                    <Pressable
                      onPress={() => {
                        void hapticSelection();
                        canvasRef.current?.resetZoom();
                      }}
                      accessibilityLabel={`Zoom ${zoomPercent} percent, tap to reset`}
                      style={[
                        styles.hudPill,
                        styles.zoomPill,
                        compactZoom && {
                          paddingHorizontal: 6,
                          minWidth: 44,
                          justifyContent: 'center',
                        },
                      ]}
                    >
                      {!compactZoom && <ZoomIn size={14} color={palette.textSecondary} />}
                      <Text style={[styles.hudText, { color: palette.textPrimary }]}>
                        {zoomPercent}%
                      </Text>
                    </Pressable>
                    <View style={[styles.hudDivider, { backgroundColor: palette.border }]} />
                    <IconButton
                      testID="zoom-slider-button"
                      accessibilityLabel={zoomOpen ? 'Close zoom slider' : 'Open zoom slider'}
                      icon={
                        <SlidersHorizontal
                          size={18}
                          color={zoomOpen ? palette.accent : palette.textPrimary}
                        />
                      }
                      active={zoomOpen}
                      onPress={() => setZoomOpen((open) => !open)}
                    />
                  </View>
                </View>
              )}
              {!focusMode && zoomOpen && (
                <ZoomPanel
                  percent={zoomPercent}
                  right={insets.right + 12}
                  bottom={hudBottom + 54}
                  onChange={(z) => canvasRef.current?.setZoom(z)}
                />
              )}
            </>
          )}

          {/* Clean Fixed-Position Scroll Page Indicator Pill */}
          {pageIndicatorVisible && pages.length > 1 && !toastMessage ? (
            <View
              pointerEvents="none"
              style={[
                styles.scrollPagePill,
                createSoftShadow(palette, 'sm'),
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text style={[styles.hudText, { color: palette.textPrimary }]}>
                Page {currentPageIndex + 1} of {pages.length}
              </Text>
            </View>
          ) : null}

          {/* Feedback Toast */}
          {toastMessage ? (
            <FeedbackView
              accessibilityLiveRegion="polite"
              pointerEvents="none"
              style={[
                styles.toast,
                createSoftShadow(palette, 'md'),
                {
                  backgroundColor: palette.bgSurface,
                  borderColor: palette.accentBorder,
                  top: lassoSelection ? 72 : spacing.sm,
                },
              ]}
            >
              {toastMessage.startsWith('Exported') ? (
                <CheckCircle2 size={16} color={palette.success} />
              ) : (
                <Sparkles size={16} color={palette.accent} />
              )}
              <Text style={[styles.toastText, { color: palette.textPrimary }]}>{toastMessage}</Text>
            </FeedbackView>
          ) : null}
        </View>
      </View>

      {photoAnchor && (
        <PhotoMenu
          anchor={photoAnchor}
          above={bottomDock}
          close={() => setPhotoAnchor(null)}
          pick={handlePickImageFromSource}
          insert={async (uri, ratio) => {
            const saved = await persistPickedImage(uri);
            addImageObject(saved, ratio);
            showToast('Image inserted - drag to move or resize');
          }}
        />
      )}

      {/* Phone Slide-Up Thumbnails Sheet */}
      {!layout.showThumbnailSidePanel ? (
        <PageThumbnailsPanel
          visible={thumbnailsOpen}
          mode="sheet"
          pages={pages}
          currentPageIndex={currentPageIndex}
          onSelectPage={(idx) => {
            void navigateToPage(idx);
          }}
          onAddPage={() => {
            void insertPage();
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
        onImportPdfPages={() => {
          void handleImportPdfPages();
        }}
        isImportingPdf={importingPdf}
        onToggleStylusOnly={setStylusOnlyMode}
        onToggleFavoriteDock={setShowFavoriteDock}
        onExportPdf={() => {
          setOptionsOpen(false);
          setExportModalOpen(true);
        }}
      />

      {/* Top-Left Quick Options Popover (Smart Dark Mode, Focus Mode, Assists) */}
      <QuickOptionsMenu
        visible={quickMenuOpen}
        topOffset={insets.top + (stackHeader ? 98 : 60)}
        smartDarkMode={smartDarkMode}
        focusMode={focusMode}
        stylusOnlyMode={stylusOnlyMode}
        strokeSmoothingEnabled={strokeSmoothingEnabled}
        stabilizerLevel={stabilizerLevel}
        holdToSmoothEnabled={holdToSmoothEnabled}
        holdToSnapDelayMs={holdToSnapDelayMs}
        scribbleToEraseEnabled={scribbleToEraseEnabled}
        showFavoriteDock={showFavoriteDock}
        onClose={() => setQuickMenuOpen(false)}
        onToggleSmartDarkMode={(val) => {
          setSmartDarkMode(val);
          showToast(val ? 'Smart Dark Mode enabled' : 'Smart Dark Mode off');
        }}
        onToggleFocusMode={(val) => {
          setFocusMode(val);
          showToast(val ? 'Focus Mode on' : 'Focus Mode off');
        }}
        onToggleStylusOnly={setStylusOnlyMode}
        onToggleStrokeSmoothing={setStrokeSmoothingEnabled}
        onToggleHoldToSnap={setHoldToSmoothEnabled}
        onToggleScribbleToErase={setScribbleToEraseEnabled}
        onToggleFavoriteDock={setShowFavoriteDock}
        onOpenSettings={() => router.push('/settings')}
      />

      {/* Custom Page-Range PDF Export Modal */}
      <ExportPdfModal
        visible={exportModalOpen}
        notebookTitle={notebook?.title ?? 'Notebook'}
        totalPages={pages.length}
        currentPageIndex={currentPageIndex}
        exporting={isExporting}
        onClose={() => setExportModalOpen(false)}
        onExport={(indices) => {
          void handleExportPdf(indices);
        }}
      />

      {/* Insert & Customize Shape Studio Modal */}
      <ShapeStudioModal
        visible={shapeStudioMode !== null}
        mode={shapeStudioMode ?? 'insert'}
        initialPayload={
          shapeStudioMode === 'edit' && activeDirectObject?.obj.type === 'shape'
            ? (activeDirectObject.obj.payload as unknown as ShapeObjectPayload)
            : null
        }
        initialSize={
          shapeStudioMode === 'edit' && activeDirectObject?.obj.type === 'shape'
            ? {
                width: activeDirectObject.obj.transform.width,
                height: activeDirectObject.obj.transform.height,
              }
            : null
        }
        onClose={() => setShapeStudioMode(null)}
        onConfirm={(payload, size) => {
          if (shapeStudioMode === 'edit' && activeDirectObject?.obj.type === 'shape') {
            updateShapePayload(activeDirectObject.pageId, activeDirectObject.obj.id, payload, {
              ...activeDirectObject.obj.transform,
              width: size.width,
              height: size.height,
            });
            showToast('Shape updated');
          } else {
            addShapeObject(payload, size);
            showToast('Shape added — drag corners to resize or tap Style');
          }
        }}
      />

      {/* Vector Sticker Studio Modal (70 curated stickers) */}
      <StickerLibraryModal
        visible={stickerModalOpen}
        onClose={() => setStickerModalOpen(false)}
        onSelectSticker={(payload, size) => {
          addStickerObject(payload, size);
          showToast(`Added ${payload.label}`);
        }}
      />

      {/* Insert & Edit Table Modals + Visual Image Crop Studio */}
      <InsertTableModal
        visible={insertTableOpen}
        onClose={() => setInsertTableOpen(false)}
        onInsert={(cfg) => {
          addTableObject(cfg);
          showToast('Table inserted — drag corners to resize or tap Edit Cells');
        }}
      />
      <EditTableModal
        visible={editingTableId !== null}
        pageId={selectedObject?.pageId ?? lassoSelection?.pageId ?? currentPage?.id ?? ''}
        tableObject={editingTableObj}
        onClose={() => setEditingTableId(null)}
        onUpdateCell={updateTableCell}
        onUpdateStructure={updateTableStructure}
        onDelete={deleteObject}
      />
      <ImageCropModal
        visible={croppingImageOpen}
        object={activeDirectObject?.obj ?? null}
        onClose={() => setCroppingImageOpen(false)}
        onApply={(crop, newAspectRatio) => {
          if (!activeDirectObject) return;
          const prevT = activeDirectObject.obj.transform;
          const nextHeight = Math.max(48, prevT.width / Math.max(newAspectRatio, 0.15));
          updateImagePayload(
            activeDirectObject.pageId,
            activeDirectObject.obj.id,
            { crop },
            { ...prevT, height: nextHeight },
          );
          showToast('Image cropped');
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
  },
  stackedHeader: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  stackedLeft: { flex: 0, minHeight: 44 },
  spread: { justifyContent: 'space-between' },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  quickBtnWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smartDarkBadgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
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
  statusText: { flexShrink: 1, fontSize: typography.size.caption, lineHeight: 15 },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewModePill: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  viewModePillText: {
    fontSize: 11,
    fontWeight: typography.weight.semibold,
  },
  undoGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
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
    top: spacing.sm,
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
    borderRadius: radii.md,
  },
  lassoBtn: {
    minWidth: touchTarget.minSize,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
  },
  lassoBtnText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  recolorStrip: {
    flexWrap: 'wrap',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.md,
  },
  recolorDot: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
  },
  hudRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  exitFocusPill: {
    position: 'absolute',
    right: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudPill: {
    minHeight: 44,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  zoomPill: {
    paddingHorizontal: spacing.sm,
    gap: spacing.xxs,
  },
  hudBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageCounterHit: {
    borderRadius: 12,
    paddingHorizontal: spacing.xs,
    minHeight: 44,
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
    maxWidth: '94%',
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    minHeight: touchTarget.minSize,
    zIndex: 25,
  },
  toastText: {
    flexShrink: 1,
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  scrollPagePill: {
    position: 'absolute',
    top: spacing.sm,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 22,
  },
});
