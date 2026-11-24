/* ===========================================================
   _deblue_buttons.cjs — 把控件上的冰蓝全清掉（2026-11-19 晚，用户直派）
   「把所有按钮蓝色的地方取消」
   原则：**控件不带色**。按钮/胶囊/页签/输入框/聚焦框/hover 一律中性。
        只留「光」的三处：雪与霜、正在输入的三点、录音的那粒点、通话脉冲环。
   =========================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FILES = ['css/themes.css', 'css/muse.css', 'css/muse-views.css', 'css/winter.css'];

/* 保留蓝色的例外（行首关键字＝该行不参与替换） */
const KEEP = [
  'bub.dots i',        // 正在输入的三点
  'cx-rec .rdot',      // 录音的那粒点
  'call-pulse',        // 通话脉冲环
  'sf--seal',          // 雪花的印（不是控件）
  'xn-stamp',          // 牌桌的印（不是控件）
  'caret-color',       // 光标：跟字同色更干净
  '::selection',       // 选中文字：中性
];

function keepLine(line) {
  return KEEP.some(k => line.includes(k));
}

let total = 0;
for (const f of FILES) {
  const p = path.join(ROOT, f);
  const src = fs.readFileSync(p, 'utf8');
  const lines = src.split('\n');
  let n = 0;
  const out = lines.map(line => {
    if (keepLine(line)) return line;
    let s = line;
    const before = s;
    /* ① 淡蓝底 → 中性淡灰底（最常见的一类） */
    s = s.replace(/var\(--accent-soft\)/g, 'var(--tint)');
    /* ② 蓝字 → 墨字 */
    s = s.replace(/color:var\(--accent\)/g, 'color:var(--text)');
    /* ③ 蓝边 → 中性边 */
    s = s.replace(/border-color:var\(--accent\)/g, 'border-color:var(--text-3)');
    s = s.replace(/border:1px solid var\(--accent\)/g, 'border:1px solid var(--text-3)');
    /* ④ 蓝圈（框选/光圈）→ 中性圈 */
    s = s.replace(/box-shadow:0 0 0 1px var\(--accent\)/g, 'box-shadow:0 0 0 1px var(--text-3)');
    s = s.replace(/box-shadow:0 0 0 2px var\(--accent\)/g, 'box-shadow:0 0 0 2px var(--text-2)');
    s = s.replace(/inset 0 0 0 1px var\(--accent\)/g, 'inset 0 0 0 1px var(--text-3)');
    s = s.replace(/inset 0 0 0 1.5px var\(--accent\)/g, 'inset 0 0 0 1.5px var(--text-3)');
    s = s.replace(/inset 0 -1px 0 var\(--accent\)/g, 'inset 0 -1px 0 var(--text-3)');
    /* ⑤ 聚焦框 → 中性 */
    s = s.replace(/outline:2px solid var\(--accent\)/g, 'outline:2px solid var(--text-2)');
    s = s.replace(/caret-color:var\(--accent\)/g, 'caret-color:var(--text-2)');
    /* ⑥ 蓝底的小记号 → 中性 */
    s = s.replace(/background:var\(--accent\)/g, 'background:var(--text-3)');
    if (s !== before) n++;
    return s;
  });
  fs.writeFileSync(p, out.join('\n'), 'utf8');
  console.log(f + '  改了 ' + n + ' 行');
  total += n;
}
console.log('\n合计改动行：' + total);
