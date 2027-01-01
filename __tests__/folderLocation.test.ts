import { folderLocation } from '../features/library/folderLocation';
import type { Folder } from '../data/models/types';

function folder(
  id: string,
  parentId: string | null = null,
  deletedAt: number | null = null,
): Folder {
  return { id, parentId, name: id, color: 'blue', createdAt: 1, updatedAt: 1, deletedAt };
}
const root = folder('Work');
const child = folder('2026', root.id);
const leaf = folder('January', child.id);
const folders = [
  child,
  root,
  leaf,
  folder('Trash', null, 1),
  folder('Hidden', 'Trash'),
  folder('Orphan', 'missing'),
  folder('A', 'B'),
  folder('B', 'A'),
];

test('PDF import shows one library level at a time and the full selected path', () => {
  expect(folderLocation(folders, null)).toEqual({ path: [], children: [root] });
  expect(folderLocation(folders, root.id)).toEqual({ path: [root], children: [child] });
  expect(folderLocation(folders, leaf.id)).toEqual({ path: [root, child, leaf], children: [] });
});
test.each(['Trash', 'Hidden', 'Orphan', 'missing', 'A', 'B'])(
  'rejects unavailable destination %s',
  (id) => {
    expect(folderLocation(folders, id)).toBeNull();
  },
);
