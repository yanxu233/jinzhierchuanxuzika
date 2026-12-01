/* ===========================================================
   _probe_call_tap.cjs — 来电「接听/拒绝」真实手指命中探针
   背景：_smoke_call 的 D 段用 el.click()（合成事件绕得过遮挡与
   pointer-events），用户实报「来电点接听/拒绝没反应」。
   这里用 elementFromPoint + Input.dispatchMouseEvent 真点复现。

   量：
     1. 来电面上两枚钮的 rect（在不在视口内）
     2. 钮中心 elementFromPoint / elementsFromPoint 命中链（谁盖在头上）
     3. 钮与祖先链的 pointer-events 计算值
     4. 真点 answer → 状态是否进 connected；真点 reject → 层是否收走
     5. 分别在聊天页(#/home)与联系人页(#/profile)各来一通
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = process.env.XZ_BASE || 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-calltap-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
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

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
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
        var d0 = m.params && m.params.exceptionDetails; errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 开来电（立刻到点），等全屏来电 */
    async function ringIncoming() {
      await ev(`XZ.callSet({ incomingEnable: true, incomingRingMin: 1, incomingRingMax: 1, incomingVideoProb: 0, voiceGreetProb: 0, talkEnable: false })`);
      await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
      const got = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`, 8000);
      ok('全屏来电开出', got);
      return got;
    }
    async function hangupQuiet() {
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="reject"]'); if(b) b.click(); return true;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
    }

    /* 命中链诊断 */
    async function probeBtn(act) {
      const r = await ev(`(function(){
        var b = document.querySelector('.call-ov [data-act="' + ${JSON.stringify(act)} + '"]');
        if (!b) return JSON.stringify({ missing: true });
        var rc = b.getBoundingClientRect();
        var cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
        var chain = document.elementsFromPoint(cx, cy).map(function (el) {
          var s = getComputedStyle(el);
          return el.tagName + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') +
            '|pe=' + s.pointerEvents + '|z=' + s.zIndex + '|pos=' + s.position;
        });
        var pe = [], n = b;
        while (n) { pe.push((n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ').join('.') : '') + ':' + getComputedStyle(n).pointerEvents); n = n.parentElement; }
        return JSON.stringify({ rect: { l: Math.round(rc.left), t: Math.round(rc.top), w: Math.round(rc.width), h: Math.round(rc.height) }, inVP: rc.width > 0 && rc.bottom > 0 && rc.top < innerHeight, top: chain[0] || '', chain: chain.slice(0, 6), peChain: pe.slice(0, 6) });
      })()`);
      console.log('  [' + act + '] ' + r);
      return r;
    }

    /* 真点一发 */
    async function realClick(act) {
      const pt = await ev(`(function(){
        var b = document.querySelector('.call-ov [data-act="' + ${JSON.stringify(act)} + '"]');
        if (!b) return null;
        var rc = b.getBoundingClientRect();
        return JSON.stringify({ x: rc.left + rc.width / 2, y: rc.top + rc.height / 2 });
      })()`);
      if (!pt) return null;
      const p = JSON.parse(pt);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      return p;
    }

    /* ---------- 场景 1：聊天页来电 ---------- */
    console.log('== 场景1 聊天页(#/home) 来电 ==');
    if (await ringIncoming()) {
      await probeBtn('answer');
      await probeBtn('reject');
      await realClick('answer');
      const answered = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000);
      ok('真点「接听」→ 进接通态', answered, await ev(`document.querySelector('.call-ov') ? document.querySelector('.call-ov').dataset.state : 'no-ov'`));
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
    }

    /* ---------- 场景 2：联系人页来电 ---------- */
    console.log('== 场景2 联系人页(#/profile) 来电 ==');
    await ev(`location.hash = '#/profile'`);
    await sleep(600);
    if (await ringIncoming()) {
      await probeBtn('answer');
      await probeBtn('reject');
      await realClick('answer');
      const answered = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000);
      ok('真点「接听」→ 进接通态', answered, await ev(`document.querySelector('.call-ov') ? document.querySelector('.call-ov').dataset.state : 'no-ov'`));
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
    }

    /* ---------- 场景 3：来一通，等 3 秒后再点（响铃动画进行中）---------- */
    console.log('== 场景3 来电响铃中(1.5s后)真点 ==');
    if (await ringIncoming()) {
      await sleep(1500);
      const still = await ev(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`);
      if (still) {
        await probeBtn('answer');
        await realClick('answer');
        const answered = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000);
        ok('响铃中真点「接听」→ 进接通态', answered);
        await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true;})()`);
        await until(`!document.querySelector('.call-ov')`, 3000);
      } else ok('响铃中真点「接听」→ 进接通态', false, '1.5秒后来电已不在 incoming 态');
    }

    /* ---------- 场景 4：抽屉开着时来电 ---------- */
    console.log('== 场景4 抽屉开着 来电 ==');
    await ev(`(function(){var f=document.querySelector('.cx-fab[data-act="menu"]'); if(f) f.click(); return true;})()`);
    await sleep(600);
    const drawerOn = await ev(`!!document.querySelector('.drawer.on, .drawer[class*="in"], #drawer.on') || !!document.querySelector('.drawer') && (function(){var d=document.querySelector('.drawer'); return d && getComputedStyle(d).display!=='none';})()`);
    console.log('  抽屉态: ' + JSON.stringify(drawerOn));
    if (await ringIncoming()) {
      await probeBtn('answer');
      await realClick('answer');
      const answered = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000);
      ok('抽屉开着真点「接听」→ 进接通态', answered, await ev(`document.querySelector('.call-ov') ? document.querySelector('.call-ov').dataset.state : 'no-ov'`));
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
    }

    /* ---------- 场景 5：App 刚回前台（hidden→visible 翻面）后真点 ---------- */
    console.log('== 场景5 后台来电→回前台 真点 ==');
    await ev(`(function(){Object.defineProperty(document,'hidden',{value:true,configurable:true}); document.dispatchEvent(new Event('visibilitychange')); return true;})()`);
    await sleep(500);
    if (!await ev(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`)) {
      await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
      await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`, 8000);
    }
    await ev(`(function(){Object.defineProperty(document,'hidden',{value:false,configurable:true}); document.dispatchEvent(new Event('visibilitychange')); return true;})()`);
    await sleep(500);
    await probeBtn('answer');
    await realClick('answer');
    const answered5 = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000);
    ok('回前台后真点「接听」→ 进接通态', answered5, await ev(`document.querySelector('.call-ov') ? document.querySelector('.call-ov').dataset.state : 'no-ov'`));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true;})()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`(function(){delete document.hidden; return true;})()`);

    console.log('  ----');
    console.log('  PASS ' + pass + ' / FAIL ' + fail);
    if (errors.length) { console.log('  页面异常 ' + errors.length + ' 条:'); errors.slice(0, 5).forEach(e => console.log('    ' + e.slice(0, 220))); }
  } catch (e) {
    console.error('BOOT FAIL:', e && e.message || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
  }
})();
