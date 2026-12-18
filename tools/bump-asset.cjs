'use strict';
/* 只抬资源戳：shell-manifest.json / index.html 的 ?v= / sw.js 的 VER */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const asset = process.argv[2];
if (!asset) { console.error('用法：node tools/bump-asset.cjs 120432'); process.exit(1); }
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => fs.writeFileSync(path.join(ROOT, p), s, 'utf8');

const m = read('tools/shell-manifest.json');
write('tools/shell-manifest.json', m.replace(/"assetVersion"\s*:\s*\d+/, '"assetVersion": ' + asset));

const idx = read('index.html');
const n = (idx.match(/\?v=\d+/g) || []).length;
write('index.html', idx.replace(/\?v=\d+/g, '?v=' + asset));

const sw = read('sw.js');
write('sw.js', sw.replace(/const VER = 'xz-v\d+'/, "const VER = 'xz-v" + asset + "'"));
console.log('资源戳 → ' + asset + '（index.html ' + n + ' 处）');
