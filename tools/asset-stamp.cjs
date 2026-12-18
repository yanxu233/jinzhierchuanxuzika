/* ===========================================================
   序字卡 · 部署产物资源戳（tools/asset-stamp.cjs）
   ------------------------------------------------------------
   一件事，两处调用：网页构建 tools/build-dist.cjs、APK 构建
   android-app/tools/sync-dist.mjs。**只此一份实现**——以前 APK 那条
   复刻了半套构建逻辑、没有这一步，于是打出来的包还是「同一天补推
   复用同一串 ?v=」，字卡库那类错配在 APK 上反复出现。
   ------------------------------------------------------------
   真因（2026-12-04 荣耀 50 · Edge「字卡库无法显示」，别的机型也复现）：
     `?v=` 只跟产品号走（人手工抬），而 deploy.yml 是**每次 push 都重出
     dist** —— 补推一次「没抬号」的提交，js 内容变了、URL 没变。设备上
     Service Worker 对带 ?v= 的请求走 cache-first，缓存键按路径归一化
     （cacheKey 摘掉 v），于是新 view-cards.js 会和缓存的旧 core.js 一起跑：
     `这一页没打开：t.drawerCfg is not a function`（minify 后 XZ 叫 t）。
     清缓存才恢复、换台设备又中。
   ⇒ dist 的 index.html / sw.js 盖一枚**每次构建都不同**的戳：
     秒级时间戳（比任何产品号都大，且天然单调递增，sw.js 里
     `reqV > myV 就回源` 那条判据照旧成立）。源码仓的 ?v= 与
     tools/shell-manifest.json 一个字不改，离线清单、体积、npm run check
     全不受影响。
   与 sw.js 安装期预缓存 `cache:'reload'` 是一对：一个保证「URL 每次不同」，
   一个保证「预缓存下来的就是这一次部署的字节」。少一道，这族 bug 会回来。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const VER_RE = /\bconst\s+VER\s*=\s*(['"])xz-v\d+\1\s*;/;

/* distDir：产物根（有 index.html / sw.js 的目录）
   opts.now：测试用的假时钟（毫秒），不传就 Date.now()
   返回 { stamp, count }；index.html 里一处 ?v= 都没有、或 sw.js 的 VER
   形状不对，都当场抛错（宁可构建红，也不要发一份混不混的产物）。 */
function stampDistAssets(distDir, opts) {
  const now = opts && typeof opts.now === 'number' ? opts.now : Date.now();
  const stamp = String(Math.floor(now / 1000));

  const htmlPath = path.join(distDir, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const hits = html.match(/\?v=\d+/g) || [];
  if (!hits.length) throw new Error('dist/index.html 里一个 ?v= 都没找到，资源戳无从下手');
  const stamped = html.replace(/\?v=\d+/g, '?v=' + stamp);
  const bad = [...stamped.matchAll(/\?v=(\d+)/g)].filter((m) => m[1] !== stamp);
  if (bad.length) throw new Error('dist/index.html 还有没盖到戳的资源版本：' + bad[0][0]);
  fs.writeFileSync(htmlPath, stamped);

  const swPath = path.join(distDir, 'sw.js');
  const sw = fs.readFileSync(swPath, 'utf8');
  if (!VER_RE.test(sw)) throw new Error("dist/sw.js 里找不到 const VER = 'xz-v…'");
  fs.writeFileSync(swPath, sw.replace(VER_RE, "const VER = 'xz-v" + stamp + "';"));

  return { stamp, count: hits.length };
}

/* 收口用：dist 里 index.html 的 ?v= 与 sw.js 的 VER 必须是同一枚。
   构建之后、搬进 APK 之前问一遍，能当场抓住「谁又绕开了盖戳」。 */
function assertDistVersion(line, distDir) {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const vers = [...new Set([...html.matchAll(/\?v=(\d+)/g)].map((m) => m[1]))];
  const sw = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  const swVer = (sw.match(/\bconst\s+VER\s*=\s*'xz-v(\d+)'/) || [])[1] || '';
  if (vers.length !== 1) throw new Error((line || 'dist') + '：index.html 里 ?v= 不唯一（' + vers.join(', ') + '）');
  if (vers[0] !== swVer) throw new Error((line || 'dist') + '：index.html ?v=' + vers[0] + ' 与 sw.js xz-v' + swVer + ' 不一致');
  return vers[0];
}

module.exports = { stampDistAssets, assertDistVersion, VER_RE };
