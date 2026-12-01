/* ===========================================================
   _smoke_cx_swipe.cjs — 聊天页横滑：往左开侧边栏 / 往右开联系人主页（2026-11-30）
   跑法：node tools/_smoke_cx_swipe.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）
   口径：
     [1] 聊天页左滑（dx<0）→ 抽屉打开；⚠ 2026-12-01 起必须从左右边缘 28px 带内起手；
     [2] 聊天页右滑（dx>0）→ #/profile（与点顶栏头像同一页）；
     [3] 反向对照：竖向滑动、<52px 小幅横移、页面中间大幅横滑都不翻；
     [4] 隐藏顶栏后手势仍在（判定认 XZ.view，不认 hero）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxswipe-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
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

  /* ---- 复用或自起 dev server（照 _smoke_period 同一把尺） ---- */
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
    /* 轮询到真为止 */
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

    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      /* 开屏（#boot）盖满整屏，等它退场 */
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
      /* 23:00–01:00 会弹「夜里免打扰」确认框（.confirm），盖住边缘手势；
         这是本机时钟带来的环境因素，量具里先点「先不用」。 */
      await ev(`(function(){var b=document.querySelector('.confirm');if(b&&/夜里免打扰/.test(b.textContent)){var off=b.querySelector('[data-r="off"]');if(off)off.click();}return true;})()`);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 在页面里造合成触摸事件（swipe-nav 听的是 document 冒泡的 Touch Events） */
    await ev(`(function(){
      window.__xzSwipeTest = function (x0, y0, x1, y1, steps) {
        function T(x, y) {
          return new Touch({ identifier: 7, target: document.body,
            clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
        }
        function fire(type, x, y, touches) {
          var t = T(x, y);
          var ev = new TouchEvent(type, {
            bubbles: true, cancelable: true, composed: true,
            touches: touches, targetTouches: touches, changedTouches: [t]
          });
          document.dispatchEvent(ev);
        }
        fire('touchstart', x0, y0, [T(x0, y0)]);
        for (var i = 1; i <= steps; i++) {
          var x = x0 + (x1 - x0) * i / steps;
          var y = y0 + (y1 - y0) * i / steps;
          fire('touchmove', x, y, [T(x, y)]);
        }
        fire('touchend', x1, y1, []);
      };
      return 1;
    })()`);

    const geom = await ev(`(function(){
      var v=document.querySelector('.stage > .view');
      if(!v) return null;
      var r=v.getBoundingClientRect();
      return {left:Math.round(r.left), right:Math.round(r.right), cx:Math.round(r.left+r.width/2), cy:Math.round(r.top+r.height*0.55), w:Math.round(r.width)};
    })()`);
    ok('聊天页在且量得到手势区', !!geom, JSON.stringify(geom));
    const cx = geom.cx, cy = geom.cy;
    /* 边缘起手（2026-12-01）：手势必须从页面容器左右 28px 带内起手，中间横滑不接管。 */
    const exL = geom.left + 6, exR = geom.right - 6;

    console.log('\n[1] 往左翻页：打开侧边栏（左侧边缘起手）');
    await ev(`XZ.closeDrawer(); XZ.go('home'); true`);
    await until(`!!document.querySelector('.view.cx') && !!document.querySelector('#chatList')`, 6000);
    await sleep(300);
    await ev(`window.__xzSwipeTest(${exL}, ${cy}, ${exL - Math.round(Math.min(160, geom.w * 0.32))}, ${cy + 4}, 9); true`);
    await sleep(450);
    ok('往左翻页后侧边栏打开', await ev(`!!document.querySelector('.drawer-ov .drawer')`));

    console.log('\n[2] 往右翻页：打开联系人主页（与点头像同一页，右侧边缘起手）');
    await ev(`XZ.closeDrawer(); true`);
    await sleep(320);
    await ev(`window.__xzSwipeTest(${exR}, ${cy}, ${exR + Math.round(Math.min(160, geom.w * 0.32))}, ${cy + 4}, 9); true`);
    await until(`XZ.view === 'profile'`, 6000);
    ok('往右翻页后落在联系人主页', await ev(`XZ.view === 'profile' && location.hash.indexOf('#/profile') === 0`), await ev(`location.hash`));

    console.log('\n[3] 反向对照：竖向滑动 / 小幅横移 / 页面中间大幅横滑都不翻');
    await ev(`XZ.go('home'); true`);
    await until(`!!document.querySelector('.view.cx') && !!document.querySelector('#chatList')`, 6000);
    await sleep(300);
    await ev(`window.__xzSwipeTest(${exL}, ${cy}, ${exL + 8}, ${cy - 140}, 9); true`);
    await sleep(400);
    ok('竖滑不打开侧边栏（反向）', await ev(`!document.querySelector('.drawer-ov')`));
    ok('竖滑不跳去联系人主页（反向）', await ev(`XZ.view === 'chuanxun'`));
    await ev(`window.__xzSwipeTest(${exL}, ${cy}, ${exL - 30}, ${cy + 2}, 5); true`);
    await sleep(400);
    ok('小幅横移（<52px）不打开侧边栏（反向）', await ev(`!document.querySelector('.drawer-ov')`));
    /* 页面中间起手的大幅左/右滑：旧版会开抽屉/跳主页，现在不接管（用户报的误触）。 */
    await ev(`window.__xzSwipeTest(${cx}, ${cy}, ${cx - Math.round(geom.w * 0.42)}, ${cy + 4}, 9); true`);
    await sleep(450);
    ok('页面中间左滑不开侧边栏（反向）', await ev(`!document.querySelector('.drawer-ov')`));
    ok('页面中间左滑不翻页（反向）', await ev(`XZ.view === 'chuanxun'`));
    await ev(`window.__xzSwipeTest(${cx}, ${cy}, ${cx + Math.round(geom.w * 0.42)}, ${cy + 4}, 9); true`);
    await sleep(450);
    ok('页面中间右滑不跳联系人主页（反向）', await ev(`XZ.view === 'chuanxun'`));

    console.log('\n[4] 顶栏隐藏后手势仍在（同一条 chat 判定，不依赖 hero）');
    await ev(`document.querySelector('.cx-hero').classList.add('cx-hero--hide'); true`);
    await ev(`window.__xzSwipeTest(${exL}, ${cy}, ${exL - Math.round(Math.min(160, geom.w * 0.32))}, ${cy + 4}, 9); true`);
    await sleep(450);
    ok('隐藏顶栏后左滑仍开侧边栏', await ev(`!!document.querySelector('.drawer-ov .drawer')`));
    await ev(`XZ.closeDrawer(); document.querySelector('.cx-hero').classList.remove('cx-hero--hide'); true`);

    /* 收尾 */
    console.log('  -- 收尾 --');
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('');
    console.log('==== 聊天页横滑量具：' + pass + ' 过 / ' + fail + ' 红 ====');
    chrome.kill();
    try { ws.close(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FATAL', e && e.message);
    try { chrome.kill(); } catch (err) {}
    try { ws.close(); } catch (err) {}
    process.exit(2);
  }
})();
