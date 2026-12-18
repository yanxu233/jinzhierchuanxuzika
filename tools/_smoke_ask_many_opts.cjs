/* ===========================================================
   _smoke_ask_many_opts.cjs — 提问的选项数量不再卡在 8
   跑法：node tools/_smoke_ask_many_opts.cjs（需 8766 端口在跑）

   2026-12-04 用户「提问功能最多只能设置 8 个选项，正常应该不受数量限制」：
   从前 OMAX=8（一行一个，八行撑满一屏就够）——面板「＋ 加一行答案」到第 9 行
   就 toast 拦下、发送时 parseOpts 截断、反问复制时再截断一次。现在三处都删了。

   这一份量：
   1. 面板里连点「＋ 加一行答案」：3 → 12 行，一路不受拦，没有「最多 8 个」。
   2. 12 行都写上字：03 报数「已写 12 个」，发送后消息里 opts.length === 12
      （一个不少、顺序不变）。
   3. 题卡把 12 个选项全画出来，卡号 1..12，没有被截掉的行。
   4. TA 作答落在 0..11 里（单选），卡上恰好一行被抽走。
   5. 刷新后仍是 12 个选项、仍是已答（落盘没被洗回 8 个）。
   6. 多选「最多勾」能填 12（旧 input maxlength=2 只到 99，这里只守 3 位宽）。
   7. 零异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-ask-many-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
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

const OPTS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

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
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_many=' + token + (hash || '#/home') });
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

    /* toast 侦听：只记词，不拦流程 */
    await ev(`(function(){
      window.__toasts = [];
      var _t = XZ.toast;
      XZ.toast = function (s) { window.__toasts.push(String(s)); return _t.apply(this, arguments); };
      return true;
    })()`);

    /* ---------- 1. 边写边加行：3 → 12 ---------- */
    console.log('\n[1] 面板里一路写到 12 行（第 9 行以后不再被拦）');
    await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      if (!bd) throw new Error('没有 .sheet-bd');
      window.__toasts.length = 0;
      var OPTS = ${JSON.stringify(OPTS)};
      /* 「＋ 加一行答案」在末行空着时只挪焦点、不补行（稿纸本来就有空格）；
         所以按真实用法：写一行 → 点一下 → 再写下一行。 */
      for (var i = 0; i < OPTS.length; i++) {
        var ins = bd.querySelectorAll('#askRows .ask-row-in');
        var el = ins[i];
        if (!el) throw new Error('第 ' + i + ' 行不存在（只剩 ' + ins.length + ' 行）');
        el.value = OPTS[i];
        el.dispatchEvent(new Event('input', { bubbles: true }));
        if (i < OPTS.length - 1) bd.querySelector('#askAddRow').click();
      }
      return true;
    })()`);
    await sleep(120);
    const rows = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { n: bd.querySelectorAll('#askRows .ask-row-in').length,
        toast: window.__toasts.join(' | ') };
    })()`);
    ok('稿纸从 3 行加到 12 行（第 9 行以后不再被拦）', rows.n === 12, 'rows=' + rows.n);
    ok('没有「最多 8 个答案」那句', !/最多 8 个/.test(rows.toast), rows.toast || '(无)');

    /* ---------- 2. 报数与发送口径 ---------- */
    console.log('\n[2] 12 行都写上字：报数与发送口径');
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '这十二个里挑一个';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(100);
    const sub = await ev(`document.querySelector('.sheet-bd').querySelector('#askOptsSub').textContent`);
    ok('03 报数「已写 12 个」且不再写「最多 8 个」',
      /已写 12 个/.test(sub) && !/最多 8/.test(sub), sub);

    await ev(`document.querySelector('.sheet-bd').parentNode.querySelector('#askGo').click()`);
    await sleep(600);

    const sent = await ev(`(function(){
      var cid = XZ.contactId();
      var ms = (XZ.chat(cid) || {}).msgs || [];
      var m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].kind === 'ask') { m = ms[i]; break; }
      if (!m) return { none: true };
      m.ask.dueAt = Date.now() - 1;
      XZ.Ask.sweep();
      return { n: (m.ask.opts || []).length, opts: m.ask.opts, cid: cid, id: m.id,
        status: m.ask.status };
    })()`);
    ok('发出去的消息里 12 个选项一个不少', sent.n === 12, 'n=' + sent.n);
    ok('顺序与写的一致', JSON.stringify(sent.opts) === JSON.stringify(OPTS), (sent.opts || []).join(','));
    ok('到点后 TA 作答了（0..11）', sent.status === 'answered', 'status=' + sent.status);

    /* ---------- 3. 题卡把 12 行全画出来 ---------- */
    console.log('\n[3] 题卡：12 个选项全画、卡号 1..12');
    await sleep(200);
    const card = await ev(`(function(){
      var bd = document.querySelectorAll('.msg-bubble.askc');
      var b = bd[bd.length - 1];
      if (!b) return { none: true };
      var nos = [].map.call(b.querySelectorAll('.askc-opts:not(.done) .askc-opt .askc-no'), function (x) { return x.textContent; });
      return { n: b.querySelectorAll('.askc-opt').length,
        nos: [].map.call(b.querySelectorAll('.askc-opt .askc-no'), function (x) { return x.textContent; }),
        on: b.querySelectorAll('.askc-opt.on').length,
        w: Math.round(b.getBoundingClientRect().width) };
    })()`);
    const nosAll = card.nos || [];
    ok('卡上 12 行选项都在', card.n === 12, 'n=' + card.n);
    ok('卡号是 1..12', nosAll.slice(0, 12).join(',') === '1,2,3,4,5,6,7,8,9,10,11,12', nosAll.join(','));
    ok('只抽走一行（.on 一枚）', card.on === 1, 'on=' + card.on);
    ok('卡宽没被撑破（≤ 306）', card.w <= 306, 'w=' + card.w);

    /* ---------- 4. 刷新后仍是 12 个 ---------- */
    console.log('\n[4] 刷新：落盘没被洗回 8 个');
    await nav();
    await sleep(600);
    const after = await ev(`(function(){
      var cid = XZ.contactId();
      var ms = (XZ.chat(cid) || {}).msgs || [];
      var m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].kind === 'ask') { m = ms[i]; break; }
      var bd = document.querySelectorAll('.msg-bubble.askc');
      var b = bd[bd.length - 1];
      return { n: m ? (m.ask.opts || []).length : -1,
        shown: b ? b.querySelectorAll('.askc-opt').length : -1,
        status: m ? m.ask.status : '' };
    })()`);
    ok('存档里仍是 12 个', after.n === 12, 'n=' + after.n);
    ok('重画后仍是 12 行', after.shown === 12, 'shown=' + after.shown);
    ok('仍是已答', after.status === 'answered', after.status);

    /* ---------- 5. 多选「最多勾」能填 12 ---------- */
    console.log('\n[5] 多选：最多勾 12（input 三位宽）');
    const mx = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      var b = bd.querySelector('#askType button[data-type="multi"]');
      b.click();
      var el = bd.querySelector('#askMax');
      return { maxlen: el.getAttribute('maxlength'), box: !bd.querySelector('#askMaxBox').hidden };
    })()`);
    ok('多选档露出「最多勾」行', mx.box === true);
    ok('输入框能写到三位（≥ 2 位就够 12）', Number(mx.maxlen) >= 2, 'maxlength=' + mx.maxlen);
    await ev(`XZ.closeSheet()`);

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
