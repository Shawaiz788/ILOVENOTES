import { File } from 'expo-file-system';
import { PDFDocument } from 'pdf-lib';
import { getPdfInfo, type PdfPageDimensions } from '../../modules/pdf-page-renderer';

export async function inspectPdfPages(pdfUri: string): Promise<PdfPageDimensions[]> {
  // 1. Prefer native PDFKit / PdfRenderer (handles rotated & encrypted PDFs accurately)
  try {
    const info = await getPdfInfo(pdfUri);
    if (info && info.pages.length > 0) {
      return info.pages;
    }
  } catch {
    // Fall back to pdf-lib inspection
  }

  // Fall back to pdf-lib if the native module is unavailable.
  try {
    const file = new File(pdfUri);
    if (file.exists) {
      const bytes = await file.bytes();
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();
      const dims: PdfPageDimensions[] = [];
      for (let i = 0; i < count; i++) {
        const p = doc.getPage(i);
        const { width, height } = p.getSize();
        dims.push({ width: Math.max(width, 200), height: Math.max(height, 200) });
      }
      if (dims.length > 0) return dims;
    }
  } catch {
    // Fallback to single A4 placeholder page
  }

  return [{ width: 595, height: 842 }];
}
