package com.ilovenotes.pdfrenderer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class PdfPageRendererModule : Module() {
  private fun resolveFile(uriString: String): File {
    val parsed = Uri.parse(uriString)
    val path = parsed.path ?: uriString.removePrefix("file://")
    return File(path)
  }

  override fun definition() = ModuleDefinition {
    Name("PdfPageRenderer")

    AsyncFunction("getPdfInfo") { pdfUri: String ->
      val srcFile = resolveFile(pdfUri)
      val pfd = ParcelFileDescriptor.open(srcFile, ParcelFileDescriptor.MODE_READ_ONLY)
      pfd.use { descriptor ->
        val renderer = PdfRenderer(descriptor)
        renderer.use { pdf ->
          val count = pdf.pageCount
          val pages = ArrayList<Map<String, Double>>(count)
          for (i in 0 until count) {
            pdf.openPage(i).use { page ->
              pages.add(
                mapOf(
                  "width" to max(page.width.toDouble(), 1.0),
                  "height" to max(page.height.toDouble(), 1.0)
                )
              )
            }
          }
          mapOf(
            "pageCount" to count,
            "pages" to pages
          )
        }
      }
    }

    AsyncFunction("renderPage") { pdfUri: String, pageIndex: Int, outputUri: String, maxDimension: Double ->
      val srcFile = resolveFile(pdfUri)
      val outFile = resolveFile(outputUri)
      outFile.parentFile?.mkdirs()

      val pfd = ParcelFileDescriptor.open(srcFile, ParcelFileDescriptor.MODE_READ_ONLY)
      pfd.use { descriptor ->
        val renderer = PdfRenderer(descriptor)
        renderer.use { pdf ->
          if (pageIndex < 0 || pageIndex >= pdf.pageCount) {
            throw IllegalArgumentException("PDF page index out of bounds: $pageIndex")
          }
          pdf.openPage(pageIndex).use { page ->
            val ptW = max(page.width.toDouble(), 1.0)
            val ptH = max(page.height.toDouble(), 1.0)
            val clampedMax = max(maxDimension, 512.0)
            val longestPt = max(ptW, ptH)
            val desiredLongest = min(longestPt * 2.2, clampedMax)
            val scale = desiredLongest / max(longestPt, 1.0)
            val targetW = max(1, (ptW * scale).roundToInt())
            val targetH = max(1, (ptH * scale).roundToInt())

            val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
            try {
              val canvas = Canvas(bitmap)
              canvas.drawColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              FileOutputStream(outFile).use { stream ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
              }
            } finally {
              bitmap.recycle()
            }

            mapOf(
              "uri" to Uri.fromFile(outFile).toString(),
              "width" to ptW,
              "height" to ptH
            )
          }
        }
      }
    }
  }
}
