#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const errors = [];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function fail(message) {
  errors.push(message);
}

function attr(tag, name) {
  const match = tag.match(new RegExp(String.raw`\b${name}\s*=\s*(["'])(.*?)\1`, 'i'));
  return match ? match[2] : '';
}

function compareList(actual, expected, label) {
  if (actual.length !== expected.length) {
    fail(`${label} 数量不一致：实际 ${actual.length}，清单 ${expected.length}`);
  }
  const limit = Math.max(actual.length, expected.length);
  for (let i = 0; i < limit; i++) {
    if (actual[i] !== expected[i]) {
      fail(`${label} 第 ${i + 1} 项不一致：实际 ${actual[i] || '（缺失）'}，清单 ${expected[i] || '（多余）'}`);
      return;
    }
  }
}

function diskPath(ref) {
  const normalized = path.posix.normalize(ref);
  if (normalized === '.') return ROOT;
  if (normalized.startsWith('../') || path.posix.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`清单路径越界：${ref}`);
  }
  return path.join(ROOT, normalized);
}

function ensureExists(ref) {
  const target = diskPath(ref);
  if (!fs.existsSync(target)) fail(`清单文件不存在：${ref}`);
}

function splitVersion(ref) {
  const clean = ref.split(/[?#]/)[0];
  const queryAt = ref.indexOf('?');
  const query = queryAt >= 0 ? ref.slice(queryAt + 1).split('#')[0] : '';
  return { clean, version: new URLSearchParams(query).get('v') || '' };
}

function checkSyntax(files) {
  for (const rel of files) {
    try {
      new vm.Script(read(rel), { filename: rel });
    } catch (error) {
      fail(`语法错误 ${rel}：${error.message}`);
    }
  }
}

function main() {
  const manifest = JSON.parse(read('tools/shell-manifest.json'));
  const groups = ['base', 'styles', 'scripts', 'assets'];
  for (const group of groups) {
    if (!Array.isArray(manifest[group]) || !manifest[group].length) {
      throw new Error(`tools/shell-manifest.json 缺少非空数组 ${group}`);
    }
  }
  if (!Number.isInteger(manifest.assetVersion) || manifest.assetVersion < 1) {
    throw new Error('tools/shell-manifest.json 的 assetVersion 必须是正整数');
  }

  const shell = [
    ...manifest.base,
    ...manifest.styles.map((ref) => './' + ref),
    ...manifest.scripts.map((ref) => './' + ref),
    ...manifest.assets
  ];
  const seen = new Set();
  for (const ref of shell) {
    const key = path.posix.normalize(ref);
    if (seen.has(key)) fail(`清单有重复项：${ref}`);
    seen.add(key);
    ensureExists(ref);
  }

  const html = read('index.html');
  const tags = [...html.matchAll(/<(link|script)\b[^>]*>/gi)].map((match) => ({
    name: match[1].toLowerCase(),
    tag: match[0]
  }));
  const htmlStyles = tags.filter((item) => item.name === 'link' && attr(item.tag, 'rel').toLowerCase() === 'stylesheet');
  const htmlScripts = tags.filter((item) => item.name === 'script' && (attr(item.tag, 'src') || attr(item.tag, 'data-lazy-src')));
  /* 第二参要传**属性名**，不能传属性值（2026-11-26 懒加载脚本接进来时踩过：
     传值会让正则去匹配 `js/x.js?v=1\\s*=`，一条都取不到，版本全报空）。 */
  const refOf = (item) => item.name === 'link'
    ? attr(item.tag, 'href')
    : attr(item.tag, attr(item.tag, 'src') ? 'src' : 'data-lazy-src');

  compareList(htmlStyles.map((item) => splitVersion(attr(item.tag, 'href')).clean), manifest.styles, 'index.html 样式顺序');
  compareList(htmlScripts.map((item) => splitVersion(refOf(item)).clean), manifest.scripts, 'index.html 脚本顺序');
  for (const item of [...htmlStyles, ...htmlScripts]) {
    const ref = refOf(item);
    const version = splitVersion(ref).version;
    if (version !== String(manifest.assetVersion)) {
      fail(`index.html 资源版本不一致：${ref}，应为 v=${manifest.assetVersion}`);
    }
  }

  const sw = read('sw.js');
  const verMatch = sw.match(/\bconst\s+VER\s*=\s*(['"])(.*?)\1\s*;/);
  if (!verMatch) fail('sw.js 找不到 const VER');
  else if (verMatch[2] !== `xz-v${manifest.assetVersion}`) {
    fail(`sw.js 缓存版本不一致：${verMatch[2]}，应为 xz-v${manifest.assetVersion}`);
  }

  const shellMatch = sw.match(/\bconst\s+SHELL\s*=\s*\[([\s\S]*?)\];/);
  if (!shellMatch) {
    fail('sw.js 找不到 const SHELL');
  } else {
    const body = shellMatch[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const swShell = [...body.matchAll(/(['"])([^'"]+)\1/g)].map((match) => match[2]);
    compareList(swShell, shell, 'sw.js SHELL 顺序');
  }

  const pwa = JSON.parse(read('manifest.json'));
  for (const icon of pwa.icons || []) ensureExists(icon.src);

  const versionSrc = read('js/version.js');
  const versionMatch = versionSrc.match(/\bXZ\.VERSION\s*=\s*(['"])(.*?)\1/);
  const dateMatch = versionSrc.match(/\bXZ\.VERSION_DATE\s*=\s*(['"])(.*?)\1/);
  /* 记录 2026-11-27 起懒加载，搬到 js/changelog.js；版本号码仍只看 version.js。 */
  const changelogSrc = read('js/changelog.js');
  const changelogMatch = changelogSrc.match(/\bXZ\.CHANGELOG\s*=\s*\[\s*\{\s*v:\s*(['"])(.*?)\1\s*,\s*d:\s*(['"])(.*?)\3/m);
  if (!versionMatch || !dateMatch || !changelogMatch) {
    fail('版本号码或首条更新记录缺失');
  } else {
    if (changelogMatch[2] !== versionMatch[2]) fail('首条更新记录与 XZ.VERSION 不一致');
    if (changelogMatch[4] !== dateMatch[2]) fail('首条更新记录与 XZ.VERSION_DATE 不一致');
    /* 线上版本探测文件必须与这一版同号：写旧了每次打开都提示更新，
       写新了永远不提示。构建时 dist 那份会从 js/version.js 重出。 */
    let vj = null;
    try { vj = JSON.parse(read('version.json')); }
    catch (e) { fail('version.json 读不出来或不是合法 JSON'); }
    if (vj) {
      if (String(vj.ver || '') !== versionMatch[2]) {
        fail(`version.json 的 ver（${vj.ver || '空'}）与 XZ.VERSION（${versionMatch[2]}）不一致`);
      }
      if (String(vj.date || '') !== dateMatch[2]) {
        fail(`version.json 的 date（${vj.date || '空'}）与 XZ.VERSION_DATE（${dateMatch[2]}）不一致`);
      }
    }
  }

  /* 公告摘要（js/changelog-head.js）是生成物：必须与 changelog 首条逐字一致，
     否则开屏公告会一直报旧版本。漂了当场判红，重跑 gen-changelog-head 即可。 */
  try {
    const headSrc = read('js/changelog-head.js');
    const sandboxLog = { window: {} }, sandboxHead = { window: {} };
    vm.runInNewContext(changelogSrc, sandboxLog, { filename: 'js/changelog.js' });
    vm.runInNewContext(headSrc, sandboxHead, { filename: 'js/changelog-head.js' });
    const arr = sandboxLog.window.XZ && sandboxLog.window.XZ.CHANGELOG;
    const head = sandboxHead.window.XZ && sandboxHead.window.XZ.CHANGELOG_HEAD;
    if (!Array.isArray(arr) || !arr.length || !head) {
      fail('js/changelog-head.js 缺失或没有 XZ.CHANGELOG_HEAD');
    } else {
      const first = arr[0] || {}, day = first.d || '';
      const itemCat = (t) => {
        const s = String(t == null ? '' : t).trim();
        const head = s.split(/[：:]/)[0];
        if (/新增|新添|添加/.test(head)) return 'new';
        if (/^(修|顺修|修好|修复|修掉|修完)/.test(s)) return 'fix';
        if (/修复|修好|修掉|顺修|解决/.test(head)) return 'fix';
        if (/修复|修好|修掉|顺修/.test(s)) return 'fix';
        if (/新增|新添|补上|补全/.test(s)) return 'new';
        if (/^(加上|加入|多出)/.test(s)) return 'new';
        return 'improve';
      };
      const today = [];
      const seen = Object.create(null);
      let dayVersions = 0, dayCount = 0;
      for (const entry of arr) {
        if (!entry || !day || entry.d !== day) continue;
        const its = Array.isArray(entry.items) ? entry.items : [];
        if (!its.length) continue;
        const key = [entry.v || '', entry.name || '', its.join('\u0001')].join('\u0002');
        if (seen[key]) continue;
        seen[key] = 1;
        dayVersions++;
        dayCount += its.length;
        today.push({
          v: entry.v || '',
          name: entry.name || '',
          items: its.map((t) => ({ t: String(t), cat: itemCat(t) }))
        });
      }
      const want = {
        v: first.v || '', d: day, name: first.name || '',
        items: first.items || [], dayVersions, dayCount, today
      };
      if (JSON.stringify(head) !== JSON.stringify(want)) {
        fail('js/changelog-head.js 与 changelog 首条不同步：重跑 node tools/gen-changelog-head.cjs');
      }
    }
  } catch (error) {
    fail('js/changelog-head.js 校验失败：' + error.message);
  }

  const jsFiles = fs.readdirSync(path.join(ROOT, 'js')).filter((file) => file.endsWith('.js')).sort().map((file) => 'js/' + file);
  checkSyntax([...jsFiles, 'sw.js']);

  if (errors.length) {
    console.error('项目检查失败：');
    for (const error of errors) console.error('  - ' + error);
    process.exitCode = 1;
    return;
  }

  console.log(`PASS shell 清单：${manifest.styles.length} CSS / ${manifest.scripts.length} JS / ${manifest.assets.length} 额外资源`);
  console.log(`PASS 资源版本：${manifest.assetVersion}`);
  console.log(`PASS 产品版本：${versionMatch[2]} / ${dateMatch[2]}`);
  console.log(`PASS JS 语法：${jsFiles.length + 1} 个文件`);
}

try {
  main();
} catch (error) {
  console.error('项目检查失败：' + error.message);
  process.exitCode = 1;
}
