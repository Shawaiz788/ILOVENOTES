// Metro keeps the entire icon catalog when multiple web routes use the
// package entry point. Resolve aliases using Lucide's own export list.
const fs = require('node:fs');
const path = require('node:path');
let icons;
function iconModules() {
  if (icons) return icons;
  const entry = require.resolve('lucide-react-native');
  const source = fs.readFileSync(
    path.resolve(path.dirname(entry), '../esm/lucide-react-native.mjs'),
    'utf8',
  );
  icons = new Map();
  for (const [, names, file] of source.matchAll(
    /export \{([^}]+)\} from ['"]\.\/icons\/([^'"]+)\.mjs['"]/g,
  )) {
    for (const [, name] of names.matchAll(/default as (\w+)/g)) {
      icons.set(name, 'lucide-react-native/icons/' + file);
    }
  }
  return icons;
}

module.exports = ({ types: t }) => ({
  visitor: {
    ImportDeclaration(nodePath, state) {
      const { source, specifiers } = nodePath.node;
      if (source.value !== 'lucide-react-native' || state.file.opts.caller?.platform !== 'web')
        return;
      const modules = iconModules();
      // Leave unknown imports untouched if the package changes its export format.
      if (
        !specifiers.length ||
        !specifiers.every((s) => t.isImportSpecifier(s) && modules.has(s.imported.name))
      )
        return;
      nodePath.replaceWithMultiple(
        specifiers.map((s) =>
          t.importDeclaration(
            [t.importDefaultSpecifier(s.local)],
            t.stringLiteral(modules.get(s.imported.name)),
          ),
        ),
      );
    },
  },
});
