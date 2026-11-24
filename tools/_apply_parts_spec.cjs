/* 零件表收口：把各页自造的小按钮/胶囊/输入/行，统一到 themes.css 的零件变量。
   跑法：node tools/_apply_parts_spec.cjs
   表驱动：每条都写死「改成什么」与「期望命中几次」，多一次少一次都会报出来。 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TABLE = [
  /* ---- 小胶囊档：--chip-p 4px 11px / --chip-f 11px ---- */
  ['css/muse-views.css', '.stk-books button{\n  appearance:none;border:0;background:none;cursor:pointer;\n  padding:3px 9px;border-radius:999px;',
    '.stk-books button{\n  appearance:none;border:0;background:none;cursor:pointer;\n  padding:var(--chip-p);border-radius:999px;'],
  ['css/muse-views.css', '.cd-chips button{\n  flex:0 0 auto;appearance:none;cursor:pointer;\n  padding:4px 11px;border-radius:999px;',
    '.cd-chips button{\n  flex:0 0 auto;appearance:none;cursor:pointer;\n  padding:var(--chip-p);border-radius:999px;'],
  ['css/muse-views.css', '.pk-chip{\n  appearance:none;border:0;cursor:pointer;flex:0 0 auto;\n  padding:4px 11px;border-radius:999px;',
    '.pk-chip{\n  appearance:none;border:0;cursor:pointer;flex:0 0 auto;\n  padding:var(--chip-p);border-radius:999px;'],
  ['css/muse-views.css', '  border-radius:999px;padding:4px 12px;', '  border-radius:999px;padding:var(--chip-p);'],
  ['css/muse-views.css', '.bx-chip{border:1px solid var(--line-2);border-radius:999px;background:var(--sheet-bg);color:var(--text-3);font-family:var(--f-sans);font-size:11px;padding:4px 10px;cursor:pointer}',
    '.bx-chip{border:1px solid var(--line-2);border-radius:999px;background:var(--sheet-bg);color:var(--text-3);font-family:var(--f-sans);font-size:var(--chip-f);padding:var(--chip-p);cursor:pointer}'],
  ['css/muse-views.css', '.bx-chip.sm{font-size:10.5px;padding:3px 9px}', '/* .bx-chip.sm 的「更小一档」撤了：小胶囊全站只有一种规格 */'],
  ['css/muse-views.css', '  min-width:44px;padding:6px 12px;border-radius:999px;', '  min-width:44px;padding:var(--chip-p);border-radius:999px;'],
  ['css/muse-views.css', '  appearance:none;cursor:pointer;padding:5px 12px;border-radius:999px;white-space:nowrap;\n  border:1px solid var(--line-2);background:var(--card-2);color:var(--text-3);',
    '  appearance:none;cursor:pointer;padding:var(--chip-p);border-radius:999px;white-space:nowrap;\n  border:1px solid var(--line-2);background:var(--card-2);color:var(--text-3);font-size:var(--chip-f);'],
  ['css/muse-views.css', '  appearance:none;border:0;cursor:pointer;padding:5px 11px;border-radius:999px;\n  display:flex;align-items:center;gap:5px;',
    '  appearance:none;border:0;cursor:pointer;padding:var(--chip-p);border-radius:999px;\n  display:flex;align-items:center;gap:5px;font-size:var(--chip-f);'],
  ['css/muse-views.css', '.lt-mgmt button,.lt-mgmt .lt-import{\n  padding:6px 11px;border-radius:999px;cursor:pointer;',
    '.lt-mgmt button,.lt-mgmt .lt-import{\n  padding:var(--chip-p);border-radius:999px;cursor:pointer;font-size:var(--chip-f);'],
  ['css/muse-views.css', '  padding:6px 12px;border-radius:999px;cursor:pointer;\n  background:var(--card-2);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:11px;letter-spacing:.04em;color:var(--text-2);',
    '  padding:var(--chip-p);border-radius:999px;cursor:pointer;\n  background:var(--card-2);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:var(--chip-f);letter-spacing:.04em;color:var(--text-2);'],
  ['css/muse-views.css', '  padding:6px 12px;border-radius:999px;cursor:pointer;\n  background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:11.5px;letter-spacing:.04em;color:var(--text-3);',
    '  padding:var(--chip-p);border-radius:999px;cursor:pointer;\n  background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:var(--chip-f);letter-spacing:.04em;color:var(--text-3);'],
  ['css/muse-views.css', '  flex:1;padding:7px 0;text-align:center;border-radius:999px;cursor:pointer;\n  background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:11.5px;letter-spacing:.04em;color:var(--text-3);',
    '  flex:1;padding:var(--chip-p);text-align:center;border-radius:999px;cursor:pointer;\n  background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:var(--chip-f);letter-spacing:.04em;color:var(--text-3);'],
  ['css/muse-views.css', '.pl-cb.pl-mode,.pl-cb.pl-inv{', '.pl-cb.pl-mode,.pl-cb.pl-inv{'],
  /* ---- 输入档：--input-h 38 / --input-p 0 12px / --input-f 13.5 ---- */
  ['css/muse-views.css', '.lt-q{\n  flex:1;min-width:0;padding:8px 12px;border-radius:999px;\n  background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:12px;color:var(--text);outline:none;\n}',
    '/* 信箱的搜索框：走全站输入档（--input-*），不再自造一个胶囊形 */\n.lt-q{\n  flex:1;min-width:0;height:var(--input-h);padding:var(--input-p);border-radius:var(--radius-sm);\n  background:var(--field-bg);border:1px solid var(--edge-hair);\n  font-family:var(--f-sans);font-size:var(--input-f);color:var(--text);outline:none;\n}'],
  ['css/muse-views.css', '.lt-sel{\n  padding:8px 10px;border-radius:999px;background:var(--card);border:1px solid var(--line-2);\n  font-family:var(--f-sans);font-size:11px;color:var(--text-2);outline:none;\n}',
    '/* 下拉：与输入同一档（高度/内距/字号一致，只是框形不同） */\n.lt-sel{\n  height:var(--input-h);padding:0 10px;border-radius:var(--radius-sm);background:var(--field-bg);border:1px solid var(--edge-hair);\n  font-family:var(--f-sans);font-size:var(--input-f);color:var(--text-2);outline:none;\n}'],
  ['css/muse-views.css', '.pl-in{\n  flex:1;min-width:0;height:40px;padding:0 14px;\n  border:1px solid var(--line-2);border-radius:var(--radius-sm);',
    '.pl-in{\n  flex:1;min-width:0;height:var(--input-h);padding:var(--input-p);\n  border:1px solid var(--edge-hair);border-radius:var(--radius-sm);'],
  /* ---- 行档：--row-p 12px 14px ---- */
  ['css/muse-views.css', '  padding:13px 16px;border-radius:var(--radius-paper);', '  padding:var(--row-p);border-radius:var(--radius-paper);'],
  ['css/muse-views.css', '  display:flex;align-items:baseline;gap:10px;padding:10px 12px;\n  border-radius:var(--radius-paper);background:var(--paper);',
    '  display:flex;align-items:baseline;gap:10px;padding:var(--row-p);\n  border-radius:var(--radius-paper);background:var(--paper);'],
  /* ---- 主按钮档 ---- */
  ['css/muse-views.css', '.send.wide{\n  width:100%;height:46px;margin-top:14px;', '.send.wide{\n  width:100%;height:var(--btn-h);margin-top:14px;'],
  /* ---- 标签档（索引标签牌：纸方角，小一号）---- */
  ['css/muse-views.css', '.lib-catpick button{\n  appearance:none;cursor:pointer;border:0;padding:7px 12px;border-radius:2px;\n  background:var(--card-2);box-shadow:inset 0 0 0 1px var(--line-2);\n  font-family:var(--f-sans);font-size:11.5px;letter-spacing:.02em;color:var(--text-2);\n}',
    '/* 标签牌（凸在纸缘上的索引标签）：纸方角那一档，比小胶囊小一号 */\n.lib-catpick button{\n  appearance:none;cursor:pointer;border:0;padding:6px 10px;border-radius:var(--radius-paper);\n  background:var(--card-2);box-shadow:inset 0 0 0 1px var(--edge-hair);\n  font-family:var(--f-sans);font-size:11px;letter-spacing:.02em;color:var(--text-2);\n}'],
  /* ---- muse.css：把主规格改成引用零件变量 ---- */
  ['css/muse.css', '.pbtn{\n  appearance:none;border:0;cursor:pointer;border-radius:999px;\n  background:var(--tint);color:var(--text);\n  padding:9px 18px;font-size:12.5px;font-weight:600;letter-spacing:.06em;',
    '.pbtn{\n  appearance:none;border:0;cursor:pointer;border-radius:999px;\n  background:var(--tint);color:var(--text);\n  padding:var(--btn-p);font-size:var(--btn-f);font-weight:600;letter-spacing:.06em;'],
  ['css/muse.css', '.input{\n  width:100%;height:38px;padding:0 12px;border-radius:var(--radius-sm);\n  border:1px solid var(--line-2);background:var(--field-bg);outline:none;\n  font:inherit;font-size:13.5px;color:var(--text);',
    '.input{\n  width:100%;height:var(--input-h);padding:var(--input-p);border-radius:var(--radius-sm);\n  border:1px solid var(--edge-hair);background:var(--field-bg);outline:none;\n  font:inherit;font-size:var(--input-f);color:var(--text);'],
];

let bad = 0;
for (const [file, from, to] of TABLE) {
  const p = path.join(ROOT, file);
  let src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次（应为 1）：' + file + '  ' + JSON.stringify(from.slice(0, 56))); bad++; continue; }
  fs.writeFileSync(p, src.replace(from, to), 'utf8');
  console.log('✓ ' + file + '  ' + JSON.stringify(from.slice(0, 52)));
}
console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
