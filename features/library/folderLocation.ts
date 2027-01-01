import type { Folder } from '../../data/models/types';

// Only destinations reachable from All notes through live folders belong in the picker.
export function folderLocation(folders: Folder[], id: string | null) {
  const live = folders.filter((folder) => folder.deletedAt === null);
  const byId = new Map(live.map((folder) => [folder.id, folder]));
  const path: Folder[] = [];
  const seen = new Set<string>();
  let parent = id;
  while (parent !== null) {
    const folder = byId.get(parent);
    if (!folder || seen.has(parent)) return null;
    seen.add(parent);
    path.push(folder);
    parent = folder.parentId;
  }
  return { path: path.reverse(), children: live.filter((folder) => folder.parentId === id) };
}
