/* Turns the website's index.html into the iPhone app's web folder: the same
   page, with Firebase packed inside the app instead of loaded from the web. */
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
const { version } = JSON.parse(await readFile(at('node_modules/firebase/package.json'), 'utf8'));

let html = await readFile(at('../index.html'), 'utf8');
function swap(from, to) {
  if (html.split(from).length !== 2) throw new Error('Expected exactly one of this in index.html: ' + from);
  html = html.replace(from, () => to);
}
for (const part of ['app', 'auth', 'database']) {
  swap(`https://www.gstatic.com/firebasejs/${version}/firebase-${part}.js`, `./vendor/firebase-${part}.js`);
}
swap('<script type="module">', '<script type="module" src="./vendor/native.js"></script>\n<script type="module">');
/* Capacitor turns pinching off as soon as a zoom starts, so someone who zooms
   in, or whose phone does it for them, can't get back out. Never let it start. */
swap('initial-scale=1, viewport-fit=cover', 'initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
swap('<link rel="manifest" href="manifest.webmanifest">\n', '');

await rm(at('www'), { recursive: true, force: true });
await mkdir(at('www'));
await build({
  entryPoints: {
    'firebase-app': 'firebase/app',
    'firebase-auth': 'firebase/auth',
    'firebase-database': 'firebase/database',
    native: at('src/native.js')
  },
  absWorkingDir: at('.'),
  outdir: at('www/vendor'),
  bundle: true,
  splitting: true,
  format: 'esm',
  minify: true,
  target: 'safari16',
  legalComments: 'none',
  logLevel: 'warning'
});
await cp(at('../icon-180.png'), at('www/icon-180.png'));
await cp(at('../fonts'), at('www/fonts'), { recursive: true });
await writeFile(at('www/index.html'), html);
console.log('Built www/ from index.html');
