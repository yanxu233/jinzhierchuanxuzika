/* 影与线收口（第二步）：把 css 里剩下的硬编码 rgba 换成 token。
   跑法：node tools/_apply_shadow_edge_spec.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TABLE = [
  /* ---------- muse-views.css ---------- */
  ['css/muse-views.css', '  appearance:none;border:1px solid rgba(255,255,255,.62);\n  background:var(--solid);color:#3f3f3f;\n  box-shadow:0 4px 14px rgba(32,32,32,.16);',
    '  appearance:none;border:1px solid var(--edge-lit);\n  background:var(--solid);color:#3f3f3f;\n  box-shadow:var(--shadow-float);'],
  ['css/muse-views.css', '@media (hover:hover){.cx-fab:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(32,32,32,.18),0 0 0 3px var(--accent-soft)}}',
    '@media (hover:hover){.cx-fab:hover{transform:translateY(-1px);box-shadow:var(--shadow-float),var(--shadow-ring)}}'],
  ['css/muse-views.css', '@media (hover:hover){html[data-theme="night"] .cx-fab:hover{box-shadow:0 6px 16px rgba(0,0,0,.4),0 0 0 3px var(--accent-soft)}}',
    '@media (hover:hover){html[data-theme="night"] .cx-fab:hover{box-shadow:var(--shadow-float),var(--shadow-ring)}}'],
  ['css/muse-views.css', '  border-color:rgba(255,255,255,.16);color:var(--text);', '  border-color:var(--edge-lit-soft);color:var(--text);'],
  ['css/muse-views.css', '  box-shadow:0 2px 6px rgba(32,32,32,.08);\n}', '  box-shadow:var(--shadow-sm);\n}'],
  ['css/muse-views.css', '@media (hover:hover){.cx-ava:hover{transform:translateY(-1px);box-shadow:0 4px 12px rgba(32,32,32,.16),0 0 0 3px var(--accent-soft)}}',
    '@media (hover:hover){.cx-ava:hover{transform:translateY(-1px);box-shadow:var(--shadow-float),var(--shadow-ring)}}'],
  ['css/muse-views.css', 'html[data-theme="night"] .cx-ava{box-shadow:0 2px 6px rgba(0,0,0,.35)}',
    'html[data-theme="night"] .cx-ava{box-shadow:var(--shadow-sm)}'],
  ['css/muse-views.css', '@media (hover:hover){html[data-theme="night"] .cx-ava:hover{box-shadow:0 4px 12px rgba(0,0,0,.45),0 0 0 3px var(--accent-soft)}}',
    '@media (hover:hover){html[data-theme="night"] .cx-ava:hover{box-shadow:var(--shadow-float),var(--shadow-ring)}}'],
  ['css/muse-views.css', '.cx-name.cs-on:active{box-shadow:0 1px 3px rgba(32,32,32,.12);transform:translateY(1px)}',
    '.cx-name.cs-on:active{box-shadow:var(--shadow-knob);transform:translateY(1px)}'],
  ['css/muse-views.css', '.msg-bubble.divine .dart{display:block;width:56px;flex:0 0 56px;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.18)}',
    '.msg-bubble.divine .dart{display:block;width:56px;flex:0 0 56px;border-radius:6px;box-shadow:var(--shadow-sm)}'],
  ['css/muse-views.css', '[data-qstyle="2"] .msg-bubble .msg-quote{padding:5px 9px;background:rgba(128,128,128,.08);background:color-mix(in srgb, currentColor 9%, transparent);border-radius:6px}',
    '[data-qstyle="2"] .msg-bubble .msg-quote{padding:5px 9px;background:color-mix(in srgb, currentColor 9%, transparent);border-radius:6px}'],
  ['css/muse-views.css', '  --ak-line-2:rgba(32,32,32,.22);       /* 需要看清的那几道：题目横线、选中线 */\n  --ak-tint:rgba(32,32,32,.055);        /* 选中底色：中性灰，不带色相（原来是一档淡冰蓝） */',
    '  --ak-line-2:var(--edge-strong);     /* 需要看清的那几道：题目横线、选中线 */\n  --ak-tint:var(--edge-soft);          /* 选中底色：中性灰，不带色相（原来是一档淡冰蓝） */'],
  ['css/muse-views.css', '  --ak-line-2:rgba(232,232,232,.34);\n  --ak-tint:rgba(255,255,255,.10);      /* 夜里：亮一档的中性灰 */',
    '  --ak-line-2:var(--edge-strong);\n  --ak-tint:var(--edge-soft);           /* 夜里：亮一档的中性灰 */'],
  ['css/muse-views.css', '  background:rgba(26,26,26,.55);color:#fff;font-size:10.5px;', '  background:var(--scrim-label);color:#fff;font-size:10.5px;'],
  ['css/muse-views.css', 'html[data-theme="night"] .rp-card.has-cover::before{background:rgba(30,30,30,.74)}',
    'html[data-theme="night"] .rp-card.has-cover::before{background:var(--scrim-strong)}'],
  ['css/muse-views.css', '  background:rgba(30,30,30,.40);', '  background:var(--scrim);'],
  ['css/muse-views.css', '  box-shadow:18px 0 50px rgba(32,32,32,.24);', '  box-shadow:var(--shadow-side);'],
  ['css/muse-views.css', '.ent .pic{position:absolute;top:14px;right:14px;width:32px;height:32px;border-radius:50%;overflow:hidden;box-shadow:0 2px 8px rgba(32,32,32,.18)}',
    '.ent .pic{position:absolute;top:14px;right:14px;width:32px;height:32px;border-radius:50%;overflow:hidden;box-shadow:var(--shadow-2)}'],
  ['css/muse-views.css', '  background:rgba(22,22,22,.38);', '  background:var(--scrim-soft);'],
  ['css/muse-views.css', '  box-shadow:0 0 0 1px var(--line-2),0 6px 18px rgba(32,32,32,.10);', '  box-shadow:0 0 0 1px var(--edge-hair),var(--shadow-2);'],
  ['css/muse-views.css', '  box-shadow:var(--shadow-2),inset 0 0 0 1px rgba(255,255,255,.18);', '  box-shadow:var(--shadow-2),inset 0 0 0 1px var(--edge-lit-soft);'],
  ['css/muse-views.css', '  box-shadow:0 10px 28px rgba(32,32,32,.16),0 1px 3px rgba(32,32,32,.08),inset 0 1px 0 var(--paper-edge);',
    '  box-shadow:var(--shadow-float),var(--shadow-1),inset 0 1px 0 var(--edge-paper-hi);'],
  ['css/muse-views.css', '  box-shadow:0 14px 34px rgba(32,32,32,.18),0 0 0 4px var(--paper-edge);',
    '  box-shadow:var(--shadow-float),0 0 0 4px var(--edge-paper-hi);'],
  ['css/muse-views.css', '  background:var(--paper);box-shadow:0 1px 4px rgba(0,0,0,.25),inset 0 0 0 2px var(--text-2)}',
    '  background:var(--paper);box-shadow:var(--shadow-knob),inset 0 0 0 2px var(--text-2)}'],
  ['css/muse-views.css', '  background:var(--paper);box-shadow:0 1px 4px rgba(0,0,0,.25),inset 0 0 0 2px var(--text-2);',
    '  background:var(--paper);box-shadow:var(--shadow-knob),inset 0 0 0 2px var(--text-2);'],
  ['css/muse-views.css', '  background:rgba(30,30,30,.42);', '  background:var(--scrim);'],
  /* ---------- muse.css ---------- */
  ['css/muse.css', '  background:rgba(24,24,24,.52);color:#fff;font-size:12px;line-height:1;', '  background:var(--scrim-badge);color:#fff;font-size:12px;line-height:1;'],
  ['css/muse.css', '  background:rgba(30,30,30,.42);animation:ovin .2s ease;', '  background:var(--scrim);animation:ovin .2s ease;'],
  ['css/muse.css', '  box-shadow:0 -18px 46px rgba(32,32,32,.24);', '  box-shadow:var(--shadow-rise);'],
  ['css/muse.css', '  box-shadow:inset 0 0 0 1px rgba(0,0,0,.13);', '  box-shadow:inset 0 0 0 1px var(--edge-dark);'],
  ['css/muse.css', '    radial-gradient(120% 60% at 50% -10%, rgba(120,150,180,.14), rgba(0,0,0,0) 70%),',
    '    radial-gradient(120% 60% at 50% -10%, color-mix(in srgb, var(--ice) 22%, transparent), rgba(0,0,0,0) 70%),'],
  ['css/muse.css', '  background:rgba(30,30,30,.44);animation:ovin .18s ease;padding:20px;', '  background:var(--scrim-soft);animation:ovin .18s ease;padding:20px;'],
  ['css/muse.css', '  background:rgba(32,32,32,.92);color:#fff;', '  background:var(--scrim-toast);color:#fff;'],
  ['css/muse.css', '  box-shadow:0 8px 24px rgba(24,24,24,.25);', '  box-shadow:var(--shadow-float);'],
  /* ---------- themes.css：补一枚更浓的纱 ---------- */
  ['css/themes.css', '  --scrim:rgba(30,30,30,.42);\n  --scrim-soft:rgba(30,30,30,.28);',
    '  --scrim:rgba(30,30,30,.42);\n  --scrim-soft:rgba(30,30,30,.28);\n  --scrim-strong:rgba(30,30,30,.74);   /* 压住底图的那种浓纱（红包卡封面） */'],
];

let bad = 0;
for (const [file, from, to] of TABLE) {
  const p = path.join(ROOT, file);
  let src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次：' + file + '  ' + JSON.stringify(from.slice(0, 60))); bad++; continue; }
  fs.writeFileSync(p, src.replace(from, to), 'utf8');
  console.log('✓ ' + file + '  ' + JSON.stringify(from.slice(0, 56)));
}
console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
