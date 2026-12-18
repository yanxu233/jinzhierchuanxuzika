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
   3. 答案配图不再有名额上限（2026-12-04 选项数放开）：已有 5 张再配 5 张
      → 10 张全进，**不 toast**、不裁剪（从前卡在 OMAX=8）。
   4. 再配 2 张 → 12 张全进，仍旧不 toast（「最多 8 张配图」那句已不存在）。
   5. 题目配图也不再有名额（2026-12-11 用户「不该只能添加 3 张，应该不受限制」）：
      一桩回 5 张全进，再配 2 张 → 7 张，不再裁到 LIMG=3、也没有「没带上」。
   6. 批量删除（2026-12-11 用户「答案添加了配图，无法批量删除」）：
      条尾「清空」一点整批擦掉；删一行带走它那格的答案配图；
      稿纸右上「清空全部」也把答案配图一起擦。
   7. 混着配：只有钥匙、没有内联图的桩（IDB 真路径）也进条子，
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

    /* ---------- 3. 答案配图没有名额上限：5+5 → 10 ---------- */
    console.log('\n[3] 答案配图不限名额（5+5 → 10）');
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
    ok('10 张全进（不再裁到 8）', after.n === 10, 'n=' + after.n);
    ok('没有「没带上」那句', !/没带上/.test(after.toast), after.toast || '(无)');
    void trim;

    /* ---------- 4. 再配 2 张：照旧全进，不拦 ---------- */
    console.log('\n[4] 再配 2 张：照旧全进，不拦');
    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(2)); };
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
    ok('新图照样进条子（12 张）', full.n === 12, 'n=' + full.n);
    ok('没有「最多 N 张配图」那句', !/最多 \\d+ 张配图/.test(full.toast), full.toast || '(无)');
    await ev(`XZ.closeSheet()`);

    /* ---------- 5. 题目配图同样不限名额：5+2 → 7 ---------- */
    console.log('\n[5] 题目配图不限名额（5+2 → 7）');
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
    ok('5 张全进条子（不再裁到 3）', qi.n === 5, 'n=' + qi.n);
    ok('没有「多出来的 N 张没带上」那句', !/没带上/.test(qi.toast), qi.toast || '(无)');

    await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(2)); };
      bd.querySelector('#askImgBtn').click();
      XZ.media.pickImages = real;
      return true;
    })()`);
    await sleep(150);
    const q2 = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { n: bd.querySelectorAll('#askThumbs .ask-th').length,
        label: bd.querySelector('#askImgBtn .ask-img-tx').textContent,
        toast: window.__toasts.join(' | ') };
    })()`);
    ok('再配 2 张 → 7 张全进（没有 3 张上限）', q2.n === 7, 'n=' + q2.n);
    ok('按钮报数不带分母（已配 7 张）', /已配 7 张/.test(q2.label) && q2.label.indexOf('/') < 0, q2.label);
    ok('没有「最多 N 张」那句', !/最多/.test(q2.toast), q2.toast || '(无)');

    /* ---------- 6. 批量删除：条尾清空 / 删行带走配图 / 清空全部一起擦 ---------- */
    console.log('\n[6] 批量删除配图');
    const qClear = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var strip = bd.querySelector('#askThumbs');
      var btn = strip.querySelector('.ask-th-clear');
      var before = strip.querySelectorAll('.ask-th').length;
      var hasBtn = !!btn;
      if (btn) btn.click();
      return { hasBtn: hasBtn, before: before,
        after: bd.querySelectorAll('#askThumbs .ask-th').length,
        hidden: bd.querySelector('#askThumbs').hidden,
        label: bd.querySelector('#askImgBtn .ask-img-tx').textContent };
    })()`);
    ok('题目配图条尾有「清空」', qClear.hasBtn && qClear.before === 7, 'n=' + qClear.before);
    ok('一点「清空」→ 7 张全没、条子收起', qClear.after === 0 && qClear.hidden, JSON.stringify(qClear));
    ok('清完按钮回到「＋ 配图」', /^＋ 配图$/.test(String(qClear.label || '').trim()), qClear.label);

    /* 答案配图：配 3 张、写两行字 → 删掉第一行，第一张图跟着走 */
    const optClear = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      window.__toasts.length = 0;
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(3)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      var re = bd.querySelector('#askRows');
      var ins = re.querySelectorAll('.ask-row-in');
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      setIn(ins[0], '第一行');
      setIn(ins[1], '第二行');
      return { n: bd.querySelectorAll('#askOptThumbs .ask-th').length };
    })()`);
    await sleep(150);
    ok('答案配图 3 张进条子', optClear.n === 3, 'n=' + optClear.n);

    const rowDel = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var re = bd.querySelector('#askRows');
      re.querySelector('.ask-row-x').click();      /* 删第一行 */
      var ins = re.querySelectorAll('.ask-row-in');
      return { n: bd.querySelectorAll('#askOptThumbs .ask-th').length,
        vals: Array.prototype.map.call(ins, function (i) { return i.value; }) };
    })()`);
    ok('删第一行 → 它的答案配图一起删（3 → 2）', rowDel.n === 2, 'n=' + rowDel.n);
    ok('剩下的行没被图带跑（第一行变成原第二行）', rowDel.vals.join('|') === '第二行|', JSON.stringify(rowDel.vals));

    const allClear = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var ox = bd.querySelector('#askOX');
      var visible = !ox.hidden;              /* 有纯文字答案时本该露面 */
      ox.click();
      var ins = bd.querySelector('#askRows').querySelectorAll('.ask-row-in');
      return { visible: visible,
        n: bd.querySelectorAll('#askOptThumbs .ask-th').length,
        vals: Array.prototype.map.call(ins, function (i) { return i.value; }) };
    })()`);
    ok('稿纸「清空全部」可见', allClear.visible === true);
    ok('「清空全部」把答案配图一起擦掉（2 → 0）', allClear.n === 0, 'n=' + allClear.n);
    ok('稿纸回到默认三行空格', allClear.vals.length === 3 && allClear.vals.every(function (v) { return v === ''; }),
      JSON.stringify(allClear.vals));
    await ev(`XZ.closeSheet()`);

    /* ---------- 7. 只有钥匙的桩（IDB 真路径）也进条子 ---------- */
    console.log('\n[7] 只有钥匙、没有内联图：预览走 url 现取');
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
    ok('预览地址被取回来（data:image 或 blob: 都可显示）',
      keyOnly.srcs.length === 2 && keyOnly.srcs.every(function (s) { return /^(data:image|blob:)/.test(s); }),
      JSON.stringify(keyOnly.srcs));
    await ev(`XZ.closeSheet()`);

    /* ---------- 8. 发出去时图仍贴在自己那一行（空行只配图也算答案） ---------- */
    console.log('\n[8] 发出后答案与配图仍对齐');
    await ev(openSheet);
    await ev(`__clearThumbs()`);
    const align = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      var re = bd.querySelector('#askRows');
      var setIn = function(inp, v){ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      var ins = re.querySelectorAll('.ask-row-in');
      setIn(ins[0], '甲');
      setIn(ins[1], '');          /* 中间空一行，只用图当答案 */
      setIn(ins[2], '乙');
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(2)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      bd.querySelector('#askQ').value = '配图对齐';
      bd.querySelector('#askQ').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#askGo').click();
      var ms = XZ.chat().msgs;
      var m = ms[ms.length - 1];
      var a = m && m.ask;
      return { kind: m && m.kind,
        opts: a ? (a.opts || []) : null,
        hasImg: a ? (a.optImgs || []).map(function (o) { return !!(o && o.k); }) : null };
    })()`);
    ok('发出的是题卡', align.kind === 'ask', align.kind);
    ok('三行原样发出（中间的空行因有图而留下）',
      align.opts && align.opts.join('|') === '甲||乙', JSON.stringify(align.opts));
    ok('两张图贴在第 1、2 行，第三行没图', align.hasImg && align.hasImg.join(',') === 'true,true,false',
      JSON.stringify(align.hasImg));

    /* 图比答案行多：多出的图自己占一个答案 */
    const extra = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      XZ.Ask.open();
      bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askOX').click();       /* 擦掉上一题的答案 */
      __clearThumbs();
      var real = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb(window.__stubPick(4)); };
      bd.querySelector('#askOptImgBtn').click();
      XZ.media.pickImages = real;
      bd.querySelector('#askQ').value = '四张纯图';
      bd.querySelector('#askQ').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#askGo').click();
      var ms = XZ.chat().msgs;
      var m = ms[ms.length - 1];
      var a = m && m.ask;
      return { opts: a ? (a.opts || []).length : -1,
        hasImg: a ? (a.optImgs || []).map(function (o) { return !!(o && o.k); }) : null };
    })()`);
    ok('四张图 → 四个「只配图」的答案（行只有三行也不丢第四张）',
      extra.opts === 4 && extra.hasImg && extra.hasImg.join(',') === 'true,true,true,true',
      JSON.stringify(extra));
    await ev(`XZ.closeSheet()`);

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
