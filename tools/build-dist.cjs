/* 序字卡 · 部署产物构建（tools/build-dist.cjs）
   把源码 minify 后收进 dist/，文件名与相对路径一律不变 ——
   index.html 的 ?v= 会被改盖一枚**本次构建专属**的戳（见 stampDistAssets），
   sw.js 的 SHELL 照旧有效，源码仓照旧「不用构建」。
   只有部署（deploy.yml）和本地预览上线效果时才跑这一步。

   用法：node tools/build-dist.cjs [--sourcemap]
   注意：charset 必须 utf8 —— esbuild 默认会把中文转成 \uXXXX，
   本站文案全是中文，转完反而更大。 */

'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

/* 与 deploy.yml 的白名单同一套：源码加新目录时这里要跟着加 */
const COPY_DIRS = ['assets'];
const COPY_FILES = [
  'index.html', 'manifest.json', 'sw.js', '.nojekyll', 'version.json',
  'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'
];

/* 全站零引用的素材图（2026-11-21 查过 css/js，只在注释里被提过）：
   不进部署产物 —— 站上没人会请求它们，白占 1.3MB。文件在源码仓里留着。 */
const ASSET_SKIP = new Set([
  'pen.jpg', 'wax.jpg', 'card.jpg', 'fiber.jpg',
  'cards.jpg', 'letters.jpg', 'hours.jpg', 'cassette.jpg'
]);
/* 素材的「原图/半成品」目录一并跳过（2026-12-08）：assets/winter/_src/
   是压缩前的 Pexels 原片，源码里零引用，但 copyTree 会整棵拷进 dist/www——
   实测 231KB 白进 APK。这类目录只作源码仓留档。
   ⚠ 真要引用就会在 collectRefs 里出现、checkRefs 当场判红（不会静默缺图）。 */
const ASSET_SKIP_DIRS = new Set(['_src']);

async function minifyInto(rel, loader) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const r = await esbuild.transform(src, { loader, minify: true, charset: 'utf8' });
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, r.code);
  return r.code.length;
}

/* 引用完整性闸门：站内引用到的每一个文件都必须真的在 dist 里，
   且路径逐段大小写完全一致 —— Windows 的盘不区分大小写，
   GitHub Pages 的 Linux 区分，写错大小写本地照常能跑、线上就是 404。 */
function distHasCaseExact(rel) {
  const segs = rel.split('/').filter((s) => s && s !== '.');
  let dir = OUT;
  for (const seg of segs) {
    const hit = fs.readdirSync(dir).find((s) => s === seg); // 大小写敏感比较
    if (hit === undefined) return false;
    dir = path.join(dir, hit);
  }
  return fs.statSync(dir).isFile();
}

function collectRefs() {
  const refs = new Set();
  const add = (p) => {
    /* %23 开头＝data URI 里内嵌 SVG 的 url(#id) 片段引用，不是文件 */
    if (!p || /^(https?:|data:|mailto:|#|%23)/.test(p)) return;
    refs.add(p.replace(/^\.\//, '').split('?')[0].split('#')[0]);
  };
  /* 壳文件：index.html 的 href/src、sw.js 的 SHELL、manifest 的图标 */
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) add(m[1]);
  const sw = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
  for (const m of sw.matchAll(/'\.\/([^']+)'/g)) add(m[1]);
  const mf = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  for (const ic of (mf.icons || [])) add(ic.src);
  /* css 的 url()（相对 css/ 解析，minify 已剥掉注释，不会误报） */
  for (const f of fs.readdirSync(path.join(OUT, 'css'))) {
    if (!f.endsWith('.css')) continue;
    const css = fs.readFileSync(path.join(OUT, 'css', f), 'utf8');
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      /* data URI 与 %23 片段先在原始值上拦掉（data 串里内嵌的 url(#id) 也算） */
      if (/^(https?:|data:|mailto:|#|%23)/.test(m[1])) continue;
      add(path.posix.normalize(path.posix.join('css', m[1])));
    }
  }
  /* js 里的素材字符串（divine 牌面等；minify 已剥掉注释，同上） */
  for (const f of fs.readdirSync(path.join(OUT, 'js'))) {
    if (!f.endsWith('.js')) continue;
    const code = fs.readFileSync(path.join(OUT, 'js', f), 'utf8');
    for (const m of code.matchAll(/(assets\/[A-Za-z0-9_\-./]+\.(?:webp|svg|jpg|jpeg|png))/g)) add(m[1]);
  }
  return refs;
}

function checkRefs() {
  const all = [...collectRefs()];
  const missing = all.filter((rel) => rel && !distHasCaseExact(rel));
  if (missing.length) {
    fs.rmSync(OUT, { recursive: true, force: true });
    throw new Error('引用完整性没过（dist 已作废）：\n  ' + missing.join('\n  '));
  }
  return all.length;
}

/* 逐文件拷贝（不用 fs.cpSync：本机沙箱会给 cpSync 的覆盖写抛一个空的 Windows 错误，
   症状是「assets 里某一个文件拷不动、整批中断」，而 copyFileSync 一路正常）。 */
function copyTree(src, dst, filter) {
  if (filter && !filter(src)) return;
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) copyTree(path.join(src, name), path.join(dst, name), filter);
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function writeVersionJson() {
  const src = fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8');
  const vm = src.match(/\bXZ\.VERSION\s*=\s*(['"])(.*?)\1/);
  const dm = src.match(/\bXZ\.VERSION_DATE\s*=\s*(['"])(.*?)\1/);
  if (!vm) throw new Error('js/version.js 里找不到 XZ.VERSION');
  fs.writeFileSync(path.join(OUT, 'version.json'),
    JSON.stringify({ ver: vm[2], date: dm ? dm[2] : '' }) + '\n');
}

/* 资源版本戳：实现收在 tools/asset-stamp.cjs（网页构建与 APK 构建共用一份）。
   dist 的 index.html / sw.js 盖一枚每次构建都不同的秒级时间戳，
   别退回「?v= 只跟产品号走」——那正是荣耀 50「字卡库无法显示」那条路。 */
const { stampDistAssets, assertDistVersion } = require('./asset-stamp.cjs');

async function main() {
  try {
    fs.rmSync(OUT, { recursive: true, force: true });
  } catch (e) {
    /* Windows 上 dist 常被别的进程占着句柄（本地预览服务、另开的一支量具），
       整目录删不掉——有的是「设备或资源忙」，有的是安全删除策略把 rm 转进回收站时失败。
       不因此中断：下面按文件名逐个覆盖，第二道闸门（引用完整性）仍会校验产物。 */
    console.warn('[build] dist 清不掉，改为就地覆盖：' + (e && (e.code || e.message)));
  }
  fs.mkdirSync(OUT, { recursive: true });

  let rawText = 0, minText = 0, n = 0;

  /* JS 与 CSS：同名 minify 进 dist */
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
    if (!f.endsWith('.js')) continue;
    const min = await minifyInto('js/' + f, 'js');
    rawText += fs.statSync(path.join(ROOT, 'js', f)).size;
    minText += min; n++;
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'css'))) {
    if (!f.endsWith('.css')) continue;
    const min = await minifyInto('css/' + f, 'css');
    rawText += fs.statSync(path.join(ROOT, 'css', f)).size;
    minText += min; n++;
  }

  /* 图片、图标、壳文件：原样拷贝（图已是 webp/jpg，不二次压） */
  for (const f of COPY_FILES) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
  }
  /* 第三方浏览器组件保留原文件与许可证；JS minify 只遍历 js/ 顶层，不会误动 vendor。 */
  for (const d of COPY_DIRS) {
    copyTree(path.join(ROOT, d), path.join(OUT, d), (src) => {
      const base = path.basename(src);
      if (ASSET_SKIP_DIRS.has(base)) return false;
      return !ASSET_SKIP.has(base);
    });
  }
  copyTree(path.join(ROOT, 'js', 'vendor'), path.join(OUT, 'js', 'vendor'));

  /* 线上版本探测文件（js/update-check.js 拉它）：
     产品号只认 js/version.js，这里重出一份 —— 免得 dist/version.json
     与这一版对不上。对上了＝永远不会提示更新；写旧了＝每次打开都提示。 */
  writeVersionJson();

  /* 资源戳：每一次构建换一枚（源码的 ?v= 不动），保证同一天连着发版也不会
     把「新文件」塞进「旧 URL」。实现在 tools/asset-stamp.cjs。 */
  const stamped = stampDistAssets(OUT);

  /* 静态闸门：每份 minify 出来的 JS 必须过 node 语法检查，
     有一个不过就整批作废（dist 删掉），别让线上吃半个文件。 */
  for (const f of fs.readdirSync(path.join(OUT, 'js'), { withFileTypes: true })) {
    if (!f.isFile() || !f.name.endsWith('.js')) continue;
    const full = path.join(OUT, 'js', f.name);
    try { new Function(fs.readFileSync(full, 'utf8')); }
    catch (e) { fs.rmSync(OUT, { recursive: true, force: true }); throw new Error('语法检查没过：js/' + f + ' — ' + e.message); }
  }

  /* 第二道闸门：引用完整 + 大小写逐段一致（见上）。 */
  const nRefs = checkRefs();

  /* 第三道闸门：资源戳自洽（index.html 里唯一，且与 sw.js 的 VER 同号）。 */
  assertDistVersion('build-dist', OUT);

  const total = fs.statSync(OUT, { throwIfNoEntry: false });
  console.log('dist/ 已生成：' + n + ' 份文本 minify，raw ' +
    Math.round(rawText / 1024) + 'K → ' + Math.round(minText / 1024) + 'K（- ' +
    Math.round((1 - minText / rawText) * 100) + '%）；引用完整性 ' + nRefs + ' 条全过；' +
    '资源戳 v=' + stamped.stamp + '（index.html ' + stamped.count + ' 处 ＋ sw.js VER）；' +
    (total ? '产物 ' + Math.round(getDirSize(OUT) / 1024 / 1024 * 10) / 10 + 'MB' : ''));
}

function getDirSize(dir) {
  let n = 0;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    n += f.isDirectory() ? getDirSize(p) : fs.statSync(p).size;
  }
  return n;
}

main().catch((e) => { console.error(e.message); process.exit(1); });
