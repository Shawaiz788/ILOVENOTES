/**
 * Central responsive / adaptive layout hook for "I Love Notes".
 * Built strictly on useWindowDimensions (never Platform.isPad alone) so it
 * re-evaluates live on rotation, Split View / Slide Over, foldable posture
 * changes, and Android multi-window resizing.
 */

import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { spacing } from '../theme/tokens';

export type Breakpoint = 'compact' | 'medium' | 'expanded';
export type Orientation = 'portrait' | 'landscape';

export interface LayoutInfo {
  width: number;
  height: number;
  breakpoint: Breakpoint;
  orientation: Orientation;
  isCompact: boolean;
  isMedium: boolean;
  isExpanded: boolean;
  isLandscape: boolean;
  /** True when vertical height is constrained (e.g., phone landscape or split-screen top/bottom) */
  isCompactHeight: boolean;
  /** Heuristic for tall narrow split-view / slide-over window on tablets */
  isSplitView: boolean;
  /** Dynamic library grid columns: 2 on phones, 3–6 on tablets */
  libraryColumns: number;
  /** Persistent sidebar on expanded screens (>840dp); collapsible drawer on compact/medium */
  showPersistentSidebar: boolean;
  sidebarWidth: number;
  /** Editor layout decisions */
  editorToolbarMode: 'bottom' | 'floating-top';
  showThumbnailSidePanel: boolean;
  thumbnailPanelWidth: number;
  /** Consistent page margins scaled to viewport class */
  screenPadding: number;
  gridGap: number;
  /** Caps prose / empty-state width for comfortable reading */
  maxReadableWidth: number;
}

export const BREAKPOINTS = {
  compactMax: 600,
  mediumMax: 840,
} as const;

/**
 * Pure deterministic layout calculator — exported for unit testing across all
 * device classes (small phone 360dp, large phone 430dp, iPad mini, iPad Pro 13",
 * Android tablet, landscape, and Split View).
 */
export function computeLayout(width: number, height: number): LayoutInfo {
  const safeW = Math.max(width, 320);
  const safeH = Math.max(height, 320);
  const orientation: Orientation = safeW > safeH ? 'landscape' : 'portrait';
  const isLandscape = orientation === 'landscape';

  let breakpoint: Breakpoint;
  if (safeW < BREAKPOINTS.compactMax) {
    breakpoint = 'compact';
  } else if (safeW <= BREAKPOINTS.mediumMax) {
    breakpoint = 'medium';
  } else {
    breakpoint = 'expanded';
  }

  const isCompact = breakpoint === 'compact';
  const isMedium = breakpoint === 'medium';
  const isExpanded = breakpoint === 'expanded';
  const isCompactHeight = safeH < 520;
  // iPad Split View / Slide Over often yields compact width (320-500) with tall tablet height (>900)
  const isSplitView = isCompact && safeH >= 900;

  const showPersistentSidebar = isExpanded;
  const sidebarWidth = isExpanded ? (safeW >= 1200 ? 280 : 256) : Math.min(300, Math.round(safeW * 0.82));

  // Effective content width for library grid column calculation
  const contentWidth = showPersistentSidebar ? safeW - sidebarWidth : safeW;

  let libraryColumns: number;
  if (isCompact) {
    libraryColumns = isLandscape && contentWidth >= 520 ? 3 : 2;
  } else if (isMedium) {
    libraryColumns = contentWidth >= 700 ? 4 : 3;
  } else {
    if (contentWidth >= 1120) {
      libraryColumns = 6;
    } else if (contentWidth >= 900) {
      libraryColumns = 5;
    } else if (contentWidth >= 680) {
      libraryColumns = 4;
    } else {
      libraryColumns = 3;
    }
  }

  const editorToolbarMode: 'bottom' | 'floating-top' = isCompact ? 'bottom' : 'floating-top';
  const showThumbnailSidePanel = !isCompact;
  const thumbnailPanelWidth = isExpanded ? 224 : 188;

  const screenPadding = isCompact ? spacing.md : isMedium ? spacing.lg : spacing.xl;
  const gridGap = isCompact ? spacing.md : spacing.lg;

  return {
    width: safeW,
    height: safeH,
    breakpoint,
    orientation,
    isCompact,
    isMedium,
    isExpanded,
    isLandscape,
    isCompactHeight,
    isSplitView,
    libraryColumns,
    showPersistentSidebar,
    sidebarWidth,
    editorToolbarMode,
    showThumbnailSidePanel,
    thumbnailPanelWidth,
    screenPadding,
    gridGap,
    maxReadableWidth: 600,
  };
}

export function useLayout(): LayoutInfo {
  const { width, height } = useWindowDimensions();
  return useMemo(() => computeLayout(width, height), [width, height]);
}
