/* 页面语法统一：页头、卡间距、脚注、卡层级（主卡 vs 次卡）
   跑法：node tools/_apply_page_grammar.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TABLE = [
  /* ---- 页头：字卡库的「书名行」改成标准页头（标题 22px ＋ 副标 12.5px 灰）---- */
  ['css/muse-views.css', '.lib-hd{display:flex;align-items:flex-end;gap:10px;padding:10px 0 4px}',
    '/* 页头区（2026-11-19 页面语法）：标题 22px 衬线 ＋ 一行副标，全站同一副。 */\n.lib-hd{display:flex;align-items:flex-end;gap:10px;padding:10px 0 4px}'],
  ['css/muse-views.css', '.lib-book small{\n  display:block;margin-top:7px;\n  font-family:var(--f-mono);font-size:9.5px;font-weight:400;letter-spacing:.12em;\n  color:var(--text-3);',
    '.lib-book small{\n  display:block;margin-top:6px;\n  font-family:var(--f-sans);font-size:var(--note-f);font-weight:400;letter-spacing:0;\n  color:var(--text-3);'],
  /* ---- 写信页：居中大标题 → 左对齐标准页头 ---- */
  ['css/muse-views.css', '.lt-title{\n  margin:12px 0 16px;text-align:center;\n  font-family:var(--f-serif);font-size:var(--title-size);font-weight:600;letter-spacing:var(--title-ls);text-indent:var(--title-ls);color:var(--text);\n}',
    '/* 页头（2026-11-19 页面语法）：与字卡库同一副——左对齐、22px 衬线。\n   原来这里是居中的 26px 大标题，是「每页自己起手」的典型。 */\n.lt-title{\n  margin:10px 0 16px;text-align:left;\n  font-family:var(--f-serif);font-size:var(--title-size);font-weight:600;letter-spacing:var(--title-ls);color:var(--text);\n}'],
  /* ---- 卡间距：全站一条刻度 ---- */
  ['css/muse-views.css', '.gp-scroll{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:12px var(--page-pad) var(--page-pad-b)}',
    '.gp-scroll{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:var(--gap-card);padding:12px var(--page-pad) var(--page-pad-b)}'],
  ['css/muse-views.css', '.bx-scroll{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:12px var(--page-pad) var(--page-pad-b)}',
    '.bx-scroll{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:var(--gap-card);padding:12px var(--page-pad) var(--page-pad-b)}'],
  ['css/muse-views.css', '.pf-tabs{\n  display:flex;gap:2px;margin:20px 0 0;padding:5px 3px;',
    '.pf-tabs{\n  display:flex;gap:2px;margin:var(--gap-card) 0 0;padding:5px 3px;'],
  ['css/muse-views.css', '.pf-duo{display:flex;gap:8px;margin-top:10px}', '.pf-duo{display:flex;gap:8px;margin-top:var(--gap-card)}'],
  ['css/muse-views.css', '.pf-pane{margin-top:18px;min-height:200px}', '.pf-pane{margin-top:var(--gap-card);min-height:200px}'],
  ['css/muse-views.css', '.pl-add{margin-top:16px}', '.pl-add{margin-top:var(--gap-card)}'],
  ['css/muse-views.css', '.pl-lib{margin-top:18px}', '.pl-lib{margin-top:var(--gap-card)}'],
  ['css/muse-views.css', '.pl-favlib{margin-top:10px}', '.pl-favlib{margin-top:var(--gap-card)}'],
  ['css/muse-views.css', '.lt-boxhd{display:flex;align-items:baseline;justify-content:space-between;margin-top:26px;padding-bottom:9px;border-bottom:1px solid var(--line-2)}',
    '.lt-boxhd{display:flex;align-items:baseline;justify-content:space-between;margin-top:var(--gap-sec);padding-bottom:9px;border-bottom:1px solid var(--edge-hair)}'],
  ['css/muse-views.css', '.lib-cats{\n  display:flex;align-items:flex-end;gap:2px;width:100%;margin:6px 0 0;padding:6px 2px 0;\n}',
    '.lib-cats{\n  display:flex;align-items:flex-end;gap:2px;width:100%;margin:0;padding:6px 2px 0;\n}'],
  /* ---- 字卡库：「＋ 新建分组」那枚 2px 圆角的文字链接 → 小胶囊档 ---- */
  ['css/muse-views.css', '.lib-new{\n  display:block;width:100%;margin:0;padding:12px;\n  appearance:none;cursor:pointer;border-radius:2px;\n  background:transparent;border:1px dashed var(--paper-line);',
    '/* 「＋ 新建分组」原来是一枚 2px 圆角的虚线文字链接——全站独一份的第四种按钮。\n   现在走小胶囊档（虚线边保留，说明它是「还没做」的那一枚）。 */\n.lib-new{\n  display:block;width:100%;margin:0;padding:var(--chip-p);\n  appearance:none;cursor:pointer;border-radius:999px;\n  background:transparent;border:1px dashed var(--edge-hair);'],
  /* ---- 页脚注：全站 12.5px 一档 ---- */
  ['css/muse-views.css', '.lib-hint{margin:12px 0 0;font-family:var(--f-sans);font-size:10px;line-height:1.85;color:var(--text-3)}',
    '.lib-hint{margin:var(--gap-card) 0 0;font-family:var(--f-sans);font-size:var(--note-f);line-height:1.75;color:var(--text-3)}'],
  /* ---- 卡层级：主卡 shadow-3，次卡 shadow-1（原来次卡也是 shadow-2，跟主卡一个分量）---- */
  ['css/muse-views.css', '.gp-chap{position:relative;background:var(--paper);border:1px solid var(--paper-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-2);padding:var(--pane-pad-sm)}',
    '/* 次卡：比主卡轻一档（--shadow-1），主卡是 --shadow-3 —— 层级靠影分，不靠大小。 */\n.gp-chap{position:relative;background:var(--paper);border:1px solid var(--edge-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-1);padding:var(--pane-pad-sm)}'],
  ['css/muse-views.css', '.bx-shop{position:relative;background:var(--paper);border:1px solid var(--paper-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-2);padding:var(--pane-pad-sm)}',
    '.bx-shop{position:relative;background:var(--paper);border:1px solid var(--edge-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-1);padding:var(--pane-pad-sm)}'],
  ['css/muse-views.css', '.bx-zone{position:relative;background:var(--paper);border:1px solid var(--paper-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-2);padding:var(--pane-pad-sm)}',
    '.bx-zone{position:relative;background:var(--paper);border:1px solid var(--edge-line);border-radius:var(--radius-paper);box-shadow:var(--shadow-1);padding:var(--pane-pad-sm)}'],
  ['css/muse-views.css', '.gp-hero{position:relative;padding:var(--pane-pad);border-radius:var(--radius-paper);background:var(--paper);border:1px solid var(--paper-line);box-shadow:var(--shadow-3),inset 0 1px 0 var(--paper-edge);min-height:200px;display:flex;flex-direction:column}',
    '.gp-hero{position:relative;padding:var(--pane-pad);border-radius:var(--radius-paper);background:var(--paper);border:1px solid var(--edge-line);box-shadow:var(--shadow-3),inset 0 1px 0 var(--edge-paper-hi);min-height:200px;display:flex;flex-direction:column}'],
  ['css/muse-views.css', '.bx-hero{position:relative;padding:var(--pane-pad);border-radius:var(--radius-paper);background:var(--paper);border:1px solid var(--paper-line);box-shadow:var(--shadow-3),inset 0 1px 0 var(--paper-edge);min-height:200px;display:flex;flex-direction:column}',
    '.bx-hero{position:relative;padding:var(--pane-pad);border-radius:var(--radius-paper);background:var(--paper);border:1px solid var(--edge-line);box-shadow:var(--shadow-3),inset 0 1px 0 var(--edge-paper-hi);min-height:200px;display:flex;flex-direction:column}'],
  ['css/muse-views.css', '.lt-paper{\n  position:relative;border-radius:var(--radius-paper);padding:var(--pane-pad);\n  background:var(--paper);border:1px solid var(--paper-line);\n  box-shadow:var(--shadow-2),inset 0 1px 0 var(--paper-edge);',
    '.lt-paper{\n  position:relative;border-radius:var(--radius-paper);padding:var(--pane-pad);\n  background:var(--paper);border:1px solid var(--edge-line);\n  box-shadow:var(--shadow-3),inset 0 1px 0 var(--edge-paper-hi);'],
  /* ---- 一起听：正在播那一块也给它一张纸（每页都该有主角）---- */
  ['css/muse-views.css', '.pl-now{text-align:center;padding:14px 0 6px}',
    '/* 正在播：主角卡（跟别页的头卡同一副）——以前这页一块纸都没有，\n   唱片浮在灰底上，跟别的页不在一个世界里。 */\n.pl-now{text-align:center;padding:var(--pane-pad);border-radius:var(--radius-paper);\n  background:var(--paper);border:1px solid var(--edge-line);\n  box-shadow:var(--shadow-3),inset 0 1px 0 var(--edge-paper-hi);}'],
];

let bad = 0;
for (const [file, from, to] of TABLE) {
  const p = path.join(ROOT, file);
  let src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log('✗ 命中 ' + n + ' 次：' + file + '  ' + JSON.stringify(from.slice(0, 58))); bad++; continue; }
  fs.writeFileSync(p, src.replace(from, to), 'utf8');
  console.log('✓ ' + JSON.stringify(from.slice(0, 54)));
}
console.log('\n未命中：' + bad + ' 条');
process.exit(bad ? 1 : 0);
