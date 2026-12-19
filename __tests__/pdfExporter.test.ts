import { PDFDocument } from 'pdf-lib';
import { buildNotebookPdfBytes, parseHexToPdfRgb } from '../features/pdf/pdfExporter';
import { buildWelcomeStrokes } from '../data/storage/seedTutorial';
import type { PageContent, PageMetadata } from '../data/models/types';

jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { cache: {}, document: {} },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

describe('Vector PDF Exporter (pdf-lib)', () => {
  test('parses 3-digit and 6-digit hex colors accurately', () => {
    const white = parseHexToPdfRgb('#FFF');
    expect(white.red).toBeCloseTo(1);
    expect(white.green).toBeCloseTo(1);
    expect(white.blue).toBeCloseTo(1);

    const rose = parseHexToPdfRgb('#E2556E');
    expect(rose.red).toBeCloseTo(226 / 255, 3);
    expect(rose.green).toBeCloseTo(85 / 255, 3);
    expect(rose.blue).toBeCloseTo(110 / 255, 3);
  });

  test('generates a valid multi-page vector PDF with templates and strokes', async () => {
    const pages: PageMetadata[] = [
      {
        id: 'p1',
        notebookId: 'nb1',
        pageIndex: 0,
        templateId: 'lined',
        paperSize: 'a4',
        width: 595,
        height: 842,
        background: 'cream',
        rotation: 0,
        lineSpacing: 28,
        strokeCount: 3,
        dataPath: 'p1.ilnp',
        thumbnailPath: null,
        updatedAt: Date.now(),
      },
      {
        id: 'p2',
        notebookId: 'nb1',
        pageIndex: 1,
        templateId: 'cornell',
        paperSize: 'letter',
        width: 612,
        height: 792,
        background: 'dark',
        rotation: 90,
        lineSpacing: 28,
        strokeCount: 0,
        dataPath: 'p2.ilnp',
        thumbnailPath: null,
        updatedAt: Date.now(),
      },
    ];

    const contents: Record<string, PageContent> = {
      p1: {
        version: 1,
        pageId: 'p1',
        strokes: buildWelcomeStrokes(),
        objects: [],
        updatedAt: Date.now(),
      },
      p2: {
        version: 1,
        pageId: 'p2',
        strokes: [],
        objects: [],
        updatedAt: Date.now(),
      },
    };

    const pdfBytes = await buildNotebookPdfBytes(
      { title: 'Phase 1 Test Notebook' },
      pages,
      contents,
    );

    expect(pdfBytes.byteLength).toBeGreaterThan(1000);
    const header = String.fromCharCode(...pdfBytes.slice(0, 5));
    expect(header).toBe('%PDF-');

    // Re-parse with pdf-lib to verify structural validity, page count, dimensions & rotation
    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBe(2);
    expect(parsed.getTitle()).toBe('Phase 1 Test Notebook');

    const p1 = parsed.getPage(0);
    expect(p1.getWidth()).toBeCloseTo(595, 0);
    expect(p1.getHeight()).toBeCloseTo(842, 0);

    const p2 = parsed.getPage(1);
    expect(p2.getWidth()).toBeCloseTo(612, 0);
    expect(p2.getHeight()).toBeCloseTo(792, 0);
    expect(p2.getRotation().angle).toBe(90);
  });
});
