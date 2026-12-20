/* ===========================================================
   _smoke_ask_clear.cjs — 出题卷的快捷清空 ×（题目/答案右边）
   跑法：node tools/_smoke_ask_clear.cjs（需 8766 端口在跑）

   2026-11-19 用户「题目和答案右边没有快捷的×删除按钮」：
   题目横线得一枚 ×；答案稿纸同日二改成**一行一格**——
   行尾一枚 × 单删某一行，稿纸右上角那枚「清空全部」× 照旧。
   同日三改（用户「答案为什么不默认显示为3行，只留一行不方便」）：
   空稿纸默认摆三行占位（椰子鸡/寿司/随便煮点），不够三行补齐到三行。
   这一份量：

   1. 零件在位：#askQX（题目行）、#askOX（稿纸右上角）、#askRows（行格子）。
      两枚清空 × 开局都藏着；空稿纸三行占位、行尾 × 整排不露。
   2. × 是文字不是图标：textContent 就是「×」，里面没有 svg/img。
   3. 打字露面、擦掉藏回去：input 事件跟 × 的显隐联动。
   4. 点 × 真的擦：题目清空；「清空全部」把稿纸擦回默认三行空格，
      03 说明句落回「一行一个…」。
   5. 擦的是草稿不是摆设：打字 → 关面板 → 重开（字还在，补齐三行）→
      点 × → 关面板 → 重开（字没了，仍是三行）。
   6. 单独删一行：行尾 × 露面（空行也算真行），点某行 × 整行消失、
      焦点落到同位置的行、报数跟着减；删空了回默认三行。
   7. 行内回车：稿纸还有空格＝跳下一行；三行写满＝真加一行。
   8. 发送口径：补位的空行不算答案（opts 里只有写了字的行）。
   9. 形制：稿纸 position:relative（× 钉在纸边不出界）、行高 28px 一道横线。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-clear-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ac=' + token + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf('${token}') >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    const openPanel = `XZ.Ask.open(); (function(){ var bd = document.querySelector('.sheet-bd'); return !!bd && !!bd.querySelector('#askQ'); })()`;

    /* ---------- 1. 零件在位，开局都藏着 ---------- */
    console.log('\n[1] 面板零件：两枚清空 × ＋ 行格子');
    await ev(openPanel);
    const parts = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var qx = bd.querySelector('#askQX'), ox = bd.querySelector('#askOX');
      var rowsEl = bd.querySelector('#askRows');
      var hidden = function(el){ return !el || el.hidden || el.getBoundingClientRect().height === 0; };
      return {
        q: !!qx, o: !!ox, rows: !!rowsEl,
        qHidden: hidden(qx), oHidden: hidden(ox),
        nRows: rowsEl ? rowsEl.querySelectorAll('.ask-row').length : -1,
        rowXHidden: rowsEl ? hidden(rowsEl.querySelector('.ask-row-x')) : null,
        vals: rowsEl ? Array.prototype.map.call(rowsEl.querySelectorAll('.ask-row-in'), function (i) { return i.value; }) : [],
        ph: rowsEl ? Array.prototype.map.call(rowsEl.querySelectorAll('.ask-row-in'), function (i) { return i.placeholder || ''; }) : [],
        qText: qx ? qx.textContent : '',
        oText: ox ? ox.textContent : '',
        qIcon: qx ? qx.querySelectorAll('svg,img').length : -1,
        oIcon: ox ? ox.querySelectorAll('svg,img').length : -1,
        writeRel: getComputedStyle(bd.querySelector('.ask-write')).position
      };
    })()`);
    ok('题目行有 ×', parts.q);
    ok('稿纸右上角有 ×（清空全部）', parts.o);
    ok('行格子容器在位', parts.rows);
    ok('开局两枚清空 × 都藏着（空白横线上不摆误触陷阱）', parts.qHidden && parts.oHidden,
      JSON.stringify({ qx: parts.qHidden, ox: parts.oHidden }));
    ok('空稿纸默认摆三行（2026-11-19 用户「只留一行不方便」）', parts.nRows === 3, 'rows=' + parts.nRows);
    ok('三格都空、都印占位示例（椰子鸡/寿司/随便煮点）',
      parts.vals.join(',') === ',,' && parts.ph[0] === '椰子鸡' && parts.ph[1] === '寿司' && parts.ph[2] === '随便煮点',
      JSON.stringify({ vals: parts.vals, ph: parts.ph }));
    ok('空稿纸上行尾 × 也不露（没字可删，不摆误触陷阱）', parts.rowXHidden === true);
    ok('× 是文字「×」，不是矢量图标', parts.qText === '×' && parts.oText === '×' && parts.qIcon === 0 && parts.oIcon === 0,
      JSON.stringify({ q: parts.qText, o: parts.oText, icons: parts.qIcon + '/' + parts.oIcon }));
    ok('稿纸 position:relative（× 钉在纸边）', parts.writeRel === 'relative', parts.writeRel);
    const out1 = await ev(`XZ.closeSheet(); true`);

    /* ---------- 2. 显隐联动 ---------- */
    console.log('\n[2] 显隐联动');
    await ev(openPanel);
    const toggle = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      var qx = bd.querySelector('#askQX'), ox = bd.querySelector('#askOX');
      var re = bd.querySelector('#askRows');
      var vis = function(el){ return !el.hidden && el.getBoundingClientRect().height > 0; };
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      var out = {};
      q.value = '今晚吃什么？';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      out.qShow = vis(qx);
      out.oStillHidden = !vis(ox);
      var ins = re.querySelectorAll('.ask-row-in');
      setIn(ins[0], '火锅');
      out.rowXShow = !re.querySelector('.ask-row-x').hidden;
      out.emptyRowXShow = !re.querySelectorAll('.ask-row-x')[1].hidden && !re.querySelectorAll('.ask-row-x')[2].hidden;
      qx.click();
      out.qCleared = q.value === '';
      out.qRehidden = !vis(qx);
      out.qFocus = document.activeElement === q;
      out.rowStillThere = ins[0].value === '火锅';
      ox.click();
      out.oCleared = (function(){
        var now = re.querySelectorAll('.ask-row-in');
        return now.length === 3 && Array.prototype.every.call(now, function (i) { return i.value === ''; });
      })();
      out.oRehidden = !vis(ox);
      out.sub = bd.querySelector('#askOptsSub').textContent;
      return out;
    })()`);
    ok('题目打了字 → × 露面', toggle.qShow);
    ok('答案还空着 → 稿纸 × 不露', toggle.oStillHidden);
    ok('行里打了字 → 行尾 × 露面', toggle.rowXShow);
    ok('底下空行的 × 也跟着露面（稿纸不再全空）', toggle.emptyRowXShow);
    ok('点题目 × → 题目擦空、× 藏回、光标回到输入框', toggle.qCleared && toggle.qRehidden && toggle.qFocus,
      JSON.stringify({ cleared: toggle.qCleared, rehidden: toggle.qRehidden, focus: toggle.qFocus }));
    ok('点题目 × 不牵连答案', toggle.rowStillThere);
    ok('点清空全部 × → 稿纸擦回默认三行空格、× 藏回', toggle.oCleared && toggle.oRehidden,
      JSON.stringify({ cleared: toggle.oCleared, rehidden: toggle.oRehidden }));
    ok('03 说明句落回「一行一个…」，不卡在报数', /一行一个/.test(toggle.sub) && !/已写/.test(toggle.sub), toggle.sub);
    await ev(`XZ.closeSheet(); true`);

    /* ---------- 3. 草稿真的被擦了：关掉重开见分晓 ---------- */
    console.log('\n[3] 草稿真的被擦了（关面板重开对照）');
    /* 先打字 → 关 → 重开：字还在（草稿机制没被这次改动弄坏） */
    await ev(openPanel);
    const draftKeeps = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      var re = bd.querySelector('#askRows');
      q.value = '草稿还在吗'; q.dispatchEvent(new Event('input', { bubbles: true }));
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      /* 开局就有三行：直接写前两行，不用再借「加一行」 */
      setIn(re.querySelector('.ask-row-in'), '在');
      setIn(re.querySelectorAll('.ask-row-in')[1], '在');
      XZ.closeSheet();
      XZ.Ask.open();
      var bd2 = document.querySelector('.sheet-bd');
      var re2 = bd2.querySelector('#askRows');
      var vals = Array.prototype.map.call(re2.querySelectorAll('.ask-row-in'), function (i) { return i.value; });
      return {
        q: bd2.querySelector('#askQ').value,
        vals: vals,
        qxVis: !bd2.querySelector('#askQX').hidden,
        oxVis: !bd2.querySelector('#askOX').hidden,
        ox2: Array.prototype.map.call(re2.querySelectorAll('.ask-row-x'), function (x) { return !x.hidden; })
      };
    })()`);
    ok('重开面板：草稿字还在（补齐成三行稿纸，不缩回孤线）',
      draftKeeps.q === '草稿还在吗' && draftKeeps.vals.join('|') === '在|在|',
      JSON.stringify({ q: draftKeeps.q, vals: draftKeeps.vals }));
    ok('重开面板：带着字的 × 跟着露面', draftKeeps.qxVis && draftKeeps.oxVis,
      JSON.stringify({ qx: draftKeeps.qxVis, ox: draftKeeps.oxVis }));
    ok('重开面板：三行的行尾 × 都跟着露面', draftKeeps.ox2.length === 3 && draftKeeps.ox2.every(Boolean),
      JSON.stringify(draftKeeps.ox2));
    /* 再点两枚清空 × → 关 → 重开：字没了 */
    const draftWiped = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askQX').click();
      bd.querySelector('#askOX').click();
      XZ.closeSheet();
      XZ.Ask.open();
      var bd2 = document.querySelector('.sheet-bd');
      var re2 = bd2.querySelector('#askRows');
      var vals = Array.prototype.map.call(re2.querySelectorAll('.ask-row-in'), function (i) { return i.value; });
      var out = {
        q: bd2.querySelector('#askQ').value,
        vals: vals,
        qxHidden: bd2.querySelector('#askQX').hidden,
        oxHidden: bd2.querySelector('#askOX').hidden
      };
      XZ.closeSheet();
      return out;
    })()`);
    ok('× 擦过 → 重开面板：题目没了', draftWiped.q === '', JSON.stringify(draftWiped.q));
    ok('× 擦过 → 重开面板：答案没了（回到默认三行空格）',
      draftWiped.vals.length === 3 && draftWiped.vals.every(function (v) { return v === ''; }),
      JSON.stringify(draftWiped.vals));
    ok('× 擦过 → 重开面板：两枚清空 × 又藏回去', draftWiped.qxHidden && draftWiped.oxHidden,
      JSON.stringify({ qx: draftWiped.qxHidden, ox: draftWiped.oxHidden }));

    /* ---------- 4. 单独删一行（2026-11-19 用户要的） ---------- */
    console.log('\n[4] 行尾 × 单删某一行');
    await ev(openPanel);
    const delRow = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var re = bd.querySelector('#askRows');
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      setIn(re.querySelector('.ask-row-in'), '椰子鸡');
      setIn(re.querySelectorAll('.ask-row-in')[1], '寿司');
      var out = {};
      out.emptyRowX = !re.querySelectorAll('.ask-row-x')[2].hidden;   /* 第三行空着，行尾 × 也露面 */
      out.sub = bd.querySelector('#askOptsSub').textContent;
      re.querySelectorAll('.ask-row-x')[1].click();        /* 删掉第二行（有字的） */
      var ins2 = re.querySelectorAll('.ask-row-in');
      out.afterDel = Array.prototype.map.call(ins2, function (i) { return i.value; });
      out.focusBack = document.activeElement === ins2[1];  /* 焦点落到同位置的行 */
      out.subAfter = bd.querySelector('#askOptsSub').textContent;
      out.lastX = !re.querySelector('.ask-row-x').hidden;  /* 剩下的行有字，× 还在 */
      re.querySelector('.ask-row-x').click();              /* 再删这唯一一行有字的 */
      var ins3 = re.querySelectorAll('.ask-row-in');
      out.solo = Array.prototype.map.call(ins3, function (i) { return i.value; });
      out.soloXHidden = re.querySelector('.ask-row-x').hidden;  /* 空稿纸 → × 藏回 */
      return out;
    })()`);
    ok('空行的行尾 × 也露面（空行是真行，能删）', delRow.emptyRowX === true);
    ok('报数只数非空行', /已写 2 个/.test(delRow.sub), delRow.sub);
    ok('点第二行 × → 整行消失', delRow.afterDel.join('|') === '椰子鸡|',
      JSON.stringify(delRow.afterDel));
    ok('删完焦点落回同位置的行', delRow.focusBack === true);
    ok('报数跟着减', /已写 1 个/.test(delRow.subAfter), delRow.subAfter);
    ok('剩下的行有字 → 行尾 × 还在', delRow.lastX === true, JSON.stringify(delRow.lastX));
    ok('删掉最后有字的行 → 回默认三行空稿纸、行尾 × 藏回',
      delRow.solo.length === 3 && delRow.solo.every(function (v) { return v === ''; }) && delRow.soloXHidden === true,
      JSON.stringify({ solo: delRow.solo, xHidden: delRow.soloXHidden }));
    await ev(`XZ.closeSheet(); true`);

    /* ---------- 5. 行内回车＝下一行／真加一行 ---------- */
    console.log('\n[5] 行内回车');
    await ev(openPanel);
    const enterAdd = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var re = bd.querySelector('#askRows');
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      var ins = re.querySelectorAll('.ask-row-in');
      setIn(ins[0], '火锅');
      ins[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      var after = re.querySelectorAll('.ask-row-in');
      var out = { jump: { n: after.length, focus1: document.activeElement === after[1], first: after[0].value } };
      /* 三行都写了字再回车，才是真加一行 */
      setIn(after[1], '寿司');
      setIn(re.querySelectorAll('.ask-row-in')[2], '烧烤');
      re.querySelectorAll('.ask-row-in')[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      var after2 = re.querySelectorAll('.ask-row-in');
      out.add = { n: after2.length, focusNew: document.activeElement === after2[3], first: after2[0].value };
      return out;
    })()`);
    ok('末行还有空格时回车＝光标跳下一行（不加行）',
      enterAdd.jump.n === 3 && enterAdd.jump.focus1 && enterAdd.jump.first === '火锅',
      JSON.stringify(enterAdd.jump));
    ok('三行写满再回车 → 真的多出第四行',
      enterAdd.add.n === 4 && enterAdd.add.focusNew && enterAdd.add.first === '火锅',
      JSON.stringify(enterAdd.add));
    await ev(`XZ.closeSheet(); true`);

    /* ---------- 6. 多行粘贴：整段答案清单贴进来 ---------- */
    console.log('\n[6] 多行粘贴');
    await ev(openPanel);
    const paste = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askQX').click();
      bd.querySelector('#askOX').click();     /* 先擦掉上一节留下的草稿再量 */
      var re = bd.querySelector('#askRows');
      var dt = new DataTransfer();
      dt.setData('text/plain', '椰子鸡\\n寿司\\n烧烤\\n');   /* 尾巴带回车：要抖掉 */
      var p = new Event('paste', { bubbles: true, cancelable: true });
      p.clipboardData = dt;
      re.querySelector('.ask-row-in').dispatchEvent(p);
      var ins = re.querySelectorAll('.ask-row-in');
      return {
        prevented: p.defaultPrevented,
        vals: Array.prototype.map.call(ins, function (i) { return i.value; }),
        ox: !bd.querySelector('#askOX').hidden,
        sub: bd.querySelector('#askOptsSub').textContent
      };
    })()`);
    ok('paste 事件被接住（不让浏览器把换行掐掉）', paste.prevented === true);
    ok('整段粘贴 → 按行摊开、尾巴回车不摊出空行',
      paste.vals.join('|') === '椰子鸡|寿司|烧烤||', JSON.stringify(paste.vals));
    ok('粘贴后稿纸 × 露面、报数 3 个', paste.ox && /已写 3 个/.test(paste.sub),
      JSON.stringify({ ox: paste.ox, sub: paste.sub }));
    /* 光标夹在字中间粘贴：粘贴点前后的字都要保住 */
    await ev(openPanel);
    const paste2 = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askQX').click();
      bd.querySelector('#askOX').click();     /* 先擦掉上一节留下的草稿再量 */
      var re = bd.querySelector('#askRows');
      var inp = re.querySelector('.ask-row-in');
      inp.value = '吃X？';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.setSelectionRange(1, 1);   /* 光标夹在「吃」和「X」中间 */
      var dt = new DataTransfer();
      dt.setData('text/plain', 'A\\nB');
      var p = new Event('paste', { bubbles: true, cancelable: true });
      p.clipboardData = dt;
      inp.dispatchEvent(p);
      var ins = re.querySelectorAll('.ask-row-in');
      var first = re.querySelector('.ask-row-in');
      return {
        vals: Array.prototype.map.call(ins, function (i) { return i.value; }),
        focused: document.activeElement === first,
        caret: first.selectionStart
      };
    })()`);
    ok('光标夹在字中间粘贴 → 前后都保留', paste2.vals.join('|') === '吃AX？|B||',
      JSON.stringify(paste2.vals));
    ok('贴完光标回到那一行、停在贴入文字之后', paste2.focused && paste2.caret === 2,
      JSON.stringify({ focused: paste2.focused, caret: paste2.caret }));

    /* ---------- 7. 稿纸形制 ---------- */
    console.log('\n[7] 稿纸形制');
    await ev(openPanel);
    const bounds = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var re = bd.querySelector('#askRows');
      var inp = re.querySelector('.ask-row-in');
      inp.value = '一行比较长的答案看看首行会不会顶到右上角那枚×底下';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      var ox = bd.querySelector('#askOX');
      var wr = bd.querySelector('.ask-write').getBoundingClientRect();
      var or = ox.getBoundingClientRect();
      var row = re.querySelector('.ask-row');
      var rx = re.querySelector('.ask-row-x').getBoundingClientRect();
      var rs = getComputedStyle(row);
      var inpS = getComputedStyle(re.querySelector('.ask-row-in'));
      return {
        inside: or.right <= wr.right + 1 && or.top >= wr.top - 1, w: wr.width,
        rowH: row.getBoundingClientRect().height,
        line: rs.borderBottomWidth,
        inpFont: inpS.fontFamily, inpResize: inpS.resize,
        xOverlap: !(or.right <= rx.left || rx.right <= or.left || or.bottom <= rx.top || rx.bottom <= or.top),
        xGap: +(or.left - rx.right).toFixed(1),
        padR: parseFloat(getComputedStyle(bd.querySelector('.ask-write')).paddingRight)
      };
    })()`);
    ok('清空 × 完整落在稿纸框里', bounds.inside, JSON.stringify(bounds));
    ok('首行 × 与右上角「清空全部」× 不重叠（2026-12-20 用户报重叠）',
      bounds.xOverlap === false && bounds.xGap >= 2 && bounds.padR >= 34,
      JSON.stringify({ xOverlap: bounds.xOverlap, xGap: bounds.xGap, padR: bounds.padR }));
    ok('行高 28px 一道细横线（旧稿纸的节奏；1px 在高分屏会取整到 0.67）',
      Math.abs(bounds.rowH - 28) < 1.5 && parseFloat(bounds.line) >= 0.5 && parseFloat(bounds.line) < 2,
      JSON.stringify({ rowH: bounds.rowH, line: bounds.line }));
    ok('行输入格没有 resize 把手', bounds.inpResize === 'none', bounds.inpResize);
    await ev(`XZ.closeSheet(); true`);

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
