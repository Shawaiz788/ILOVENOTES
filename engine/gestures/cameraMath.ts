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
  const nextZoom = Math.max(minZ, Math.min(maxZ, input.startZoom * input.pinchScale));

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
