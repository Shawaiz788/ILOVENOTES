import { degrees, PDFDocument, rgb } from 'pdf-lib';
import type { CanvasObject, StickerCategoryId } from '../data/models/types';
import {
  buildVectorTextSvgPath,
  getStickerById,
  getStickersByCategory,
  searchStickers,
  STICKER_CATALOG,
  STICKER_CATEGORIES,
  transformSvgPath,
} from '../engine/ink/stickers';
import { drawStickerOnPdfPage } from '../features/pdf/stickerPdfDrawer';

describe('Sticker Library Catalog & Vector Geometry', () => {
  test('provides 60+ unique stickers across all 7 curated categories with valid metadata', () => {
    expect(STICKER_CATEGORIES).toHaveLength(7);
    expect(STICKER_CATALOG.length).toBeGreaterThanOrEqual(60);

    const expectedCategories: StickerCategoryId[] = [
      'washi',
      'study',
      'sticky',
      'planner',
      'arrows',
      'cute',
      'badges',
    ];
    expect(STICKER_CATEGORIES.map((c) => c.id)).toEqual(expectedCategories);

    const seenIds = new Set<string>();
    for (const cat of expectedCategories) {
      const items = getStickersByCategory(cat);
      expect(items.length).toBeGreaterThanOrEqual(8);
    }

    for (const sticker of STICKER_CATALOG) {
      expect(seenIds.has(sticker.id)).toBe(false);
      seenIds.add(sticker.id);
      expect(getStickerById(sticker.id)).toBe(sticker);
      expect(sticker.label.trim().length).toBeGreaterThan(0);
      expect(sticker.viewBox.width).toBeGreaterThan(0);
      expect(sticker.viewBox.height).toBeGreaterThan(0);
      expect(sticker.defaultWidth).toBeGreaterThan(0);
      expect(sticker.defaultHeight).toBeGreaterThan(0);
      expect(sticker.tags.length).toBeGreaterThanOrEqual(3);
      expect(sticker.primitives.length).toBeGreaterThan(0);

      for (const prim of sticker.primitives) {
        if (prim.type === 'path') {
          expect(prim.d).not.toContain('NaN');
          expect(prim.d.trim().startsWith('M')).toBe(true);
        }
        if (prim.type === 'text') {
          const textPath = buildVectorTextSvgPath(
            prim.text,
            prim.x,
            prim.y,
            prim.fontSize,
            prim.align,
            prim.letterSpacing,
          );
          expect(textPath.length).toBeGreaterThan(4);
          expect(textPath).not.toContain('NaN');
        }
      }
    }
  });

  test('searches stickers by label, tag, and category accurately', () => {
    const washiPolka = searchStickers('polka', 'washi');
    expect(washiPolka.map((s) => s.id)).toContain('washi_polka_dots');

    const examHits = searchStickers('exam');
    expect(examHits.some((s) => s.id === 'study_exam_prep')).toBe(true);

    const heartCute = searchStickers('heart', 'cute');
    expect(heartCute.some((s) => s.id === 'cute_iln_heart')).toBe(true);

    expect(searchStickers('zzznonexistent')).toEqual([]);
  });

  test('transforms SVG paths with flip and scaling accurately without NaN', () => {
    const original = 'M 10 20 L 30 40 Q 50 10 70 40 C 80 50 90 10 100 20 Z';
    const transformed = transformSvgPath(original, (x, y) => ({ x: 100 - x, y: y * 2 }));
    expect(transformed).toBe('M 90 40 L 70 80 Q 50 20 30 80 C 20 100 10 20 0 40 Z');
  });
});

describe('Sticker Vector PDF Drawer (pdf-lib)', () => {
  test('draws every sticker in the catalog (plus rotated/flipped/translucent/tinted variants) onto a valid PDF', async () => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595, 842]);
    const pageHeight = page.getHeight();

    STICKER_CATALOG.forEach((sticker, index) => {
      const col = index % 5;
      const row = Math.floor(index / 5);
      const obj: CanvasObject = {
        id: `obj_stk_${index}`,
        type: 'sticker',
        transform: {
          x: 24 + col * 110,
          y: 24 + (row % 10) * 76,
          width: sticker.defaultWidth * 0.5,
          height: sticker.defaultHeight * 0.5,
          rotation: index % 3 === 0 ? 15 : index % 3 === 1 ? -10 : 0,
        },
        payload: {
          stickerId: sticker.id,
          categoryId: sticker.categoryId,
          label: sticker.label,
          opacity: index % 4 === 0 ? 0.75 : 1,
          flipX: index % 2 === 1,
          tintColor: index % 7 === 0 ? '#3B6CC9' : null,
        },
      };
      drawStickerOnPdfPage(page, obj, pageHeight, rgb, degrees);
    });

    // Gracefully ignores non-sticker or unknown sticker objects
    drawStickerOnPdfPage(
      page,
      {
        id: 'obj_unknown',
        type: 'sticker',
        transform: { x: 10, y: 10, width: 50, height: 50, rotation: 0 },
        payload: { stickerId: 'does_not_exist', categoryId: 'cute', label: 'Ghost' },
      },
      pageHeight,
      rgb,
      degrees,
    );

    const bytes = await pdfDoc.save();
    expect(bytes.byteLength).toBeGreaterThan(5000);
    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.getPageCount()).toBe(1);
  });
});
