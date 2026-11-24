/* ===========================================================
   _token_audit.cjs — 影与线 token 化的守卫
   跑法：node tools/_token_audit.cjs
   规矩：css 里**除 themes.css / winter.css（变量所在的两个文件）以外**，
        不许再出现硬编码的影（box-shadow 里的 rgba）与线（border 里的 rgba）。
        出了就报位置——新写的零件必须走变量。
   =========================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const VAR_FILES = ['css/themes.css', 'css/winter.css'];
const files = ['css/muse.css', 'css/muse-views.css'];

let bad = 0;
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/);
  src.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('/*') || t.startsWith('*')) return;           // 注释不算
    if (VAR_FILES.indexOf(f) >= 0) return;
    const isShadow = /box-shadow\s*:[^;]*rgba?\(/i.test(t);
    const isBorder = /border[a-z-]*\s*:[^;]*rgba?\(/i.test(t) || /border-color\s*:[^;]*rgba?\(/i.test(t);
    const isEdgeToken = /var\(--edge-|var\(--line-|var\(--paper-(line|edge)/.test(t);
    if ((isShadow || isBorder) && !isEdgeToken) {
      console.log('✗ ' + f + ':' + (i + 1) + '  ' + t);
      bad++;
    }
  });
}
console.log(bad ? ('\n硬编码的影/线：' + bad + ' 处') : '\n影与线：全部走 token ✓');
process.exit(bad ? 1 : 0);
