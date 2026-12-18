/* ===========================================================
   _smoke_ask_batch.cjs — 提问面板·答案批量导入
   跑法：node tools/_smoke_ask_batch.cjs（需 8766 端口在跑）

   2026-12-04 用户「提问功能里答案，无法选择批量导入答案，一行一个」：
   多行粘贴摊行（2026-11-19）一直活着，但入口藏在「粘进某一行」这个
   动作里看不见。这轮给 03 答案区补一枚显式入口「批量导入」——点开
   稿纸让位给一块 textarea（一行一个），导入按换行拆回稿纸行。

   这一份量：
   1. 面板静态：入口「批量导入」在、批量块默认收着。
   2. 点开：textarea 露出、稿纸真隐藏（display:none——hidden 属性会被
      .ask-rows 的 flex 压掉，CSS v338 专门补了这条）、现有答案回填。
   3. 导入 4 行（带 \r\n、尾空行、行首尾空格）：拆回稿纸 4 行、
      报数「已写 4 个」、批量块收回。
   4. 发送落盘：opts 顺序与导入一致。
   5. 取消：textarea 改了不导入，点取消稿纸原样。
   6. 空内容点导入＝取消，稿纸原样。
   7. 反向对照 ×3（判据必须翻红，防量具空转）：
      R1 摘掉入口按钮（模拟旧版没有批量入口）→「入口在」翻红；
      R2 批量态注入 flex!important 样式（模拟 hidden 被压掉）→
         「批量态稿纸不可见」翻红；
      R3 捕获阶段吞掉导入键的 click（模拟导入失灵）→「导入拆行」翻红。
   8. 零异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-ask-batch-' + Date.now());
process.on('exit', function () {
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
    '--disable-extensions',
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_batch=' + token + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf('${token}') >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* 判据集中成可复用的函数：反向对照要拿同一把尺量出红来 */
    const ENTRY_Q = `!!document.querySelector('.sheet-bd #askBatchBtn')`;
    const SHEET_HIDDEN_Q = `(function(){
      var el = document.querySelector('.sheet-bd #askRows');
      if (!el) return false;
      return el.hidden && getComputedStyle(el).display === 'none';
    })()`;

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* ---------- 1. 静态：入口在、批量块默认收着 ---------- */
    console.log('\n[1] 面板静态：入口与批量块');
    const st = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      return {
        entry: ${ENTRY_Q},
        entryTx: (bd.querySelector('#askBatchBtn') || {}).textContent || '',
        boxHidden: !!bd.querySelector('#askBatch').hidden,
        rowsShown: !bd.querySelector('#askRows').hidden
      };
    })()`);
    ok('「批量导入」入口在', st.entry);
    ok('入口文案写明「一行一个」', /批量导入/.test(st.entryTx) && /一行一个/.test(st.entryTx), st.entryTx);
    ok('批量块默认收着', st.boxHidden === true);
    ok('默认还是稿纸（一行一格）', st.rowsShown === true);

    /* ---------- 2. 点开：textarea 露、稿纸真隐藏、现有答案回填 ---------- */
    console.log('\n[2] 批量态：稿纸让位、现有答案回填');
    const op = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      /* 先手写两行进稿纸，验证回填不丢已写的字 */
      var ins = bd.querySelectorAll('#askRows .ask-row-in');
      ins[0].value = '回填甲';
      ins[0].dispatchEvent(new Event('input', { bubbles: true }));
      ins[1].value = '回填乙';
      ins[1].dispatchEvent(new Event('input', { bubbles: true }));
      bd.querySelector('#askBatchBtn').click();
      var ta = bd.querySelector('#askBatchTa');
      return {
        boxShown: !bd.querySelector('#askBatch').hidden,
        sheetHidden: ${SHEET_HIDDEN_Q},
        addRowHidden: bd.querySelector('#askAddRow').hidden,
        entryHidden: bd.querySelector('#askBatchBtn').hidden,
        backfill: ta.value,
        focused: document.activeElement === ta
      };
    })()`);
    ok('点开：批量块露出', op.boxShown === true);
    ok('批量态稿纸真隐藏（hidden ＋ display:none）', op.sheetHidden === true);
    ok('「加一行」按钮批量态收起', op.addRowHidden === true);
    ok('入口自己批量态收起', op.entryHidden === true);
    ok('现有答案回填进 textarea', op.backfill === '回填甲\n回填乙', JSON.stringify(op.backfill));
    ok('打开即聚焦', op.focused === true);

    /* ---------- 3. 导入 4 行：拆回稿纸、报数、批量块收回 ---------- */
    console.log('\n[3] 导入：换行拆回稿纸行');
    const im = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var ta = bd.querySelector('#askBatchTa');
      ta.value = '  椰子鸡  \\r\\n寿司\\r\\n\\r\\n随便煮点\\r\\n';   /* 行首尾空格、中间空行、尾空行 */
      bd.querySelector('#askBatchOk').click();
      var vals = [].map.call(bd.querySelectorAll('#askRows .ask-row-in'), function (x) { return x.value; });
      return {
        boxHidden: !!bd.querySelector('#askBatch').hidden,
        sheetShown: !bd.querySelector('#askRows').hidden,
        vals: vals,
        sub: bd.querySelector('#askOptsSub').textContent
      };
    })()`);
    ok('导入后批量块收回', im.boxHidden === true);
    ok('稿纸回到台面', im.sheetShown === true);
    ok('拆回 3 行、trim、空行（含行中）整行滤掉', JSON.stringify(im.vals) === JSON.stringify(['椰子鸡', '寿司', '随便煮点']), JSON.stringify(im.vals));
    ok('03 报数「已写 3 个」', /已写 3 个/.test(im.sub), im.sub);

    /* ---------- 4. 发送落盘：顺序一致 ---------- */
    console.log('\n[4] 发送：落盘顺序与导入一致');
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '导入的这单挑一个';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      bd.parentNode.querySelector('#askGo').click();
      return true;
    })()`);
    await sleep(600);
    const sent = await ev(`(function(){
      var cid = XZ.contactId();
      var ms = (XZ.chat(cid) || {}).msgs || [];
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].kind === 'ask') return ms[i].ask.opts;
      return null;
    })()`);
    ok('落盘 opts 就是导入的三行', JSON.stringify(sent) === JSON.stringify(['椰子鸡', '寿司', '随便煮点']), JSON.stringify(sent));

    /* ---------- 5. 取消：改了不导入，稿纸原样 ---------- */
    console.log('\n[5] 取消：不落导入内容');
    const ca = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askBatchBtn').click();
      var ta = bd.querySelector('#askBatchTa');
      ta.value = '不该落地的行';
      bd.querySelector('#askBatchNo').click();
      var vals = [].map.call(bd.querySelectorAll('#askRows .ask-row-in'), function (x) { return x.value; });
      return { vals: vals, boxHidden: !!bd.querySelector('#askBatch').hidden };
    })()`);
    ok('取消后稿纸原样（不含未导入的行）',
      ca.vals.indexOf('不该落地的行') < 0 && JSON.stringify(ca.vals) === JSON.stringify(['椰子鸡', '寿司', '随便煮点']),
      JSON.stringify(ca.vals));
    ok('取消后批量块收回', ca.boxHidden === true);

    /* ---------- 6. 空内容点导入＝取消 ---------- */
    console.log('\n[6] 空导入＝取消');
    const em = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askBatchBtn').click();
      bd.querySelector('#askBatchTa').value = '  \\n \\r\\n';
      bd.querySelector('#askBatchOk').click();
      var vals = [].map.call(bd.querySelectorAll('#askRows .ask-row-in'), function (x) { return x.value; });
      return { vals: vals, sheetShown: !bd.querySelector('#askRows').hidden };
    })()`);
    ok('空内容导入稿纸原样',
      JSON.stringify(em.vals) === JSON.stringify(['椰子鸡', '寿司', '随便煮点']),
      JSON.stringify(em.vals));
    ok('空内容导入稿纸回台面', em.sheetShown === true);

    /* ---------- 7. 反向对照 ---------- */
    console.log('\n[7] 反向对照（判据必须翻红）');
    /* R1 摘掉入口按钮：模拟旧版没有批量入口 */
    const r1 = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var btn = bd.querySelector('#askBatchBtn');
      btn.remove();
      var red = !(${ENTRY_Q});
      bd.querySelector('#askBatch').insertAdjacentElement('afterend', btn);
      return red;
    })()`);
    ok('R1 摘掉入口后「入口在」翻红', r1 === true);

    /* R2 批量态稿纸仍可见：模拟「hidden 被 flex 压掉」的回归。
       ⚠ muse.css:61 全局 `[hidden]{display:none!important}` 压得住 inline style，
       所以拿注入样式（同 !important 但排在后面）顶开它来复现病态。 */
    const r2 = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askBatchBtn').click();
      var rows = bd.querySelector('#askRows');
      var st = document.createElement('style');
      st.textContent = '#askRows[hidden]{display:flex!important}';
      document.head.appendChild(st);
      var red = !(${SHEET_HIDDEN_Q});
      st.remove();
      bd.querySelector('#askBatchNo').click();
      return red;
    })()`);
    ok('R2 hidden 被 flex 压掉时「批量态稿纸不可见」翻红', r2 === true);

    /* R3 捕获阶段 stopImmediatePropagation 吞掉导入键 click：模拟导入失灵。
       （stopPropagation 不够——同节点的其他监听照跑，吞不住。） */
    const r3 = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askBatchBtn').click();
      var okBtn = bd.querySelector('#askBatchOk');
      var swallow = function (e) { e.stopImmediatePropagation(); };
      okBtn.addEventListener('click', swallow, true);
      bd.querySelector('#askBatchTa').value = '堵不住我就对了\\n第二行';
      okBtn.click();
      var vals = [].map.call(bd.querySelectorAll('#askRows .ask-row-in'), function (x) { return x.value; });
      var red = vals.indexOf('堵不住我就对了') < 0;   /* 行没被导入拆进稿纸，才说明导入真被吞掉了 */
      okBtn.removeEventListener('click', swallow, true);
      bd.querySelector('#askBatchNo').click();
      return red;
    })()`);
    ok('R3 吞掉导入 click 后「导入拆行」翻红', r3 === true);

    ok('零异常', errors.length === 0, errors.slice(0, 4).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  脚本异常：' + (e && e.message ? e.message : e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})();
