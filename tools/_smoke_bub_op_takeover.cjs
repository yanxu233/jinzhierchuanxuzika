/* ===========================================================
   _smoke_bub_op_takeover.cjs — 他人气泡方案的本机透明度接管与同类让位（2027-01-01）
   跑法：node tools/_smoke_bub_op_takeover.cjs（支持 XZ_SERVE=dist）

   A 静态：core 的 bubOpPct / thumbCssOn / syncCardGuardAttr / scopeRules 第 4 参；
           CSS 给小样与卡片开关让位；气泡页滑杆文案。
   B 运行期（全带反向对照）：
     B1/B4 他人方案出厂 100%＝作者原样；调回 100% 又回到作者原样。
     B2    本机滑杆 40% → 只叠底色 alpha（0.18×0.4≈0.072），blur/投影/字色不动。
     B3    自己上传 CSS 同样叠乘，且美化预览与聊天页一致。
     B5    装扮页未启用方案小样不被站内玻璃盖掉；关面板摘 data-thumb-css。
     B6    卡片开关点开后用户卡片 CSS 生效；关掉后玻璃卡片照旧（反向）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bubop-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 412, VH = 860;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, WEB = 0, pass = 0, fail = 0;
let srv = null, chrome = null;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const CUST = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
  const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const WINTER = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
  const MV = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  console.log('— A 静态口径 —');
  ok('A1 core 有 bubOpPct（仅 <100 生效）/ syncCardGuardAttr',
    /XZ\.bubOpPct = function/.test(CORE) && /o >= 100\) return ''/.test(CORE) &&
    /XZ\.syncCardGuardAttr = function/.test(CORE));
  ok('A2 scopeRules 支持第 4 参 bubOp，仅给命中 .msg-bubble 的纯色 background 叠 color-mix',
    /function scopeRules\(css, scope, guard, bubOp\)/.test(CORE) &&
    /var BUB_TARGET =/.test(CORE) && /color-mix\(in srgb, ' \+ hm\[0\] \+ ' ' \+ bubOp/.test(CORE) &&
    /function mixBubDecl/.test(CORE));
  ok('A3 两条气泡 CSS 管道都传 bubOp，applyLook 同拍重铺',
    /scopeRules\(s, '\.cx', guard, op\)/.test(CORE) &&
    /XZ\.scopeRules\(raw, s, guard, op\)/.test(CUST) &&
    /XZ\.bubCssApply\(cidNow\)/.test(APP) && /XZ\.CustomLook\.apply\(\)/.test(APP));
  ok('A4 卡片开关让位(data-user-card-on)且小样用局部加权(thumbGuard)，不挂 html 全局状态',
    /html\[data-glass="1"\]:not\(\[data-user-card-on="1"\]\) #app :is\(/.test(MV) &&
    /function thumbGuard/.test(APP) && !/data-thumb-css/.test(WINTER + MV + APP));
  ok('A5 气泡透明度滑杆写明「调低连别人做的气泡一起变透；100%＝按气泡原本的样子」',
    /调低连别人做的气泡一起变透；100%＝按气泡原本的样子/.test(APP));

  const MIME = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml',
    '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.mp3':'audio/mpeg' };
  const staticSrv = http.createServer((req, res) => {
    let rel = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    if (rel === '/') rel = '/index.html';
    const file = path.join(SERVE, rel.replace(/^\/+/, ''));
    if (!file.startsWith(SERVE)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control':'no-store' });
      res.end(data);
    });
  });
  await new Promise((res) => staticSrv.listen(0, '127.0.0.1', () => { WEB = staticSrv.address().port; res(); }));
  srv = { kill: () => staticSrv.close() };
  const BASE = 'http://127.0.0.1:' + WEB + '/index.html';

  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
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
    const page = (list || []).find(t => t.type === 'page' && /about:blank|index\.html/.test(t.url));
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
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + JSON.stringify(r.error));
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

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(220); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(() => {
      var cid = XZ.contactId();
      XZ.push('ta','透明度探针一',null,cid);
      XZ.push('me','透明度探针二',null,cid);
      XZ.touch(); return true;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`document.querySelectorAll('.view.cx .msg-bubble').length >= 2`)) break;
      await sleep(100);
    }
    /* 放一套「别人做的磨砂气泡」进方案池并启用 */
    await ev(`(() => {
      var d = XZ.decoOf(XZ.contactId());
      d.bub.pool = [{name:'他人磨砂', css:'.msg-bubble{background:rgba(255,255,255,.18);backdrop-filter:blur(14px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.5)}'}];
      d.bub.at = 0; XZ.bubCssApply(XZ.contactId()); return true;
    })()`);

    const bubble = `(() => {
      var b = document.querySelector('.view.cx .msg-in .msg-bubble');
      var c = getComputedStyle(b);
      return { bg:c.backgroundColor, bf:c.backdropFilter||c.webkitBackdropFilter, sh:c.boxShadow,
        ink:c.color, opPct:XZ.bubOpPct(XZ.contactId()), opVar:getComputedStyle(document.documentElement).getPropertyValue('--bub-op') };
    })()`;

    console.log('— B 运行期：他人方案的本机透明度 —');
    const b1 = await ev(bubble);
    ok('B1 他人方案出厂（100%）＝作者原样，不动底色（反向对照）',
      b1 && b1.opPct === '' && /rgba\(255, 255, 255, 0\.18\)/.test(b1.bg || '') &&
      /blur\(14px\)/.test(b1.bf || ''), JSON.stringify(b1));

    const b2 = await ev(`(() => { XZ.lookSet(XZ.contactId(),'all','ext',{opacity:40}); XZ.applyLook(XZ.contactId()); return true; })()`) && await ev(bubble);
    const a1 = 0.18 * 0.4;
    const gotA = b2 && /\/ ([\d.]+)\)/.exec(b2.bg || '');
    ok('B2 本机滑杆 40% → 只叠底色（0.18×0.4≈0.072），blur/投影/字色不动',
      b2 && b2.opPct === '40%' && gotA && Math.abs(Number(gotA[1]) - a1) < 0.01 &&
      /blur\(14px\)/.test(b2.bf || '') && b2.sh === b1.sh && b2.ink === b1.ink, JSON.stringify(b2));

    await ev(`(() => {
      var c = XZ.CustomLook.cfg(); c.on = true;
      c.css = '.msg-bubble{background:rgba(20,120,200,.35);backdrop-filter:blur(8px)}';
      XZ.CustomLook.apply();
      XZ.openBeautySettings('bub');
      return true;
    })()`);
    await sleep(220);
    const b3 = await ev(`(() => {
      var chat = getComputedStyle(document.querySelector('.view.cx .msg-in .msg-bubble'));
      var pv = getComputedStyle(document.querySelector('.lk-pv .msg-in .msg-bubble') || document.querySelector('.lk-pv .msg-bubble'));
      return { chatBg:chat.backgroundColor, chatBf:chat.backdropFilter||chat.webkitBackdropFilter,
        pvBg:pv.backgroundColor, pvBf:pv.backdropFilter||pv.webkitBackdropFilter };
    })()`);
    const a2 = 0.35 * 0.4;
    const gotA2 = b3 && /\/ ([\d.]+)\)/.exec(b3.chatBg || '');
    ok('B3 自己上传 CSS 同样叠乘 40%，且美化预览与聊天页一致',
      b3 && gotA2 && Math.abs(Number(gotA2[1]) - a2) < 0.01 && b3.chatBg === b3.pvBg &&
      b3.chatBf === b3.pvBf, JSON.stringify(b3));

    await ev(`(() => {
      XZ.closeSheet();
      var cu = XZ.CustomLook.cfg(); cu.on = false; XZ.CustomLook.apply();
      XZ.lookSet(XZ.contactId(),'all','ext',{opacity:100}); XZ.applyLook(XZ.contactId());
      return true;
    })()`);
    const b4 = await ev(bubble);
    ok('B4 反向对照：滑杆拨回 100% 又回到作者原背景',
      b4 && b4.opPct === '' && /rgba\(255, 255, 255, 0\.18\)/.test(b4.bg || ''), JSON.stringify(b4));

    console.log('— C 运行期：装扮页候选方案小样 & 卡片开关 —');
    await ev(`(() => {
      var cu = XZ.CustomLook.cfg(); cu.on = false; XZ.CustomLook.apply();
      var d = XZ.decoOf(XZ.contactId()); d.bub.at = -1; XZ.bubCssApply(XZ.contactId());
      XZ.openDecoPanel(); return true;
    })()`);
    await sleep(260);
    const c1 = await ev(`(() => {
      var el = document.querySelector('.dk-th .msg-bubble');
      if (!el) return {err:'no thumb bubble'};
      var c = getComputedStyle(el);
      var th = document.getElementById('xzBubThumbs');
      return { bg:c.backgroundColor, bf:c.backdropFilter||c.webkitBackdropFilter,
        localGuard:!!(th && /background[^;]*!important/.test(th.textContent)),
        globalAttr:document.documentElement.getAttribute('data-thumb-css') };
    })()`);
    ok('C1 装扮页未启用方案小样照作者原样渲染（不被站内玻璃盖成默认）',
      c1 && c1.localGuard && !c1.globalAttr && /rgba\(255, 255, 255, 0\.18\)/.test(c1.bg || '') &&
      /blur\(14px\)/.test(c1.bf || ''), JSON.stringify(c1));

    await ev(`(() => {
      XZ.closeSheet();
      var cu = XZ.CustomLook.cfg(); cu.on = true;
      cu.cards = {ask:true,survey:true,divine:true,calm:true,invite:true};
      cu.css = '.msg-bubble{background:rgba(20,120,200,.35)} .msg-bubble.askc{background:rgba(255,0,0,.4)}';
      XZ.CustomLook.apply();
      XZ.push('ta','卡片题',{kind:'ask',ask:{type:'text',by:'ta',status:'answered',myText:'好'}},XZ.contactId());
      XZ.touch(); return true;
    })()`);
    await sleep(200);
    const c2 = await ev(`(() => {
      var el = document.querySelector('.view.cx .msg-bubble.askc');
      if (!el) return {err:'no askc'};
      var c = getComputedStyle(el);
      return { bg:c.backgroundColor, cardAttr:document.documentElement.getAttribute('data-user-card-on') };
    })()`);
    ok('C2 点开「卡片」开关后用户卡片 CSS 真上墙（不再被玻璃卡片整组盖掉）',
      c2 && c2.cardAttr === '1' && /(?:\/|,\s*)0\.4\)/.test(c2.bg || ''), JSON.stringify(c2));

    await ev(`(() => { var cu = XZ.CustomLook.cfg(); cu.cards = {}; XZ.CustomLook.apply(); return true; })()`);
    const c3 = await ev(`(() => {
      var el = document.querySelector('.view.cx .msg-bubble.askc');
      var c = getComputedStyle(el);
      return { bg:c.backgroundColor, cardAttr:document.documentElement.getAttribute('data-user-card-on'), cards:JSON.stringify(XZ.CustomLook.cfg().cards) };
    })()`);
    ok('C3 反向对照：关掉卡片开关，玻璃卡片照旧且让位属性摘掉',
      c3 && !c3.cardAttr && !/(?:\/|,\s*)0\.4\)/.test(c3.bg || ''), JSON.stringify(c3));

    ok('Z 无 JS 运行时报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { if (srv) srv.kill(); } catch (e) {}
  }
  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  process.exitCode = fail ? 1 : 0;
})();
