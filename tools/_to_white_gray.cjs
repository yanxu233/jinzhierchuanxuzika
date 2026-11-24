/* ===========================================================
   _to_white_gray.cjs — 最后的色相归零（2026-11-19 晚，用户：「白浅灰」）
   白＝雪（飘落的雪本来就该是白的）
   浅灰＝霜、装订线、牌面光圈、开屏晶体、控件边饰
   一点蓝都不留：--accent 与 --ice 一并换成中性灰，明度不变。
   =========================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TABLE = [
  /* ---------- themes.css：透光 ---------- */
  ['css/themes.css', '  --accent:#2b6a8c;\n  --on-accent:#ffffff;\n  --accent-soft:rgba(43,106,140,.10);',
    '  /* ⚠ 2026-11-19 晚：强调色也归零了。控件一律不带色，\n     这一档现在只作「深一档的中性」用（打字三点、录音点）。\n     全站最后一点蓝是雪（--ice / --snow），那一支是白的。 */\n  --accent:#4d4d4d;\n  --on-accent:#ffffff;\n  --accent-soft:rgba(77,77,77,.08);'],
  ['css/themes.css', '  --ice:#7c9cb6;\n  --ice-soft:rgba(124,156,182,.16);',
    '  /* 霜与边饰：浅灰（原来那支冰蓝）。雪是白，霜是灰。 */\n  --ice:#c9cbcd;\n  --ice-soft:rgba(201,203,205,.20);\n  --snow:#f7f8f9;          /* 雪：白 */'],
  /* ---------- themes.css：夜色 ---------- */
  ['css/themes.css', '  --accent:#8fb4d2;              /* 同一支冰蓝，夜里亮一档（7.7:1） */\n  --on-accent:#121a20;\n  --accent-soft:rgba(143,180,210,.14);',
    '  --accent:#d4d4d4;              /* 夜里：中性亮灰 */\n  --on-accent:#121a20;\n  --accent-soft:rgba(212,212,212,.12);'],
  ['css/themes.css', '  --ice:#93b6d1;\n  --ice-soft:rgba(147,182,209,.16);',
    '  --ice:#bcbec0;\n  --ice-soft:rgba(188,190,192,.20);\n  --snow:#eef0f2;          /* 雪夜里也是白的 */'],
  /* ---------- winter.css：冬·白天 ---------- */
  ['css/winter.css', '  --accent:#2b6a8c;\n  --on-accent:#f5f9fc;\n  --accent-soft:rgba(43,106,140,.10);',
    '  --accent:#4d4d4d;\n  --on-accent:#ffffff;\n  --accent-soft:rgba(77,77,77,.08);'],
  ['css/winter.css', '  --ice:#8aa7bd;          /* 雪与霜的冷：只是光 */\n  --ice-soft:rgba(138,167,189,.16);',
    '  --ice:#cdcfd1;          /* 霜与边饰：浅灰 */\n  --ice-soft:rgba(205,207,209,.20);\n  --snow:#f8f9fa;     /* 雪：白 */'],
  /* ---------- winter.css：雪夜 ---------- */
  ['css/winter.css', '  --accent:#93b9d6;\n  --on-accent:#121a21;\n  --accent-soft:rgba(147,185,214,.14);',
    '  --accent:#d4d4d4;\n  --on-accent:#121a21;\n  --accent-soft:rgba(212,212,212,.12);'],
  ['css/winter.css', '  --ice:#7e9db4;\n  --ice-soft:rgba(126,157,180,.16);',
    '  --ice:#bcbec0;\n  --ice-soft:rgba(188,190,192,.20);\n  --snow:#eef0f2;'],
  /* ---------- 雪＝白 ---------- */
  ['css/muse.css', '.lk-snowwin i{', '.lk-snowwin i{'],
  ['css/muse.css', '  background-color:var(--ice);opacity:var(--o,.6);', '  background-color:var(--snow);opacity:var(--o,.6);'],
  ['css/winter.css', '  background-color:var(--ice);\n  opacity:var(--o,.5);', '  background-color:var(--snow);\n  opacity:var(--o,.5);'],
];

let bad = 0;
for (const [file, from, to] of TABLE) {
  const p = path.join(ROOT, file);
  let src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次：' + file + '  ' + JSON.stringify(from.slice(0, 50))); bad++; continue; }
  fs.writeFileSync(p, src.replace(from, to), 'utf8');
  console.log('✓ ' + file + '  ' + JSON.stringify(from.slice(0, 46)));
}
console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
