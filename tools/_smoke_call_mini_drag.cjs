/* ===========================================================
   _smoke_call_mini_drag.cjs — 通话浮标小卡：放大 / 贴顶 / 压住话筒也不藏话筒
   2026-12-02（用户：小卡挪到右上角，通话图标会消失，挪开又出现）
   跑法：node tools/_smoke_call_mini_drag.cjs（自起 8781，CDP 需 Chrome）

   量四层：
     A. 静态：上沿夹到 0（不再吃 cxSafeTop）／旧 is-covered 链已撤／v270 保留可见；
     B. 尺寸：折叠态比旧版 79×40 大（≥ 84×44），能整颗盖住 39px 的话筒；
     C. 拖动：拖到最上沿 → top === 0（旧版停在安全区 +8）；
     D. 盖住话筒：压住时话筒仍可见、没有 .is-covered；拖开 → 仍可见；
        点「展开」回全屏 → 小卡摘掉且话筒仍在；
     E. 默认位置（刚收成小卡）不动话筒；零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8781/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callminidrag-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const read = p => fs.readFileSync(path.join(rootDir, p), 'utf8');
  const cxJs = read('js/view-chuanxun.js');
  const css = read('css/muse-views.css');

  console.log('  -- A. 静态 --');
  ok('A1 上沿夹到 0（落位/翻面/拖动三处都不再吃 cxSafeTop）',
    /m\.style\.top = Math\.max\(0, Math\.min\(host\.height - m\.offsetHeight - 8, pos\.top\)\)/.test(cxJs) &&
    /m\.style\.top = Math\.max\(0, Math\.min\(host\.height - m\.offsetHeight - 8, parseFloat\(m\.style\.top\)/.test(cxJs) &&
    /lastY = Math\.max\(0, Math\.min\(hostH - mH - 8, oy \+ dy\)\)/.test(cxJs) &&
    !/Math\.max\(cxSafeTop\(\) \+ 8/.test(cxJs));
  ok('A2 旧的「压住就藏」链已撤掉',
    !/markCovered|clearCovered|callMiniMark/.test(cxJs) && !/is-covered/.test(cxJs));
  ok('A3 落位、翻面、松手都只处理位置，不再认通话钮',
    !/callFabEl|markCovered|clearCovered/.test(cxJs.slice(cxJs.indexOf('function placeMini'), cxJs.indexOf('function bindMini'))) &&
    (cxJs.match(/markCovered\(\);/g) || []).length === 0);
  ok('A4 CSS v236 尺寸保留，v533 长昵称放宽到两行，v270 明确导航钮可见',
    /v236 · 通话小卡/.test(css) && /\.cx-fab\.is-covered\{visibility:visible\}/.test(css) &&
    /\.call-mini \.cm-name\{font-size:13px;max-width:58px\}/.test(css) &&
    /v535 · 通话小卡长昵称/.test(css) &&
    /\.call-mini \.cm-name\{\s*max-width:min\(46vw,150px\);[\s\S]*?-webkit-line-clamp:2;/.test(css) &&
    /\.call-mini \.cm-ava,\.call-mini \.cm-hang\{width:28px;height:28px\}/.test(css));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(8781, '127.0.0.1', r));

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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 200));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); } return false; };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    /* 公告卡（2026-12-01 起「不点不关」）盖着页面中段时，CDP 的鼠标点击会落在
       它身上、小卡收不到 pointerdown——本量具后面全是坐标拖动，必须先点掉它。
       卡是开屏退场之后才创建的，固定时点会扑空：轮询等它出现再点，再等退场动画。 */
    for (let i = 0; i < 40; i++) {
      const clicked = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok'); if(b) b.click(); return true;})()`);
      if (clicked) { await sleep(520); break; }
      await sleep(200);
    }

    const miniRect = `(function(){var b=document.querySelector('.call-mini').getBoundingClientRect();return {l:Math.round(b.left),t:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),r:Math.round(b.right),b:Math.round(b.bottom)}})()`;
    const fabState = `(function(){
      var f=document.querySelector('.cx-fab[data-act="call"]'); if(!f) return 'none';
      return (f.classList.contains('is-covered')?'covered':'visible')+'|'+getComputedStyle(f).visibility;
    })()`;
    const dragTo = async (x, y) => {
      const pt = await ev(`(function(){var b=document.querySelector('.call-mini').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        await send('Input.dispatchMouseEvent', {
          type: 'mouseMoved', button: 'left', buttons: 1,
          x: pt.x + (x - pt.x) * i / steps, y: pt.y + (y - pt.y) * i / steps
        });
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x, y: y, button: 'left', clickCount: 1 });
      await sleep(280);
    };

    await ev(`(function(){
      XZ.callFloatSetStyle('deco');
      XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.3,ringMax:0.4,noAutoHangup:true,voiceGreetProb:0,talkEnable:false});
      return 1;
    })()`);
    /* v533（2026-12-26）：长昵称不再截成「不能上…」——先把联系人改成 17 字长名再开通话 */
    await ev(`(function(){
      window.__longName = '不能上床睡觉但是还想再玩一会儿手机';
      XZ.setContact(XZ.contactId(), {name: window.__longName});
      return XZ.contactName(XZ.contactId());
    })()`);
    await ev(`XZ.openCall('voice')`);
    await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 8000);
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="min"]');if(b)b.click();return 1})()`);
    ok('B0 收成小卡', await until(`!!document.querySelector('.call-mini')`, 4000));

    console.log('  -- B. 尺寸 --');
    const r0 = await ev(miniRect);
    ok('B1 折叠态比旧版 79×40 大一档（≥84 宽、≥44 高）', r0.w >= 84 && r0.h >= 44, r0.w + '×' + r0.h);
    ok('B2 高度盖得住顶栏 39px 的话筒', r0.h > 39, 'h=' + r0.h);
    const nm = await ev(`(function(){
      var n=document.querySelector('.call-mini .cm-name'), m=document.querySelector('.call-mini');
      var cs=getComputedStyle(n), mr=m.getBoundingClientRect();
      return {text:n.textContent, ws:cs.whiteSpace, clamp:cs.webkitLineClamp||cs.getPropertyValue('-webkit-line-clamp'),
              sw:n.scrollWidth, cw:n.clientWidth, sh:n.scrollHeight, ch:n.clientHeight,
              w:Math.round(mr.width), l:Math.round(mr.left), r:Math.round(mr.right), vw:innerWidth};
    })()`);
    ok('B3 长昵称整名读出、不再只留三字', nm.text === '不能上床睡觉但是还想再玩一会儿手机' &&
      nm.ws !== 'nowrap' && /2/.test(String(nm.clamp)), JSON.stringify(nm));
    ok('B4 折行后不被裁切、小卡不越界', nm.sw <= nm.cw + 1 && nm.sh <= nm.ch + 1 &&
      nm.l >= 0 && nm.r <= nm.vw, 'clip=' + (nm.sh - nm.ch) + ' super=' + nm.sw + '/' + nm.cw);

    console.log('  -- E. 默认位置不动话筒 --');
    ok('E1 刚收成小卡：话筒还露着（默认在右下角，不压它）', (await ev(fabState)) === 'visible|visible', await ev(fabState));

    console.log('  -- C. 拖到最上沿 --');
    await dragTo(VW - 40, 0);
    const r1 = await ev(miniRect);
    ok('C1 上沿贴到 0（旧版停在安全区 +8）', r1.t === 0, 'top=' + r1.t);
    ok('C2 存的位置也落在 0', (await ev(`(function(){try{return JSON.parse(localStorage.getItem('xuzika-call-mini')).top}catch(e){return -1}})()`)) === 0);

    console.log('  -- D. 压住话筒也不隐藏 --');
    const frect = await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="call"]').getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom}})()`);
    const overlap = r1.l < frect.r && r1.r > frect.l && r1.t < frect.b && r1.b > frect.t;
    ok('D0 这一下确实压住话筒（否则下面几条不成立）', overlap, JSON.stringify({ mini: r1, fab: frect }));
    ok('D1 压住时话筒仍可见、没有 .is-covered', (await ev(fabState)) === 'visible|visible', await ev(fabState));
    ok('D2 小卡确实在命中测试最上层，话筒不再凭空消失', await ev(`(function(){
      var f=document.querySelector('.cx-fab[data-act="call"]').getBoundingClientRect();
      var e=document.elementFromPoint(f.left+f.width/2,f.top+f.height/2);
      return !!(e&&e.closest&&e.closest('.call-mini'));
    })()`));

    console.log('  -- D3. 拖开 → 话筒仍可见 --');
    await dragTo(VW - 60, 560);
    ok('D3 拖回下方后话筒恢复可见', (await ev(fabState)) === 'visible|visible', await ev(fabState));

    console.log('  -- D4. 展开回全屏 → 类名清掉 --');
    await dragTo(VW - 40, 0);
    ok('D4 再压一次仍保持可见', (await ev(fabState)) === 'visible|visible', await ev(fabState));
    /* 小卡是折叠态：点一下摊开，再点「展开」回全屏 */
    const pt = await ev(`(function(){var b=document.querySelector('.call-mini').getBoundingClientRect();return {x:b.left+10,y:b.top+b.height/2}})()`);
    for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await sleep(250);
    ok('D5 点一下摊开按钮', await ev(`(function(){var m=document.querySelector('.call-mini');return !!m&&!m.classList.contains('is-folded')})()`));
    const pt2 = await ev(`(function(){var b=document.querySelector('.call-mini .cm-expand').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x: pt2.x, y: pt2.y, button: 'left', clickCount: 1 });
    await sleep(350);
    ok('D6 回全屏且小卡摘掉', await ev(`!document.querySelector('.call-mini') && !!document.querySelector('.call-ov') && XZ.callState().view==='full'`));
    ok('D7 话筒始终可见、小卡已摘', (await ev(fabState)) === 'visible|visible', await ev(fabState));

    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    ok('F1 无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
