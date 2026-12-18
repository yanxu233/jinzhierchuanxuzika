'use strict';
/* ===========================================================
   生成 js/changelog-head.js（公告摘要）
   ------------------------------------------------------------
   开屏公告「这次改了什么」覆盖当天发出的全部版本（对齐 yanio 公告）：
   分类标签（全部 / 新增 / 优化 / 修复）、按版本条目分组、默认预览前 4 条可展开当天全部。
   以前每次冷启都要把整本 js/changelog.js（500KB+）拉下来解析——现在这份摘要预生成成
   一个小脚本（只含当天条目），公告只读它；「看全部版本记录」仍走
   XZ.openVersion → XZ.loadChangelog 取全量。

   用法：node tools/gen-changelog-head.cjs
   ⚠ 改了 js/changelog.js 就要重跑（tools/release.cjs 插完条目会自动跑）。
   ⚠ tools/check-project.cjs 会核对这份生成物与 changelog 首条是否一致，
     漂了当场判红——别手改生成物。
   =========================================================== */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'js/changelog.js');
const OUT = path.join(ROOT, 'js/changelog-head.js');

function readChangelog() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(SRC, 'utf8'), sandbox, { filename: 'js/changelog.js' });
  const arr = sandbox.window.XZ && sandbox.window.XZ.CHANGELOG;
  if (!Array.isArray(arr) || !arr.length) throw new Error('js/changelog.js 里没有 XZ.CHANGELOG');
  return arr;
}

/* 公告分类口径（与 boot.js 回落路径同一份）：新增 / 优化 / 修复。
   优先按句首与头部判断，避免正文提到「修复」被误归到修复。 */
function itemCat(t) {
  const s = String(t == null ? '' : t).trim();
  const head = s.split(/[：:]/)[0];
  if (/新增|新添|添加/.test(head)) return 'new';
  if (/^(修|顺修|修好|修复|修掉|修完)/.test(s)) return 'fix';
  if (/修复|修好|修掉|顺修|解决/.test(head)) return 'fix';
  if (/修复|修好|修掉|顺修/.test(s)) return 'fix';
  if (/新增|新添|补上|补全/.test(s)) return 'new';
  if (/^(加上|加入|多出)/.test(s)) return 'new';
  return 'improve';
}

function buildHead(arr) {
  const e = arr[0] || {};
  const day = e.d || '';
  const today = [];
  const seen = Object.create(null);
  let dayVersions = 0, dayCount = 0;
  for (const x of arr) {
    if (!x || !day || x.d !== day) continue;
    const its = Array.isArray(x.items) ? x.items : [];
    if (!its.length) continue;
    const key = [x.v || '', x.name || '', its.join('\u0001')].join('\u0002');
    if (seen[key]) continue;
    seen[key] = 1;
    dayVersions++;
    dayCount += its.length;
    today.push({
      v: x.v || '',
      name: x.name || '',
      items: its.map((t) => ({ t: String(t), cat: itemCat(t) }))
    });
  }
  return {
    v: e.v || '',
    d: day,
    name: e.name || '',
    items: Array.isArray(e.items) ? e.items.slice() : [],
    dayVersions,
    dayCount,
    today
  };
}

function render(head) {
  return '/* ===========================================================\n' +
    '   序字卡 · 公告摘要（js/changelog-head.js）\n' +
    '   ------------------------------------------------------------\n' +
    '   由 tools/gen-changelog-head.cjs 从 js/changelog.js 生成，别手改。\n' +
    '   开屏公告只读这一份：最新一版的名字 / 当天全部版本的分类条目。\n' +
    '   「看全部版本记录」仍按需取整本 js/changelog.js。\n' +
    '   =========================================================== */\n' +
    '(function () {\n' +
    "  'use strict';\n" +
    '  var XZ = window.XZ = window.XZ || {};\n\n' +
    '  XZ.CHANGELOG_HEAD = ' + JSON.stringify(head, null, 2).replace(/\n/g, '\n  ') + ';\n' +
    '})();\n';
}

const head = buildHead(readChangelog());
fs.writeFileSync(OUT, render(head), 'utf8');
console.log('已生成 js/changelog-head.js：v' + head.v + ' · 当天 ' + head.dayVersions +
  ' 版 ' + head.dayCount + ' 处（公告概览）');
