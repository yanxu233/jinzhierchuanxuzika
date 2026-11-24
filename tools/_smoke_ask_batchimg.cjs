/* ===========================================================
   _smoke_ask_batchimg.cjs — 问答配图批量上传
   跑法：node tools/_smoke_ask_batchimg.cjs（需 8766 端口在跑）

   2026-11-20 用户「给答案配图无法批量上传图片」：
   以前 addImg 走 pickImage 单选，一次文件框只能挑一张。现在题目配图
   与答案配图都走 XZ.media.pickImages（input.multiple，周边架同一条路）。
   量具不真开文件框（无头环境选不了文件），把 XZ.media.pickImages 打桩
   成「一次回 N 张」——量的是面板这层的接线、名额裁剪与提示：

   1. 两枚配图按钮都接到 pickImages（不是旧的单选 pickImage）。
   2. 答案配图：一桩回 5 张 → 5 张全进条子，按钮报数。
   3. 名额裁剪：已有 5 张再配 5 张 → 只补到 8（OMAX），toast 明说
      「多出来的 2 张没带上」，不静默丢。
   4. 满额再点：toast「最多 8 张配图」，条子不动。
   5. 题目配图：一桩回 5 张 → 只收 3（LIMG），toast 报多出的 2 张。
   6. 混着配：只有钥匙、没有内联图的桩（IDB 真路径）也进条子，
      预览走 XZ.media.url 现取。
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
const PROFILE = path.join(os.tmpdir(), 'xz-ask-bimg-' + Date.now());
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
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_bimg=' + token + (hash || '#/home') });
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

    /* toast 侦听 + pickImages 打桩：一次回 N 张（key+in 都给，预览不用现取） */
    await ev(`(function(){
      window.__toasts = [];
      var _t = XZ.toast;
      XZ.toast = function (s) { window.__toasts.push(String(s)); return _t.apply(this, arguments); };
      window.__stubImgs = function (n) {
        var G = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#cfdae8"/></svg>');
        var arr = [];
        for (var i = 0; i < n; i++) arr.push({ key: 'img-bimg-' + n + '-' + i, inline: G });
        return arr;
      };
      window.__stubPick = function (n, keyOnly) {
        window.__pickCalls = (window.__pickCalls || 0) + 1;
        window.__pickImageCalls = window.__pickImageCalls || 0;
        var arr = window.__stubImgs(n);
        if (keyOnly) arr.forEach(function (o) { delete o.inline; });
        return arr;
      };
      /* ask.js 的配图列表是模块级变量、跨面板常驻：前一节留下的缩略图
         会在后一节里接着数。每节开卷先把条子点空，保证从 0 起量。
         ⚠ 删缩略图走事件委托、每删一张整条重画：一次抓一排 × 再逐个点，
         点到第二张时那批节点已被换掉（脱挂节点不冒泡）＝只删得掉一张。
         所以得循环删，删到一颗 × 都不剩为止。 */
      window.__clearThumbs = function () {
        var guard = 0;
        while (guard++ < 40) {
          var x = document.querySelector('.ask-th-x');
          if (!x) break;
          x.click();
        }
        return document.querySelectorAll('.ask-th').length;
      };
      return true;
    })()`);

    const openSheet = `(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      window.__optThumbs = function () { return bd.querySelectorAll('#askOptThumbs .ask-th').length; };
      window.__qThumbs = function () { return bd.querySelectorAll('#askThumbs .ask-th').length; };
      return !!bd.querySelector('#askOptImgBtn') && !!bd.querySelector('#askImgBtn');
    })()`;

    /* ---------- 1. 接线：按钮走批量接口 ---------- */
    console.log('\n[1] 两枚配图按钮都接到 pickImages');
    await ev(openSheet);
    const wired = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb, onErr) { cb(window.__stubPick(1)); };
      bd.querySelector('#askOptImgBtn').click();
      bd.querySelector('#askImgBtn').click();
      XZ.media.pickImages = real;
      return { pickCalls: window.__pickCalls, pickImageCalls: window.__pickImageCalls || 0 };
    })()`);
    ok('点答案配图进的是 pickImages（批量）', wired.pickCalls >= 1, 'calls=' + wired.pickCalls);
    ok('没有退回旧的单选 pickImage', wired.pickImageCalls === 0, 'oldCalls=' + wired.pickImageCalls);
    await ev(`__clearThumbs()`);
    await ev(`XZ.closeSheet()`);

    /* ---------- 2. 答案配图：一桩回 5 张全进 ---------- */
    console.log('\n[2] 答案配图一次回 5 张');
    await ev(openSheet);
    await ev(`__clearThumbs()`);
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(5)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(150);
    const five = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var b = bd.querySelector('#askOptImgBtn');
      return { n: bd.querySelectorAll('#askOptThumbs .ask-th').length,
        shown: !bd.querySelector('#askOptThumbs').hidden,
        label: b.querySelector('.ask-img-tx').textContent };
    })()`);
    ok('5 张全进条子', five.n === 5 && five.shown, 'n=' + five.n);
    ok('按钮报数（已配 5 张）', /已配 5 张/.test(five.label), five.label);

    /* ---------- 3. 名额裁剪：5+5 只补到 8，多出的明说 ---------- */
    console.log('\n[3] 超名额裁剪（答案上限 8）');
    const trim = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(5)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(150);
    const after = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { n: bd.querySelectorAll('#askOptThumbs .ask-th').length,
        toast: window.__toasts.join(' | ') };
    })()`);
    ok('只补到上限 8 张', after.n === 8, 'n=' + after.n);
    ok('多出的 2 张有话（不静默丢）', /多出来的 2 张没带上/.test(after.toast), after.toast);
    void trim;

    /* ---------- 4. 满额再点 ---------- */
    console.log('\n[4] 满额再点：给话，条子不动');
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(1)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(150);
    const full = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { n: bd.querySelectorAll('#askOptThumbs .ask-th').length,
        toast: window.__toasts.join(' | ') };
    })()`);
    ok('不再进新图', full.n === 8, 'n=' + full.n);
    ok('toast 说「最多 8 张配图」', /最多 8 张配图/.test(full.toast), full.toast);
    await ev(`XZ.closeSheet()`);

    /* ---------- 5. 题目配图：5 张只收 3 ---------- */
    console.log('\n[5] 题目配图上限 3');
    await ev(openSheet);
    await ev(`__clearThumbs()`);
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(5)); };
      bd.querySelector('#askImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(150);
    const qi = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { n: bd.querySelectorAll('#askThumbs .ask-th').length,
        toast: window.__toasts.join(' | ') };
    })()`);
    ok('只收 3 张（LIMG）', qi.n === 3, 'n=' + qi.n);
    ok('多出的 2 张有话', /多出来的 2 张没带上/.test(qi.toast), qi.toast);
    await ev(`XZ.closeSheet()`);

    /* ---------- 6. 只有钥匙的桩（IDB 真路径）也进条子 ---------- */
    console.log('\n[6] 只有钥匙、没有内联图：预览走 url 现取');
    await ev(openSheet);
    await ev(`__clearThumbs()`);
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      /* 生产真路径：pickImages 把字节写进本机库、只回钥匙。
         桩先真写两张进 IDB 再回 key-only，url() 才有东西可取。 */
      var G = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#cfdae8"/></svg>');
      XZ.media.pickImages = function (cb) {
        window.__pickCalls = (window.__pickCalls || 0) + 1;
        return Promise.all([
          XZ.idbSet('img-bimg-key-0', G),
          XZ.idbSet('img-bimg-key-1', G)
        ]).then(function () { cb([{ key: 'img-bimg-key-0' }, { key: 'img-bimg-key-1' }]); });
      };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(300);
    const keyOnly = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var ths = bd.querySelectorAll('#askOptThumbs .ask-th img');
      var srcs = Array.prototype.map.call(ths, function (i) { return String(i.getAttribute('src') || '').slice(0, 10); });
      return { n: ths.length, srcs: srcs };
    })()`);
    ok('两张钥匙图都进条子', keyOnly.n === 2, 'n=' + keyOnly.n);
    ok('预览地址被 url() 现取回来（data:image 开头）',
      keyOnly.srcs.length === 2 && keyOnly.srcs.every(function (s) { return s === 'data:image'; }),
      JSON.stringify(keyOnly.srcs));
    await ev(`XZ.closeSheet()`);

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
