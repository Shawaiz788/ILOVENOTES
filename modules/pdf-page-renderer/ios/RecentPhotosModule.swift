import ExpoModulesCore
import Photos
import UIKit

public final class RecentPhotosModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RecentPhotos")

    AsyncFunction("list") { () -> [[String: String]] in
      let options = PHFetchOptions()
      options.fetchLimit = 12
      options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
      let assets = PHAsset.fetchAssets(with: .image, options: options)
      let request = PHImageRequestOptions()
      request.isSynchronous = true
      request.deliveryMode = .fastFormat
      request.resizeMode = .fast
      // Only local thumbnails. Fetch a cloud original only on explicit selection.
      var items = [[String: String]]()
      assets.enumerateObjects { asset, _, _ in
        PHImageManager.default().requestImage(for: asset,
          targetSize: CGSize(width: 180, height: 180), contentMode: .aspectFill,
          options: request) { image, _ in
          if let data = image?.jpegData(compressionQuality: 0.8) {
            items.append(["id": asset.localIdentifier,
              "uri": "data:image/jpeg;base64," + data.base64EncodedString()])
          }
        }
      }
      return items
    }

    AsyncFunction("select") { (id: String) -> String in
      guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject else {
        throw CocoaError(.fileReadNoSuchFile)
      }
      let request = PHImageRequestOptions()
      request.isSynchronous = true
      request.isNetworkAccessAllowed = true
      request.deliveryMode = .highQualityFormat
      var result: UIImage?
      PHImageManager.default().requestImage(for: asset, targetSize: PHImageManagerMaximumSize,
        contentMode: .aspectFit, options: request) { image, _ in result = image }
      guard let data = result?.jpegData(compressionQuality: 0.9) else {
        throw CocoaError(.fileReadCorruptFile)
      }
      let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
      try data.write(to: file, options: .atomic)
      return file.absoluteString
    }
  }
}
