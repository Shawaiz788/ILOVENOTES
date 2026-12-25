/**
 * Safe TypeScript wrapper for the local native `PdfPageRenderer` Expo module.
 * Uses `requireOptionalNativeModule` so Jest and Web builds never throw.
 */

import { requireOptionalNativeModule } from 'expo-modules-core';

export interface PdfPageDimensions {
  width: number;
  height: number;
}

export interface PdfDocumentInfo {
  pageCount: number;
  pages: PdfPageDimensions[];
}

export interface RenderedPdfPageResult {
  uri: string;
  width: number;
  height: number;
}

interface PdfPageRendererNative {
  copyIncomingPdf?(sourceUri: string, destinationUri: string): Promise<void>;
  getPdfInfo(pdfUri: string): Promise<PdfDocumentInfo>;
  renderPage(
    pdfUri: string,
    pageIndex: number,
    outputUri: string,
    maxDimension: number,
  ): Promise<RenderedPdfPageResult>;
}

let cachedModule: PdfPageRendererNative | null | undefined;

function getNativeModule(): PdfPageRendererNative | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    cachedModule = requireOptionalNativeModule<PdfPageRendererNative>('PdfPageRenderer');
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

export function isNativePdfRendererAvailable(): boolean {
  return getNativeModule() !== null;
}

export async function copyIncomingPdf(sourceUri: string, destinationUri: string): Promise<void> {
  const mod = getNativeModule();
  if (!mod?.copyIncomingPdf) throw new Error('Install the latest iOS build to open PDFs.');
  await mod.copyIncomingPdf(sourceUri, destinationUri);
}

export async function getPdfInfo(pdfUri: string): Promise<PdfDocumentInfo | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  return mod.getPdfInfo(pdfUri);
}

export async function renderPdfPageToPng(
  pdfUri: string,
  pageIndex: number,
  outputUri: string,
  maxDimension = 2048,
): Promise<RenderedPdfPageResult | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  return mod.renderPage(pdfUri, pageIndex, outputUri, maxDimension);
}
