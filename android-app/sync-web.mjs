/* 把序字卡 dist/ 搬进 Capacitor 的 www/，并只在 APK 这一份里注入原生桥的 vendor。
   源码站（浏览器版）完全不引入这几个脚本——那边没 window.Capacitor，几行就空转。
   用法：node sync-web.mjs   （前置：已在仓库根跑过 node tools/build-dist.cjs） */
import { mkdir, readFile, writeFile, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dist = path.join(root, 'dist');
const www = path.join(here, 'www');
const nm = path.join(here, 'node_modules', '@capacitor');

const indexHtml = path.join(dist, 'index.html');
if (!existsSync(indexHtml)) {
  console.error('[sync-web] 找不到 ' + indexHtml + '，先在仓库根跑 node tools/build-dist.cjs');
  process.exit(1);
}
/* 资源戳自洽闸门（2026-12-04）：dist 的 index.html ?v= 必须唯一、且与 sw.js
   的 VER 同号。APK 这条链以前没有盖戳那一步，装出来的包会带着复用过的 URL，
   「新模块 + 旧 core.js」那族错配（字卡库报 t.drawerCfg is not a function）
   就是这么进手机的。这里过不去就别打包。 */
const { createRequire } = await import('node:module');
const { assertDistVersion } = createRequire(import.meta.url)('../tools/asset-stamp.cjs');
const assetV = assertDistVersion('sync-web', dist);
for (const f of [
  path.join(nm, 'core', 'dist', 'capacitor.js'),
  path.join(nm, 'local-notifications', 'dist', 'plugin.js')
]) {
  if (!existsSync(f)) { console.error('[sync-web] 缺 vendor：' + f); process.exit(1); }
}

/* 增量覆盖，不删 www（本机批量删除保护会拦 72 个文件的 rm） */
async function copyTree(srcDir, dstDir) {
  await mkdir(dstDir, { recursive: true });
  for (const ent of await readdir(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name);
    if (ent.isDirectory()) await copyTree(s, d);
    else if (ent.isFile()) await copyFile(s, d);
  }
}
await copyTree(dist, www);

await mkdir(path.join(www, 'js', 'vendor'), { recursive: true });
await copyFile(path.join(nm, 'core', 'dist', 'capacitor.js'), path.join(www, 'js', 'vendor', 'capacitor.js'));
await copyFile(path.join(nm, 'local-notifications', 'dist', 'plugin.js'),
  path.join(www, 'js', 'vendor', 'capacitor-local-notifications.js'));

/* vendor 必须排在 native.js 之前：native.js 一加载就要读这两个全局。 */
const inject =
  '<script defer src="js/vendor/capacitor.js"></script>\n' +
  '<script defer src="js/vendor/capacitor-local-notifications.js"></script>\n';
const htmlPath = path.join(www, 'index.html');
let html = await readFile(htmlPath, 'utf8');
if (!html.includes('js/vendor/capacitor.js')) {
  const anchor = /<script\b[^>]*src="js\/version\.js[^>]*>/;
  const hit = html.match(anchor);
  if (!hit) { console.error('[sync-web] index.html 里找不到 version.js 插入点'); process.exit(1); }
  html = html.replace(anchor, inject + hit[0]);
  await writeFile(htmlPath, html, 'utf8');
}

const buf = await readFile(htmlPath);
console.log('[sync-web] www/index.html ' + Math.round(buf.length / 1024) + 'KB sha256=' +
  createHash('sha256').update(buf).digest('hex').slice(0, 12) + ' 资源戳 v=' + assetV);
