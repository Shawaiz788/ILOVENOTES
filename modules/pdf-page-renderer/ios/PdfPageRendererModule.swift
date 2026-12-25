import ExpoModulesCore
import Foundation
import PDFKit
import UIKit

enum PdfRendererError: Error, LocalizedError {
  case unableToOpenDocument
  case invalidPageIndex
  case unableToEncodePng

  var errorDescription: String? {
    switch self {
    case .unableToOpenDocument:
      return "Unable to open PDF document."
    case .invalidPageIndex:
      return "PDF page index is out of range."
    case .unableToEncodePng:
      return "Unable to encode rendered PDF page to PNG."
    }
  }
}

private func resolveFileURL(_ uri: String) -> URL {
  if uri.hasPrefix("file://") {
    if let parsed = URL(string: uri) {
      return parsed
    }
    let stripped = String(uri.dropFirst("file://".count))
    let decoded = stripped.removingPercentEncoding ?? stripped
    return URL(fileURLWithPath: decoded)
  }
  return URL(fileURLWithPath: uri)
}

private func effectivePageSize(for page: PDFPage) -> CGSize {
  let bounds = page.bounds(for: .mediaBox)
  let rot = ((page.rotation % 360) + 360) % 360
  if rot == 90 || rot == 270 {
    return CGSize(width: max(bounds.height, 1.0), height: max(bounds.width, 1.0))
  }
  return CGSize(width: max(bounds.width, 1.0), height: max(bounds.height, 1.0))
}

public final class PdfPageRendererModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfPageRenderer")

    // Files and iCloud can hand us a security-scoped URL outside the sandbox.
    // Coordinate the read while the grant is active, then use only our own copy.
    AsyncFunction("copyIncomingPdf") { (sourceUri: String, destinationUri: String) in
      guard let source = URL(string: sourceUri), source.isFileURL,
            source.pathExtension.lowercased() == "pdf",
            let destination = URL(string: destinationUri), destination.isFileURL else {
        throw PdfRendererError.unableToOpenDocument
      }
      let granted = source.startAccessingSecurityScopedResource()
      defer {
        if granted { source.stopAccessingSecurityScopedResource() }
      }

      var coordinationError: NSError?
      var copyError: Error?
      NSFileCoordinator().coordinate(readingItemAt: source, options: [], error: &coordinationError) { url in
        do {
          try FileManager.default.copyItem(at: url, to: destination)
        } catch {
          copyError = error
        }
      }
      if let error = coordinationError { throw error }
      if let error = copyError { throw error }
      guard let document = PDFDocument(url: destination), !document.isLocked, document.pageCount > 0 else {
        try? FileManager.default.removeItem(at: destination)
        throw PdfRendererError.unableToOpenDocument
      }
    }

    AsyncFunction("getPdfInfo") { (pdfUri: String) -> [String: Any] in
      let url = resolveFileURL(pdfUri)
      guard let doc = PDFDocument(url: url) else {
        throw PdfRendererError.unableToOpenDocument
      }

      var pages: [[String: Double]] = []
      pages.reserveCapacity(doc.pageCount)
      for idx in 0..<doc.pageCount {
        if let page = doc.page(at: idx) {
          let size = effectivePageSize(for: page)
          pages.append([
            "width": Double(size.width),
            "height": Double(size.height)
          ])
        } else {
          pages.append(["width": 595.0, "height": 842.0])
        }
      }

      return [
        "pageCount": doc.pageCount,
        "pages": pages
      ]
    }

    AsyncFunction("renderPage") { (pdfUri: String, pageIndex: Int, outputUri: String, maxDimension: Double) -> [String: Any] in
      let srcUrl = resolveFileURL(pdfUri)
      let outUrl = resolveFileURL(outputUri)

      guard let doc = PDFDocument(url: srcUrl) else {
        throw PdfRendererError.unableToOpenDocument
      }
      guard pageIndex >= 0, pageIndex < doc.pageCount, let page = doc.page(at: pageIndex) else {
        throw PdfRendererError.invalidPageIndex
      }

      let ptSize = effectivePageSize(for: page)
      let clampedMax = max(maxDimension, 512.0)
      let longestPt = max(ptSize.width, ptSize.height)
      let desiredLongest = min(longestPt * 2.2, clampedMax)
      let scale = desiredLongest / max(longestPt, 1.0)
      let targetW = max(1, Int(round(ptSize.width * scale)))
      let targetH = max(1, Int(round(ptSize.height * scale)))
      let targetSize = CGSize(width: targetW, height: targetH)

      let thumb = page.thumbnail(of: targetSize, for: .mediaBox)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1.0
      format.opaque = true

      let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
      let renderedImage = renderer.image { ctx in
        UIColor.white.setFill()
        ctx.fill(CGRect(origin: .zero, size: targetSize))
        thumb.draw(in: CGRect(origin: .zero, size: targetSize))
      }

      guard let pngData = renderedImage.pngData() else {
        throw PdfRendererError.unableToEncodePng
      }

      let parentDir = outUrl.deletingLastPathComponent()
      try FileManager.default.createDirectory(at: parentDir, withIntermediateDirectories: true)
      try pngData.write(to: outUrl, options: .atomic)

      return [
        "uri": outUrl.absoluteString,
        "width": Double(ptSize.width),
        "height": Double(ptSize.height)
      ]
    }
  }
}
