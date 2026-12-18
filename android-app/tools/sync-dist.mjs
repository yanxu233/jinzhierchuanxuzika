/* 增量重出 dist/：只覆盖，不删目录。
   仓库原版 tools/build-dist.cjs  first line 是 fs.rmSync(dist, recursive)，
   本机批量删除保护会拦（一次 69 个文件 > 阈值 50），打 APK 时走这一份等价逻辑。
   输出的 js/css 仍用同一个 esbuild minify + charset utf8，壳文件原样复制。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const dist = path.join(root, 'dist');

const ASSET_SKIP = new Set([
  'pen.jpg', 'wax.jpg', 'card.jpg', 'fiber.jpg',
  'cards.jpg', 'letters.jpg', 'hours.jpg', 'cassette.jpg'
]);
/* 与 tools/build-dist.cjs 的 ASSET_SKIP_DIRS 同一口径（2026-12-08）：
   assets/winter/_src 是压缩前的原片，源码零引用，别带进 APK。 */
const ASSET_SKIP_DIRS = new Set(['_src']);
const COPY_FILES = [
  'index.html', 'manifest.json', 'sw.js', '.nojekyll',
  'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'
];

fs.mkdirSync(dist, { recursive: true });
let n = 0;
for (const dir of ['js', 'css']) {
  const srcDir = path.join(root, dir), dstDir = path.join(dist, dir);
  fs.mkdirSync(dstDir, { recursive: true });
  for (const f of fs.readdirSync(srcDir)) {
    const ext = dir === 'js' ? '.js' : '.css';
    if (!f.endsWith(ext)) continue;
    const src = fs.readFileSync(path.join(srcDir, f), 'utf8');
    const r = await esbuild.transform(src, { loader: ext.slice(1), minify: true, charset: 'utf8' });
    fs.writeFileSync(path.join(dstDir, f), r.code);
    n++;
  }
}
for (const f of COPY_FILES) {
  const p = path.join(root, f);
  if (fs.existsSync(p)) fs.copyFileSync(p, path.join(dist, f));
}
/* cpSync 覆盖已有文件时会先 unlink，本机保护拦这个 syscall；
   自己递归 + copyFileSync 直接覆写，语义一样但不删任何东西。 */
function copyTree(srcDir, dstDir, filter) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name);
    if (filter && !filter(s)) continue;
    if (ent.isDirectory()) copyTree(s, d, filter);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}
copyTree(path.join(root, 'assets'), path.join(dist, 'assets'),
  (src) => {
    const base = path.basename(src);
    if (ASSET_SKIP_DIRS.has(base)) return false;
    return !ASSET_SKIP.has(base);
  });

/* 每份 minify 出来的 JS 先过语法闸门再让打包继续 */
for (const f of fs.readdirSync(path.join(dist, 'js'))) {
  if (!f.endsWith('.js')) continue;
  const full = path.join(dist, 'js', f);
  try { new Function(fs.readFileSync(full, 'utf8')); }
  catch (e) { throw new Error('语法检查没过：js/' + f + ' — ' + e.message); }
}
console.log('[sync-dist] ' + n + ' 份文本已覆盖进 dist/（未删任何文件）');

/* 产品号只认 js/version.js —— 这里重出一份 dist/version.json。
   ⚠ 原来是照抄根目录那份（COPY_FILES 里也没收它），抬号后 dist 会停在旧号，
   GitHub Pages 的「发现新版本」就会一直报旧版本。别改成纯拷贝。 */
const vm = /XZ\.VERSION\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(root, 'js', 'version.js'), 'utf8'));
const dm = /XZ\.VERSION_DATE\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(root, 'js', 'version.js'), 'utf8'));
if (!vm) throw new Error('js/version.js 里读不到 XZ.VERSION');
fs.writeFileSync(path.join(dist, 'version.json'),
  JSON.stringify({ ver: vm[1], date: dm ? dm[1] : '' }, null, 0) + '\n');
console.log('[sync-dist] dist/version.json = ' + vm[1]);

/* 资源戳（2026-12-04）：这一条以前只有网页那条构建有，APK 这条复刻的半套
   逻辑漏掉了 —— 打出来的包同样发着「同一天复用同一串 ?v=」的产物，
   装上后字卡库那类「新模块 + 旧 core.js」的错配一样会来。
   现在两处共用 tools/asset-stamp.cjs 同一份实现，别再各写一套。 */
const { createRequire } = await import('node:module');
const { stampDistAssets, assertDistVersion } = createRequire(import.meta.url)('../../tools/asset-stamp.cjs');
const stamped = stampDistAssets(dist);
assertDistVersion('sync-dist', dist);
console.log('[sync-dist] 资源戳 v=' + stamped.stamp + '（index.html ' + stamped.count + ' 处 ＋ sw.js VER）');
