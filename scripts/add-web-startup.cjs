/* global __dirname */
// Expo's single-page export creates an empty root. Keep the startup UI outside
// React so it can paint and respond before any deferred bundle has executed.
const fs = require('node:fs');
const path = require('node:path');
const index = path.resolve(__dirname, '../dist/index.html');
const html = fs.readFileSync(index, 'utf8');
const root = '<div id="root"></div>';
const scripts = html.match(/<script src="\/_expo\/static\/js\/web\/[^"]+" defer><\/script>/g);
if (!html.includes(root) || !scripts?.length || html.includes('id="notes-start"')) {
  throw new Error('Unexpected Expo export. Check the root and startup scripts in dist/index.html.');
}
const shell = fs.readFileSync(path.join(__dirname, 'startup.html'), 'utf8');
// Discover hashed chunks on every build, so the first screen can download
// alongside the runtime instead of waiting for two sequential lazy imports.
const directory = '/_expo/static/js/web/';
const chunks = fs.readdirSync(path.join(path.dirname(index), directory));
const preloads = chunks
  .filter((name) => /^(index|_layout)-[a-f0-9]{32}\.js$/.test(name))
  .map((name) => '<link rel="preload" as="script" href="' + directory + name + '">')
  .join('');
fs.writeFileSync(
  index,
  html
    .replace('</head>', preloads + '</head>')
    .replace(root, () => root + shell.replace('SCRIPT_COUNT', String(scripts.length))),
);
fs.copyFileSync(
  path.join(__dirname, 'announcements.html'),
  path.join(path.dirname(index), 'announcements.html'),
);
