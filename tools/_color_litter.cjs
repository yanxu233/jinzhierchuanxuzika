/* 一次性色值清单：把 css/ js/ 里所有颜色字面量按「蓝味」排出来，
   便于人工过一遍（找漏网的冷色）。跑法：node tools/_color_litter.cjs */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) { if (!/node_modules|_retired|_shots|assets|设计稿/.test(p)) walk(p); }
    else if (/\.(css|js|html)$/.test(f)) files.push(p);
  }
})(ROOT);

const map = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const re = /#([0-9a-fA-F]{3,8})\b|rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/g;
  let m;
  while ((m = re.exec(src))) {
    let r, g, b, a = 1, raw;
    if (m[1]) {
      raw = '#' + m[1];
      let h = m[1];
      if (h.length === 3) h = h.split('').map(c => c + c).join('');
      if (h.length === 6) { r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
      else if (h.length === 8) { r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); a = parseInt(h.slice(6, 8), 16) / 255; }
      else continue;
    } else {
      raw = m[0];
      r = +m[2]; g = +m[3]; b = +m[4]; a = m[5] === undefined ? 1 : +m[5];
    }
    const blue = b - r;
    if (blue < 3) continue;
    const key = raw.replace(/\s+/g, ' ').toLowerCase();
    if (!map.has(key)) map.set(key, { blue, n: 0, where: new Set() });
    const e = map.get(key); e.n++; e.where.add(path.relative(ROOT, f) + ':' + (src.slice(0, m.index).split('\n').length));
  }
}
const arr = [...map.entries()].sort((a, b) => b[1].blue - a[1].blue || b[1].n - a[1].n);
for (const [k, v] of arr) {
  console.log('+' + String(v.blue).padStart(3) + '  ×' + String(v.n).padStart(3) + '  ' + k.padEnd(28) + '  ' + [...v.where].slice(0, 3).join('  '));
}
