/**
 * Canonical domain models for "I Love Notes".
 * Designed for Phase 1 MVP while remaining forward-compatible with Phases 2–5
 * (lasso objects, PDF pages, audio sync, handwriting OCR, cloud sync, locks).
 */

export type ToolType =
  | 'fountain'
  | 'ballpoint'
  | 'brush'
  | 'pencil'
  | 'highlighter'
  | 'eraser_stroke'
  | 'eraser_pixel'
  | 'lasso'
  | 'laser'
  | 'pan';

export type PenToolType = 'fountain' | 'ballpoint' | 'brush' | 'pencil' | 'highlighter';

export type InkEffectId =
  | 'solid'
  | 'dotted'
  | 'dashed'
  | 'rainbow'
  | 'neon'
  | 'glitter'
  | 'shadow'
  | 'outline'
  | 'gradient';

export type PaperSizeId = 'a4' | 'a5' | 'letter';

export type PaperTemplateId = 'blank' | 'lined' | 'grid' | 'dotted' | 'cornell' | 'todo';

export type PaperBackgroundId = 'white' | 'cream' | 'dark';

export type CoverStyleId =
  | 'rose_quartz'
  | 'sage_botanical'
  | 'midnight_ink'
  | 'terracotta_clay'
  | 'lavender_mist'
  | 'honey_linen'
  | 'classic_kraft'
  | 'deep_slate';

export type BlendModeType = 'srcOver' | 'multiply';

export type ViewMode = 'vertical' | 'horizontal' | 'single';

export type SortField = 'updatedAt' | 'createdAt' | 'title';
export type SortDirection = 'asc' | 'desc';

export interface StrokePoint {
  /** Page-space X coordinate (in PDF points, e.g., 0..595 for A4) */
  x: number;
  /** Page-space Y coordinate (in PDF points, e.g., 0..842 for A4) */
  y: number;
  /** Normalized pressure 0..1 (simulated from velocity on touch devices) */
  pressure: number;
  /** Stylus tilt angle in radians (0 when unavailable) */
  tilt: number;
  /** Timestamp offset in ms relative to stroke start */
  t: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Stroke {
  id: string;
  tool: PenToolType;
  color: string;
  /** Base stroke width in page points */
  width: number;
  /** Opacity 0..1 */
  opacity: number;
  blendMode: BlendModeType;
  points: StrokePoint[];
  /** Cached page-space bounding box for O(1) spatial culling & eraser hit tests */
  bbox: BoundingBox;
  /** Creation epoch ms (used for Phase 4 audio-stroke sync) */
  createdAt: number;
  /** Optional straight-line snap flag (e.g. highlighter straight assist) */
  isStraight?: boolean;
  /** True when drawn with stabilizer off (0%) — renders exact raw polyline without B-spline smoothing */
  raw?: boolean;
  /** Missing on older strokes, which keep their original pen geometry. */
  nibVersion?: 2;
  /** Optional creative ink effect (Goodnotes 6 Dotted/Dashed + CollaNote Rainbow/Neon/Glitter/Shadow/Outline/Gradient) */
  inkEffect?: InkEffectId;
}

/**
 * Forward-compatible canvas object placeholder for Phase 2+
 * (text boxes, images, stickers, shapes, hyperlinks).
 */
export type CanvasObjectType = 'text' | 'image' | 'sticker' | 'shape' | 'link' | 'table';

export interface ImageCropRect {
  /** Normalized crop coordinates in 0..1 space */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageObjectPayload {
  uri: string;
  aspectRatio: number;
  caption?: string;
  crop?: ImageCropRect;
  rotation?: 0 | 90 | 180 | 270;
}

export interface TableObjectPayload {
  rows: number;
  cols: number;
  headerRow: boolean;
  borderColor: string;
  headerFill: string;
  cells: string[][];
}

export type ShapeKind =
  | 'rectangle'
  | 'square'
  | 'rounded_rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'heart'
  | 'line'
  | 'arrow';

export type StrokeStyleKind = 'solid' | 'dashed' | 'dotted';

export interface ShapeObjectPayload {
  kind: ShapeKind;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyleKind;
  fillColor: string | null;
  fillOpacity: number;
  cornerRadius?: number;
}

export type StickerCategoryId =
  | 'washi'
  | 'study'
  | 'sticky'
  | 'planner'
  | 'arrows'
  | 'cute'
  | 'badges';

export interface StickerObjectPayload {
  stickerId: string;
  categoryId: StickerCategoryId;
  label: string;
  opacity?: number;
  flipX?: boolean;
  tintColor?: string | null;
}

export type FavoriteDockPosition =
  | 'top-left'
  | 'top-right'
  | 'mid-left'
  | 'mid-right'
  | 'bottom-left'
  | 'bottom-right';

export interface CanvasObject {
  id: string;
  type: CanvasObjectType;
  transform: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
  };
  payload: Record<string, unknown>;
}

export interface NotebookLockInfo {
  isLocked: boolean;
  requiresBiometric?: boolean;
  salt?: string;
  passwordHash?: string;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Notebook {
  id: string;
  title: string;
  coverId: CoverStyleId;
  folderId: string | null;
  paperSize: PaperSizeId;
  defaultTemplateId: PaperTemplateId;
  defaultPaperBackground: PaperBackgroundId;
  isFavorite: boolean;
  tags: string[];
  lockInfo: NotebookLockInfo | null;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  deletedAt: number | null;
  /** Derived count populated by queries */
  pageCount?: number;
}

export interface PageMetadata {
  id: string;
  notebookId: string;
  pageIndex: number;
  templateId: PaperTemplateId;
  paperSize: PaperSizeId;
  /** Page width in points (PDF point space: 72pt = 1 inch) */
  width: number;
  /** Page height in points */
  height: number;
  background: PaperBackgroundId;
  /** Clockwise rotation in degrees (0 | 90 | 180 | 270) */
  rotation: 0 | 90 | 180 | 270;
  /** Line/grid spacing in page points */
  lineSpacing: number;
  strokeCount: number;
  dataPath: string;
  thumbnailPath: string | null;
  /** Optional imported PDF page link (original vector PDF + page index + cached PNG preview) */
  pdfSourcePath?: string | null;
  pdfPageIndex?: number | null;
  pdfImagePath?: string | null;
  updatedAt: number;
}

export interface PageContent {
  version: 1;
  pageId: string;
  strokes: Stroke[];
  objects: CanvasObject[];
  updatedAt: number;
}

export interface FavoritePenPreset {
  id: string;
  label: string;
  tool: PenToolType;
  color: string;
  width: number;
  inkEffect?: InkEffectId;
}

export interface PaperSizeSpec {
  id: PaperSizeId;
  label: string;
  /** Width in PDF points (72 DPI) */
  width: number;
  /** Height in PDF points (72 DPI) */
  height: number;
  description: string;
}

export const PAPER_SIZES: Record<PaperSizeId, PaperSizeSpec> = {
  a4: {
    id: 'a4',
    label: 'A4',
    width: 595,
    height: 842,
    description: '210 × 297 mm',
  },
  a5: {
    id: 'a5',
    label: 'A5',
    width: 420,
    height: 595,
    description: '148 × 210 mm',
  },
  letter: {
    id: 'letter',
    label: 'US Letter',
    width: 612,
    height: 792,
    description: '8.5 × 11 in',
  },
};

export const PAPER_TEMPLATES: { id: PaperTemplateId; label: string }[] = [
  { id: 'lined', label: 'Lined' },
  { id: 'grid', label: 'Grid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'cornell', label: 'Cornell' },
  { id: 'todo', label: 'To-Do' },
  { id: 'blank', label: 'Blank' },
];
