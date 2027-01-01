/**
 * Pure camera & multi-page viewport layout math for "I Love Notes".
 *
 * Coordinate convention:
 *   screenX = panX + worldX * (fitScale * zoom)
 *   screenY = panY + worldY * (fitScale * zoom)
 *
 * Keeping `panX / panY` as the exact screen-space origin of world `(0, 0)` eliminates
 * focal drift during pinch-to-zoom — the exact canvas point between the user's two
 * fingers stays locked underneath their fingers at every scale factor!
 */

import type { PageMetadata, ViewMode } from '../../data/models/types';

export interface PinchCameraInput {
  startZoom: number;
  startPanX: number;
  startPanY: number;
  startFocalX: number;
  startFocalY: number;
  currFocalX: number;
  currFocalY: number;
  pinchScale: number;
  /** Scale value captured at the exact frame pinch anchored (defaults to 1). */
  startScale?: number;
  fitScale: number;
  minZoom?: number;
  maxZoom?: number;
}

export interface CameraTransformResult {
  zoom: number;
  panX: number;
  panY: number;
}

export function computePinchCameraUpdate(input: PinchCameraInput): CameraTransformResult {
  'worklet';
  const minZ = input.minZoom ?? 0.5;
  const maxZ = input.maxZoom ?? 4.5;
  const effectiveScale = input.pinchScale / Math.max(input.startScale ?? 1, 0.0001);
  const nextZoom = Math.max(minZ, Math.min(maxZ, input.startZoom * effectiveScale));

  const startTotalScale = Math.max(input.fitScale * input.startZoom, 0.0001);
  const nextTotalScale = input.fitScale * nextZoom;

  // World-space coordinate directly underneath the fingers when pinch began
  const anchorWorldX = (input.startFocalX - input.startPanX) / startTotalScale;
  const anchorWorldY = (input.startFocalY - input.startPanY) / startTotalScale;

  // Pin that exact world point under the current live focal point (handles zoom + 2-finger pan together!)
  const nextPanX = input.currFocalX - anchorWorldX * nextTotalScale;
  const nextPanY = input.currFocalY - anchorWorldY * nextTotalScale;

  return {
    zoom: nextZoom,
    panX: nextPanX,
    panY: nextPanY,
  };
}

export interface PageWorldRect {
  pageId: string;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MultiPageWorldLayout {
  rects: PageWorldRect[];
  totalWidth: number;
  totalHeight: number;
}

// Multi-page strips need a stable scale. Changing it when crossing between
// different PDF sizes rescales the entire distance already scrolled.
export function pageFitScale(
  pages: PageMetadata[], index: number, mode: ViewMode,
  viewport: { width: number; height: number },
): number {
  const page = pages[mode === 'single' ? index : 0] ?? pages[0];
  if (!page || viewport.width <= 0 || viewport.height <= 0) return 1;
  const compact = viewport.width < 600;
  const width = Math.max(viewport.width - (compact ? 28 : 64), 120);
  const height = Math.max(viewport.height - (compact ? 32 : 40), 120);
  return Math.min(width / page.width, height / page.height);
}

export const PAGE_GAP = 28;

export function computeMultiPageLayout(
  pages: PageMetadata[],
  viewMode: ViewMode,
  activePageIndex: number,
): MultiPageWorldLayout {
  if (pages.length === 0) {
    return { rects: [], totalWidth: 0, totalHeight: 0 };
  }

  if (viewMode === 'single') {
    const active = pages[Math.min(Math.max(activePageIndex, 0), pages.length - 1)]!;
    return {
      rects: [
        {
          pageId: active.id,
          pageIndex: active.pageIndex,
          x: 0,
          y: 0,
          width: active.width,
          height: active.height,
        },
      ],
      totalWidth: active.width,
      totalHeight: active.height,
    };
  }

  const rects: PageWorldRect[] = [];
  if (viewMode === 'vertical') {
    const maxWidth = Math.max(...pages.map((p) => p.width));
    let cursorY = 0;
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]!;
      rects.push({
        pageId: p.id,
        pageIndex: i,
        x: (maxWidth - p.width) * 0.5,
        y: cursorY,
        width: p.width,
        height: p.height,
      });
      cursorY += p.height + PAGE_GAP;
    }
    return {
      rects,
      totalWidth: maxWidth,
      totalHeight: Math.max(0, cursorY - PAGE_GAP),
    };
  }

  // Horizontal layout
  const maxHeight = Math.max(...pages.map((p) => p.height));
  let cursorX = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    rects.push({
      pageId: p.id,
      pageIndex: i,
      x: cursorX,
      y: (maxHeight - p.height) * 0.5,
      width: p.width,
      height: p.height,
    });
    cursorX += p.width + PAGE_GAP;
  }
  return {
    rects,
    totalWidth: Math.max(0, cursorX - PAGE_GAP),
    totalHeight: maxHeight,
  };
}

export function findPageAtWorldPoint(
  worldX: number,
  worldY: number,
  rects: PageWorldRect[],
  tolerance = 24,
): { rect: PageWorldRect; localX: number; localY: number } | null {
  for (const r of rects) {
    if (
      worldX >= r.x - tolerance &&
      worldX <= r.x + r.width + tolerance &&
      worldY >= r.y - tolerance &&
      worldY <= r.y + r.height + tolerance
    ) {
      return {
        rect: r,
        localX: Math.max(0, Math.min(r.width, worldX - r.x)),
        localY: Math.max(0, Math.min(r.height, worldY - r.y)),
      };
    }
  }
  return null;
}

export interface CameraBoundsInput {
  verticalEndPadding?: number;
  pageWidth?: number;
  totalWidth: number;
  totalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  fitScale: number;
  zoom: number;
  viewMode: ViewMode;
}

export interface CameraBounds {
  minPanX: number;
  maxPanX: number;
  minPanY: number;
  maxPanY: number;
}

// Vertical layouts center each page inside the widest sheet in the notebook.
// Lock to that common center until the active sheet itself is wider than the screen.
export function pageHorizontalBounds(
  viewportWidth: number,
  layoutWidth: number,
  pageWidth: number,
  scale: number,
) {
  'worklet';
  const center = (viewportWidth - layoutWidth * scale) / 2;
  const travel = Math.max(0, (pageWidth * scale - viewportWidth) / 2);
  return { minPanX: center - travel, maxPanX: center + travel };
}

export function constrainPageX(
  x: number,
  viewportWidth: number,
  layoutWidth: number,
  pageWidth: number,
  scale: number,
  mode: ViewMode,
): number {
  'worklet';
  if (mode === 'horizontal') return x;
  // Keep the single-page mode's corner-centering space when magnified.
  if (mode === 'single' && pageWidth * scale > viewportWidth) return x;
  const { minPanX, maxPanX } = pageHorizontalBounds(viewportWidth, layoutWidth, pageWidth, scale);
  return Math.max(minPanX, Math.min(maxPanX, x));
}

/**
 * Computes safe pan clamping bounds for smooth inertial scrolling (`withDecay`)
 * so pages glide fluidly without ever flying off-screen.
 */
export function computeCameraBounds(input: CameraBoundsInput): CameraBounds {
  'worklet';
  const totalScale = Math.max(input.fitScale * input.zoom, 0.001);
  const contentW = input.totalWidth * totalScale;
  const contentH = input.totalHeight * totalScale;
  const isZoomedIn = input.zoom > 1.08;
  const padX = isZoomedIn
    ? Math.max(64, input.viewportWidth * 0.52)
    : Math.max(48, input.viewportWidth * 0.25);
  const padY = isZoomedIn
    ? Math.max(96, input.viewportHeight * 0.48)
    : Math.max(96, input.viewportHeight * 0.28);

  let minPanX: number;
  let maxPanX: number;
  const pageWidth = input.pageWidth ?? input.totalWidth;
  if (input.viewMode === 'vertical' ||
      (input.viewMode === 'single' && pageWidth * totalScale <= input.viewportWidth)) {
    ({ minPanX, maxPanX } = pageHorizontalBounds(
      input.viewportWidth, input.totalWidth, pageWidth, totalScale,
    ));
  } else {
    minPanX = Math.min(padX, input.viewportWidth - contentW - padX);
    maxPanX = Math.max(padX, input.viewportWidth - contentW - padX);
  }

  let minPanY: number;
  let maxPanY: number;
  if (!isZoomedIn && contentH <= input.viewportHeight - 40 && input.viewMode === 'horizontal') {
    const centeredY = (input.viewportHeight - contentH) * 0.5;
    minPanY = centeredY - Math.max(64, input.viewportHeight * 0.2);
    maxPanY = centeredY + Math.max(64, input.viewportHeight * 0.2);
  } else {
    const endPad = input.viewMode === 'vertical' ? Math.max(padY, input.verticalEndPadding ?? 0) : padY;
    minPanY = Math.min(padY, input.viewportHeight - contentH - endPad);
    maxPanY = Math.max(padY, input.viewportHeight - contentH - padY);
  }

  return { minPanX, maxPanX, minPanY, maxPanY };
}

export interface ClampedPanResult {
  panX: number;
  panY: number;
  wasClamped: boolean;
}

/**
 * Pure worklet helper to gently clamp a camera pan position into safe bounds
 * after pinch-to-zoom ends so the page never strands off-screen.
 */
export function clampPanToBounds(
  panX: number,
  panY: number,
  bounds: CameraBounds,
): ClampedPanResult {
  'worklet';
  const clampedX = Math.max(bounds.minPanX, Math.min(bounds.maxPanX, panX));
  const clampedY = Math.max(bounds.minPanY, Math.min(bounds.maxPanY, panY));
  return {
    panX: clampedX,
    panY: clampedY,
    wasClamped: Math.abs(clampedX - panX) > 0.5 || Math.abs(clampedY - panY) > 0.5,
  };
}

export interface PullAddPageInput {
  viewMode: ViewMode;
  pageCount: number;
  wasPinch: boolean;
  dragDeltaX: number;
  dragDeltaY: number;
  viewport: { width: number; height: number };
  layout: { totalWidth: number; totalHeight: number };
  panX: number;
  panY: number;
  scale: number;
}

// The selected page follows the viewport center and can lag behind a drag.
// Measure the actual end of the notebook in screen points at every zoom.
// Native one- and two-finger pans call this synchronously on the UI thread.
export function shouldTriggerPullAddPage(input: PullAddPageInput): boolean {
  'worklet';
  if (input.viewMode === 'single' || input.pageCount <= 0 || input.wasPinch) return false;
  const vertical = input.viewMode === 'vertical';
  const along = vertical ? input.dragDeltaY : input.dragDeltaX;
  const across = vertical ? input.dragDeltaX : input.dragDeltaY;
  const { viewport, layout, scale, panX, panY } = input;
  const beyond = vertical
    ? viewport.height - 96 - (panY + layout.totalHeight * scale)
    : viewport.width - 64 - (panX + layout.totalWidth * scale);
  return along <= -80 && -along > Math.abs(across) && beyond >= 48;
}
