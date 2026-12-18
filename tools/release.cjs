'use strict';
/* 发版：抬产品版本 + 资源戳，并往 changelog 头部塞一条新记录。
   跑法：node tools/release.cjs --ver 0.3.595 --date 2026-12-08 --asset 120432 --entry <json文件>

   四处产品版本：js/version.js / version.json / js/changelog.js 头部 / （changelog 头一条就是）
   四处资源戳：tools/shell-manifest.json 的 assetVersion、index.html 里所有 ?v=、sw.js 的 VER。
   ⚠ 并行线也在抬号：脚本只认传进来的目标值，跑完请用 tools/check-project.cjs 复核。 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const ver = arg('--ver');
const date = arg('--date');
const asset = arg('--asset');
const entryFile = arg('--entry');
if (!ver || !asset) { console.error('用法：node tools/release.cjs --ver 0.3.595 --date 2026-12-08 --asset 120432 --entry e.json'); process.exit(1); }

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => fs.writeFileSync(path.join(ROOT, p), s, 'utf8');

/* 1. js/version.js */
if (date) {
  let v = read('js/version.js');
  v = v.replace(/XZ\.VERSION\s*=\s*'[^']*'/, "XZ.VERSION = '" + ver + "'");
  v = v.replace(/XZ\.VERSION_DATE\s*=\s*'[^']*'/, "XZ.VERSION_DATE = '" + date + "'");
  write('js/version.js', v);
}

/* 2. version.json */
{
  const j = JSON.parse(read('version.json'));
  j.ver = ver;
  if (date) j.date = date;
  write('version.json', JSON.stringify(j));
}

/* 3. changelog 头部插一条（--entry 里放一段 JS 对象字面量，格式照现有条目） */
if (entryFile) {
  const snippet = fs.readFileSync(entryFile, 'utf8').trim();
  const c = read('js/changelog.js');
  const mark = 'XZ.CHANGELOG = [';
  const i = c.indexOf(mark);
  if (i < 0) throw new Error('changelog.js 里找不到 XZ.CHANGELOG = [');
  const block = '\n    ' + snippet + ',';
  write('js/changelog.js', c.slice(0, i + mark.length) + block + c.slice(i + mark.length));
}

/* 4. 资源戳 */
{
  const m = read('tools/shell-manifest.json');
  write('tools/shell-manifest.json', m.replace(/"assetVersion"\s*:\s*\d+/, '"assetVersion": ' + asset));

  const idx = read('index.html');
  const n = (idx.match(/\?v=\d+/g) || []).length;
  write('index.html', idx.replace(/\?v=\d+/g, '?v=' + asset));

  const sw = read('sw.js');
  write('sw.js', sw.replace(/const VER = 'xz-v\d+'/, "const VER = 'xz-v" + asset + "'"));
  console.log('资源戳 → ' + asset + '（index.html ' + n + ' 处）');
}

/* 5. 公告摘要重新生成（首条变了，js/changelog-head.js 必须跟着，
      否则开屏公告还报上一版；check-project 会核对这一条） */
try {
  require('child_process').execFileSync(process.execPath,
    [path.join(__dirname, 'gen-changelog-head.cjs')], { stdio: 'inherit' });
} catch (e) {
  console.error('生成 js/changelog-head.js 失败：' + (e.message || e));
  process.exitCode = 1;
}

console.log('版本 → ' + ver + (date ? ' / ' + date : ''));
