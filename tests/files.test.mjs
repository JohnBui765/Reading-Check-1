/* The files themselves: node --test tests/files.test.mjs
   These checks keep the app in order while it grows: which part may use which, and that every list knows about every file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const read = file => readFileSync(path.join(ROOT, file), 'utf8');
const filesIn = folder => readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));

const modules = filesIn('js').filter(file => file !== 'js/boot.js');
const withoutComments = code => code.replace(/\/\*[\s\S]*?\*\//g, '');
const codeOf = file => withoutComments(read(file));
/* js/screens/home.js → the modules it imports, in any of the three ways:  import … from '…'   import '…'   import('…') */
const importsOf = file => [...codeOf(file).matchAll(/(?:^import\s[^;(]*?from\s+|^import\s+|\bimport\()'([^']+)'/gm)]
  .map(match => path.posix.join(path.posix.dirname(file), match[1]));

/* A module and everything it needs, directly or not */
function closureOf(file, found = new Set()) {
  if (!found.has(file)) {
    found.add(file);
    importsOf(file).forEach(next => closureOf(next, found));
  }
  return found;
}

/* ---------- who may use whom ---------- */
test('each part only uses the parts below it', () => {
  const layerOf = file => (file.split('/').length > 2 ? file.split('/')[1] : path.basename(file, '.js'));
  const MAY_USE = {
    engine: ['engine'],
    store: ['engine', 'store'],
    parts: ['engine', 'store', 'parts'],
    router: ['parts', 'store', 'screens'],
    update: [],
    screens: ['engine', 'store', 'parts', 'screens', 'router', 'update'],
    main: ['engine', 'store', 'parts', 'router', 'update']
  };
  for (const file of modules) {
    for (const used of importsOf(file)) {
      assert.ok(existsSync(path.join(ROOT, used)), `${file} imports ${used}, which doesn't exist`);
      assert.ok(MAY_USE[layerOf(file)].includes(layerOf(used)), `${file} may not use ${used}`);
    }
  }
});

test('no module needs itself, not even through others', () => {
  for (const file of modules) assert.ok(!importsOf(file).some(used => closureOf(used).has(file)), file);
});

test('js/engine knows nothing of the browser, so it can be tested without one', () => {
  for (const file of modules.filter(f => f.startsWith('js/engine/'))) {
    assert.doesNotMatch(codeOf(file), /\b(document|window|navigator|localStorage|indexedDB|fetch|Worker|alert|confirm)\b/, file);
  }
});

test('only one module writes markup, one opens the database, and none runs text as code', () => {
  for (const file of modules) {
    const code = codeOf(file);
    if (file !== 'js/parts/dom.js') assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
    if (file !== 'js/store/db.js') assert.doesNotMatch(code, /indexedDB/, file);
    if (!file.startsWith('js/store/')) assert.doesNotMatch(code, /localStorage/, file);
    assert.doesNotMatch(code, /\beval\(|new Function|\ssrcdoc/, file);
  }
});

test('modules stay small', () => {
  for (const file of modules) assert.ok(read(file).split('\n').length <= 200, `${file} is longer than 200 lines: split it`);
});

/* ---------- the lists that must know every file ---------- */
const listed = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']+)'/g)].map(match => match[1]);
const html = read('index.html');
const links = rel => [...html.matchAll(new RegExp(`<link rel="${rel}"[^>]*href="\\./([^"]+)"`, 'g'))].map(match => match[1]);

test('sw.js saves every file of the app, each one once, and nothing that is missing', () => {
  const own = [...filesIn('js'), ...filesIn('css'), ...readdirSync(ROOT).filter(file => file.endsWith('.png')), 'manifest.json'];
  assert.deepEqual(own.filter(file => !listed.includes(file)), [], 'add these to FILES in sw.js');
  assert.deepEqual(listed.filter(file => file !== 'index.html' && !own.includes(file)), [], 'take these out of FILES in sw.js');
  assert.equal(new Set(listed).size, listed.length);
});

test('index.html fetches the modules of the first screen side by side: all of them, and no others', () => {
  const needed = new Set([...closureOf('js/main.js'), ...closureOf('js/screens/home.js')]);
  needed.delete('js/main.js');   /* it has a <script> of its own */
  assert.deepEqual(links('modulepreload').sort(), [...needed].sort());
});

test('every screen in the router has its file', () => {
  const screens = [...codeOf('js/router.js').match(/const SCREENS = \{([\s\S]*?)\};/)[1].matchAll(/: '([\w-]+)'/g)].map(match => match[1]);
  assert.ok(screens.length > 5);
  for (const screen of screens) assert.ok(existsSync(path.join(ROOT, `js/screens/${screen}.js`)), screen);
});

test('everything index.html links to exists, and no file of the app asks another site for anything', () => {
  const targets = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map(match => match[1]);
  assert.ok(targets.length > 40);
  for (const target of targets) assert.ok(target.startsWith('./') && existsSync(path.join(ROOT, target)), target);
  for (const file of ['index.html', 'sw.js', ...filesIn('js'), ...filesIn('css')]) {
    const code = withoutComments(read(file)).replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(code, /https?:\/\/|url\(|@import/, file);
  }
});

test('the content in data/ can be read, and every type of fact has what the screens and the prompt need', () => {
  for (const file of filesIn('data')) assert.doesNotThrow(() => JSON.parse(read(file)), file);
  const types = JSON.parse(read('data/fact-types.json')), texts = ['id', 'name', 'asks', 'example'];
  for (const type of types) {
    assert.ok(texts.every(name => typeof type[name] === 'string' && type[name]) && type.hue >= 0 && type.hue < 360 && Array.isArray(type.also), type.id);
  }
  for (const name of ['id', 'name', 'hue']) assert.equal(new Set(types.map(type => type[name])).size, types.length, `each ${name} is used once`);
});

/* ---------- the rules for apps that share one site ---------- */
const size = file => {
  const bytes = readFileSync(path.join(ROOT, file));
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
};

test('manifest: its own id, relative addresses, and icons of the size they claim', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ['/Reading-Check-1/', './', './']);
  assert.deepEqual(manifest.icons.map(icon => `${icon.sizes} ${icon.purpose}`).sort(), ['192x192 any', '192x192 maskable', '512x512 any', '512x512 maskable']);
  for (const icon of manifest.icons) assert.equal(size(icon.src.replace('./', '')), icon.sizes, icon.src);
  assert.equal(size('apple-touch-icon.png'), '180x180');
});

test('each iPhone splash screen fits the phone it is for, in light and in dark', () => {
  const splash = [...html.matchAll(/device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)[^"]*prefers-color-scheme: (light|dark)\)" href="\.\/([^"]+)"/g)];
  assert.equal(splash.length, 24);
  for (const [, width, height, ratio, scheme, file] of splash) {
    assert.equal(size(file), `${width * ratio}x${height * ratio}`, file);
    assert.ok(file.startsWith(`splash/${scheme}-`), file);
  }
  assert.deepEqual(filesIn('splash').sort(), splash.map(match => match[5]).sort());
});

test('every name that is saved on the device starts with the name of the app', () => {
  assert.match(read('sw.js'), /const PREFIX = 'reading-check-1-';/);
  for (const name of ['shellOf', 'dataOf', 'OCR']) assert.match(read('sw.js'), new RegExp(`const ${name} = (version => )?\`\\$\\{PREFIX\\}`), name);
  assert.match(read('js/store/db.js'), /const NAME = 'reading-check-1';/);
  assert.match(read('js/store/state.js'), /const NOTE = 'reading-check-1:note:';/);
});
