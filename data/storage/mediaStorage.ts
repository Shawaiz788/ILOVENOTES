/**
 * Persistent media storage for images inserted onto notebook pages.
 * Copies picked images from temporary OS picker caches into permanent app
 * document storage so images never disappear after cache eviction.
 */

import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { createId } from '../models/id';
import { isExistingNonEmptyFile, resolveManagedMediaUri } from './mediaPaths';

const ROOT_FOLDER = 'ilovenotes';
const MEDIA_FOLDER = 'media';

function getMediaDirectory(): Directory {
  const dir = new Directory(Paths.document, ROOT_FOLDER, MEDIA_FOLDER);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export async function persistPickedImage(sourceUri: string): Promise<string> {
  if (Platform.OS === 'web') {
    return sourceUri;
  }

  try {
    const extMatch = sourceUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    const ext = extMatch?.[1]?.toLowerCase() ?? 'jpg';
    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext) ? ext : 'jpg';
    const mediaDir = getMediaDirectory();
    const srcFile = new File(sourceUri);
    const destFile = new File(mediaDir, `${createId('img')}.${safeExt}`);

    try {
      if (srcFile.exists) {
        await srcFile.copy(destFile, { overwrite: true });
      }
    } catch {
      // Fall through to byte-copy fallback (e.g. Android SAF content:// URIs)
    }

    if (!isExistingNonEmptyFile(destFile.uri)) {
      try {
        const bytes = await srcFile.bytes();
        if (bytes.byteLength > 0) {
          await destFile.write(bytes);
        }
      } catch {
        // Fall through below
      }
    }

    if (isExistingNonEmptyFile(destFile.uri)) {
      return resolveManagedMediaUri(destFile.uri) ?? destFile.uri;
    }
    return resolveManagedMediaUri(sourceUri) ?? sourceUri;
  } catch {
    return resolveManagedMediaUri(sourceUri) ?? sourceUri;
  }
}
