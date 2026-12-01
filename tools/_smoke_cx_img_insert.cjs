/* ===========================================================
   _smoke_cx_img_insert.cjs — 聊天 + 号＝插图不直发
   跑法：node tools/_smoke_cx_img_insert.cjs（需 8766 端口在跑）

   2026-11-20 用户「点击+号，要像言字卡那样是插入图片，可以选择和
   文字一起发送为一条消息，而不是直接发送」：
   以前 sendImage 只在「输入栏有字或已攒着附件」时并进附件条，
   空着就当场直发一张。现在照言字卡 #chatImageBtn 口径：走
   pickImages 多选，挑到的图**全部**进附件条，点「发送」才跟
   文字一起寄出，永远不直发。量具不真开文件框（无头环境选不了
   文件），把 pickImages 打桩成「一次回 2 张」、XZ.push 打桩收
   寄出的消息，量的是这层的接线与口径：

   1. + 号接的是 pickImages（批量），不是旧的单选 pickImage。
   2. 输入栏空着点 +：两张全进附件条，XZ.push 一次都没走（不直发）。
   3. 附件条提示文案报「已插入」口径。
   4. 输入文字后点「发送」：文字＋两张图＝**一条**消息
      （kind:'image'，第一张落 media/inline，两张以上另有 imgs）。
   5. 发送后附件条清空、输入栏清空。
   6. 按钮标签是「插入图片」口径（aria-label/title）。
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
const PROFILE = path.join(os.tmpdir(), 'xz-cx-imgins-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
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
    /* 本机有扩展会自己开标签页：按 URL 认自己那枚，别抓第一枚。 */
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf(BASE.split('/index.html')[0]) === 0)
      || (list || []).find(t => t.type === 'page');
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
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_imgins=' + token + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf('${token}') >= 0 && typeof XZ === 'object' && !!document.querySelector('[data-act="image"]')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('聊天页没挂起来：' + BASE);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await ev(`localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();

    /* 打桩：toast 收口、push 收口、pickImages 一次回 2 张、pickImage 计数。 */
    await ev(`(function(){
      window.__toasts = [];
      var _t = XZ.toast;
      XZ.toast = function (s) { window.__toasts.push(String(s)); return _t.apply(this, arguments); };
      window.__pushes = [];
      XZ.push = function (who, text, extra) {
        window.__pushes.push({ who: who, text: text, extra: extra || null });
      };
      var G = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#cfdae8"/></svg>');
      window.__pickImageCalls = 0;
      var _pi = XZ.media.pickImage;
      XZ.media.pickImage = function () { window.__pickImageCalls++; return _pi.apply(this, arguments); };
      XZ.media.pickImages = function (cb) {
        window.__pickCalls = (window.__pickCalls || 0) + 1;
        cb([{ key: 'img-ins-0', inline: G }, { key: 'img-ins-1', inline: G }]);
      };
      window.__state = function () {
        var bar = document.querySelector('#attachBar');
        return {
          barShown: !!bar && !bar.hidden,
          thumbs: document.querySelectorAll('#attachList .attach-item').length,
          tip: (document.querySelector('#attachTip') || {}).textContent || '',
          btnLabel: (document.querySelector('[data-act="image"]') || {}).getAttribute ? document.querySelector('[data-act="image"]').getAttribute('aria-label') : ''
        };
      };
      window.__typeText = function (t) {
        var inp = document.querySelector('#cxInput');
        inp.value = t;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      };
      return true;
    })()`);

    /* ---------- 1. 接线：+ 走批量 pickImages ---------- */
    console.log('\n[1] + 号接的是批量 pickImages');
    const wired = await ev(`(function(){
      document.querySelector('[data-act="image"]').click();
      return { pickCalls: window.__pickCalls || 0, pickImageCalls: window.__pickImageCalls || 0 };
    })()`);
    ok('点 + 进的是 pickImages（批量）', wired.pickCalls === 1, 'calls=' + wired.pickCalls);
    ok('没有退回旧的单选 pickImage', wired.pickImageCalls === 0, 'oldCalls=' + wired.pickImageCalls);

    /* ---------- 2. 输入栏空着：全进附件条，不直发 ---------- */
    console.log('\n[2] 输入栏空着点 +：进附件条，不直发');
    const st = await ev(`__state()`);
    ok('附件条出现', st.barShown);
    ok('两张图都进附件条', st.thumbs === 2, 'thumbs=' + st.thumbs);
    const pushed = await ev(`window.__pushes.length`);
    ok('push 计数为 0', pushed === 0, 'pushes=' + pushed);

    /* ---------- 3. 附件条文案 ---------- */
    console.log('\n[3] 附件条提示');
    ok('提示是「已插入」口径', /已插入/.test(st.tip), st.tip);

    /* ---------- 4. 文字＋两图＝一条消息 ---------- */
    console.log('\n[4] 点「发送」：图文一条');
    await ev(`__typeText('今天路过那家店')`);
    await ev(`document.querySelector('#cxSend').click()`);
    await sleep(150);
    const sent = await ev(`(function(){
      var p = window.__pushes[0] || null;
      return {
        n: window.__pushes.length,
        who: p && p.who,
        text: p && p.text,
        kind: p && p.extra && p.extra.kind,
        media: p && p.extra && p.extra.media,
        imgs: p && p.extra && p.extra.imgs ? p.extra.imgs.length : 0,
        barShown: !document.querySelector('#attachBar').hidden,
        thumbs: document.querySelectorAll('#attachList .attach-item').length,
        inputVal: document.querySelector('#cxInput').value
      };
    })()`);
    ok('只寄出一条消息', sent.n === 1 && sent.who === 'me', 'n=' + sent.n);
    ok('正文是输入栏里那句', sent.text === '今天路过那家店', sent.text);
    ok('载荷是图片消息（kind:image）', sent.kind === 'image', String(sent.kind));
    ok('第一张落 media（钥匙）', sent.media === 'img-ins-0', sent.media);
    ok('两张以上另有 imgs 全清单', sent.imgs === 2, 'imgs=' + sent.imgs);

    /* ---------- 5. 发送后清干净 ---------- */
    console.log('\n[5] 发送后附件条与输入栏清空');
    ok('附件条收起', sent.barShown === false);
    ok('附件清空', sent.thumbs === 0, 'thumbs=' + sent.thumbs);
    ok('输入栏清空', sent.inputVal === '', sent.inputVal);

    /* ---------- 6. 按钮标签 ---------- */
    console.log('\n[6] 按钮标签');
    ok('aria-label 是「插入图片」口径', /插入图片/.test(st.btnLabel), st.btnLabel);

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
