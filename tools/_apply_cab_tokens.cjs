/* 把柜子（cab）那一组 3D 材质的硬编码影线换成 token */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const p = path.join(ROOT, 'css/muse-views.css');
let src = fs.readFileSync(p, 'utf8');
const TABLE = [
  ['  box-shadow:0 26px 48px rgba(0,0,0,.16),0 6px 14px rgba(0,0,0,.10);', '  box-shadow:var(--cab-shadow);'],
  ['  box-shadow:0 3px 6px rgba(0,0,0,.10);', '  box-shadow:var(--cab-shelf-shadow);'],
  ['  border:1px solid rgba(255,255,255,.30);border-bottom:0;', '  border:1px solid var(--cab-riser-line);border-bottom:0;'],
  ['  box-shadow:0 -2px 4px rgba(255,255,255,.10),0 3px 5px rgba(0,0,0,.08);', '  box-shadow:var(--cab-riser-shadow);'],
  ['  box-shadow:0 2px 7px rgba(0,0,0,.13);', '  box-shadow:var(--cab-tile-shadow);'],
  ['  border:1px solid rgba(255,255,255,.22);', '  border:1px solid var(--cab-glass-line);'],
  ['  box-shadow:inset 0 0 22px rgba(255,255,255,.05);', '  box-shadow:var(--cab-glass-inner);'],
  ['  box-shadow:0 -8px 24px rgba(0,0,0,.10);', '  box-shadow:var(--cab-foot-shadow);']
];
let bad = 0;
for (const [from, to] of TABLE) {
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次：' + JSON.stringify(from.trim().slice(0, 50))); bad++; continue; }
  src = src.replace(from, to);
  console.log('✓ ' + JSON.stringify(from.trim().slice(0, 46)));
}
fs.writeFileSync(p, src, 'utf8');
console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
