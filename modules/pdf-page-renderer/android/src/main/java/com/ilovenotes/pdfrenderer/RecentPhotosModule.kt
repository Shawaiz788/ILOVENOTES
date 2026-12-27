package com.ilovenotes.pdfrenderer

import android.content.ContentUris
import android.net.Uri
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class RecentPhotosModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RecentPhotos")

    AsyncFunction("list") {
      val resolver = requireNotNull(appContext.reactContext).contentResolver
      val collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
      val items = mutableListOf<Map<String, String>>()
      resolver.query(collection, arrayOf(MediaStore.Images.Media._ID), null, null,
        MediaStore.Images.Media.DATE_ADDED + " DESC, _id DESC")?.use { cursor ->
        while (items.size < 12 && cursor.moveToNext()) {
          val id = cursor.getLong(0)
          items.add(mapOf("id" to id.toString(), "uri" to ContentUris.withAppendedId(collection, id).toString()))
        }
      }
      items
    }

    AsyncFunction("select") { id: String ->
      val context = requireNotNull(appContext.reactContext)
      val resolver = context.contentResolver
      val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id.toLong())
      val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(resolver.getType(uri)) ?: "jpg"
      val file = File.createTempFile("note-photo", "." + ext, context.cacheDir)
      requireNotNull(resolver.openInputStream(uri)).use { input ->
        file.outputStream().use { output -> input.copyTo(output) }
      }
      Uri.fromFile(file).toString()
    }
  }
}
