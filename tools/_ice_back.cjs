/* ===========================================================
   _ice_back.cjs — 把「冰与雪」还给冰蓝（2026-11-19 晚，用户：「开屏雪花，
   和下雪的雪花肯定是冰蓝色啊」）
   三路分清：
     · --ice   冰蓝：开屏冰晶、雪花字、霜角 —— 冰的东西就是冰蓝
     · --snow  冰蓝：飘落的雪花
     · --frost 浅灰：卡片上的霜边／装订线／光圈 —— 是痕，不是冰
     · 控件   一律无蓝（上一轮已做完）
   =========================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TABLE = [
  /* ---------- 变量 ---------- */
  ['css/themes.css',
    '  /* 霜与边饰：浅灰（原来那支冰蓝）。雪是白，霜是灰。 */\n  --ice:#c9cbcd;\n  --ice-soft:rgba(201,203,205,.20);\n  --snow:#f7f8f9;          /* 雪：白 */',
    '  /* 冰与雪：冰蓝（用户 2026-11-19 晚：「开屏雪花，和下雪的雪花\n     肯定是冰蓝色啊」）。冰的东西就是冰蓝，别归灰。 */\n  --ice:#7c9cb6;\n  --ice-soft:rgba(124,156,182,.16);\n  --snow:#7c9cb6;          /* 雪：冰蓝 */\n  --frost:#c9cbcd;         /* 霜边／装订线／光圈：浅灰（是痕，不是冰） */'],
  ['css/themes.css',
    '  /* 夜里的霜与边饰：浅灰（原来那支冰蓝）。雪夜里也是白的。 */\n  --ice:#bcbec0;\n  --ice-soft:rgba(188,190,192,.20);\n  --snow:#eef0f2;          /* 雪：白 */',
    '  /* 夜里：冰蓝要亮一档才看得见。 */\n  --ice:#93b6d1;\n  --ice-soft:rgba(147,182,209,.16);\n  --snow:#93b6d1;\n  --frost:#bcbec0;'],
  ['css/winter.css',
    '  --frost:#f6f6f6;\n  --frost-line:#dcdede;\n  --ice:#cdcfd1;          /* 霜与边饰：浅灰 */\n  --ice-soft:rgba(205,207,209,.20);\n  --snow:#f8f9fa;          /* 雪：白 */',
    '  --frost:#cdcfd1;         /* 霜边／装订线：浅灰 */\n  --frost-line:#dcdede;\n  --ice:#8aa7bd;          /* 冰：冰蓝（开屏冰晶、霜角、雪花字） */\n  --ice-soft:rgba(138,167,189,.16);\n  --snow:#8aa7bd;          /* 雪：冰蓝 */'],
  ['css/winter.css',
    '  --frost:#232323;\n  --frost-line:rgba(205,207,209,.24);\n  --ice:#bcbec0;\n  --ice-soft:rgba(188,190,192,.20);\n  --snow:#eef0f2;          /* 雪：白 */',
    '  --frost:#bcbec0;\n  --frost-line:rgba(205,207,209,.24);\n  --ice:#7e9db4;\n  --ice-soft:rgba(126,157,180,.16);\n  --snow:#7e9db4;          /* 雪：冰蓝 */'],
  /* ---------- muse-views.css：卡片上的霜边/装订线/光圈 → 浅灰 ---------- */
  ['css/muse-views.css', '.pf-dc.on{box-shadow:inset 0 0 0 1.5px var(--ice),var(--shadow-1),inset 0 1px 0 var(--paper-edge)}',
    '.pf-dc.on{box-shadow:inset 0 0 0 1.5px var(--frost),var(--shadow-1),inset 0 1px 0 var(--paper-edge)}'],
  ['css/muse-views.css', 'color:var(--text);border:1px solid var(--ice);border-radius:999px;padding:1px 6px}',
    'color:var(--text);border:1px solid var(--frost);border-radius:999px;padding:1px 6px}'],
  ['css/muse-views.css', '.gp-c.both{box-shadow:inset 0 0 0 1px var(--ice)}', '.gp-c.both{box-shadow:inset 0 0 0 1px var(--frost)}'],
  ['css/muse-views.css', '.glyph-card.g-flash{box-shadow:var(--shadow-1),inset 0 0 0 1px var(--ice)}',
    '.glyph-card.g-flash{box-shadow:var(--shadow-1),inset 0 0 0 1px var(--frost)}'],
  ['css/muse-views.css', '.gp-c:hover{border-color:color-mix(in srgb,var(--ice) 55%,transparent)}',
    '.gp-c:hover{border-color:color-mix(in srgb,var(--frost) 55%,transparent)}'],
  ['css/muse-views.css', '.bx-c.both{box-shadow:inset 0 0 0 1px var(--ice)}', '.bx-c.both{box-shadow:inset 0 0 0 1px var(--frost)}'],
  ['css/muse-views.css', '.box-card.h-flash{box-shadow:var(--shadow-1),inset 0 0 0 1px var(--ice)}',
    '.box-card.h-flash{box-shadow:var(--shadow-1),inset 0 0 0 1px var(--frost)}'],
  /* ---------- muse.css：空态轮廓转浅灰；按钮转墨 ---------- */
  ['css/muse.css', '  border:1px solid color-mix(in srgb,var(--ice) 62%,transparent);\n  background:linear-gradient(color-mix(in srgb,var(--ice) 42%,transparent),transparent)',
    '  border:1px solid color-mix(in srgb,var(--frost) 62%,transparent);\n  background:linear-gradient(color-mix(in srgb,var(--frost) 42%,transparent),transparent)'],
  ['css/muse.css', 'background:var(--card-2);color:var(--ice);', 'background:var(--card-2);color:var(--text-2);'],
  ['css/muse.css', '.snowbtn.on{color:var(--text);border-color:var(--ice);background:var(--tint)}',
    '.snowbtn.on{color:var(--text);border-color:var(--text-3);background:var(--tint)}'],
  ['css/muse.css', '.lk-snowwin.on{opacity:1;border-color:var(--ice)}', '.lk-snowwin.on{opacity:1;border-color:var(--text-3)}'],
];

let bad = 0;
for (const [file, from, to] of TABLE) {
  const p = path.join(ROOT, file);
  let src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次：' + file + '  ' + JSON.stringify(from.trim().slice(0, 46))); bad++; continue; }
  fs.writeFileSync(p, src.replace(from, to), 'utf8');
  console.log('✓ ' + file + '  ' + JSON.stringify(from.trim().slice(0, 42)));
}

/* muse-views.css 里剩下的零散 --ice（装订线、短横）也一并转浅灰 */
const mv = path.join(ROOT, 'css/muse-views.css');
let s = fs.readFileSync(mv, 'utf8');
const before = (s.match(/var\(--ice\)/g) || []).length;
s = s.replace(/var\(--ice\)/g, 'var(--frost)');
fs.writeFileSync(mv, s, 'utf8');
console.log('✓ muse-views.css 剩余 --ice → --frost：' + before + ' 处');

console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
