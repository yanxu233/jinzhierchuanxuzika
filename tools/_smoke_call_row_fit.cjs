/* ===========================================================
   _smoke_call_row_fit.cjs — 通话动作排不飞出屏幕（2026-12-03）
   跑法：node tools/_smoke_call_row_fit.cjs（自起 8962 dev server；CDP，需 Chrome）

   口径（用户：视频通话截图圈住底部那一排——「圈起来的地方 ui 显示不正常，飞出屏幕了」）：
     R1. 源码：.call-acts-main 按等分列（width:100% + .call-btn flex:1 1 0 / padding:0），
         说明字允许折行；「实时回复」的小字不再写二十来字的长句。
     R2. 运行期 320/360/393/430 四档：视频档五枚都在屏内、互不重叠、整排不宽于通话页；
         说明字不被横向裁掉；页面没有横向溢出。
     R3. 系统字体放大（textZoom 1.4）：仍不飞出屏幕（字折行，排不横向溢出）。
     R4. 语音档四枚同样在屏内（等分列对 4 枚也成立）。
     R5. 反向对照：现场把旧口径（内容宽度 + nowrap + 按钮 6px 内距）注回去，
         393 宽必须量出整排溢出（证明这支量具真的量得到）。
     R6. 零异常。
   ⚠ 量具挑标签先滤 chrome-extension://（这台机器的 /json/list 第一条常是常驻扩展页）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_FIXED = 8962;
const BASE = 'http://127.0.0.1:' + PORT_FIXED + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callrow-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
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
/* 剥注释再断言：CSS/JS 的注释里正写着旧口径（nowrap、长句），不剥就永远假绿。 */
function stripComments(s) {
  return String(s).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');

  /* ===================== R1. 源码 ===================== */
  console.log('  -- R1. 源码：等分列＋说明字可折行＋小字收短 --');
  const css = fs.readFileSync(path.join(rootDir, 'css/muse-views.css'), 'utf8');
  const cssNC = stripComments(css);
  const js = fs.readFileSync(path.join(rootDir, 'js/view-chuanxun.js'), 'utf8');
  const jsNC = stripComments(js);

  ok('动作排整排吃满通话页宽度（.call-acts-main{width:100%…}）',
    /\.call-acts-main\{[^}]*width:100%/.test(cssNC));
  ok('五枚等分（flex:1 1 0 + min-width:0 + padding:0）',
    /\.call-acts-main \.call-btn\{[^}]*flex:1 1 0[^}]*min-width:0[^}]*padding:0/.test(cssNC));
  ok('说明字放不下就折行（.cb-sub{white-space:normal}）',
    /\.call-acts-main \.cb-sub\{[^}]*white-space:normal/.test(cssNC));
  ok('动作排只留图标＋名字：说明字收起、圆盘收一档',
    /\.call-acts-main \.cb-sub\{display:none\}/.test(cssNC) &&
    /\.call-acts-main \.cb-ic\{width:44px;height:44px\}/.test(cssNC));
  ok('关掉浏览器的窄块字号自动放大（text-size-adjust:none）',
    /\.call-acts\{[^}]*text-size-adjust:none/.test(cssNC));
  ok('「实时回复」小字不再写「点一下改成正常回复节奏」的长句',
    jsNC.indexOf('点一下改成正常回复节奏') < 0 &&
    jsNC.indexOf("subOn: '快到近零点几秒'") >= 0 &&
    jsNC.indexOf("sub: '按正常回复节奏'") >= 0);

  /* ===================== 起服务 + 浏览器 ===================== */
  const server = http.createServer((req, res) => {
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
  await new Promise(r => server.listen(PORT_FIXED, '127.0.0.1', r));
  console.log('  (自起 ' + PORT_FIXED + ' dev server)');

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=393,' + VH, '--no-proxy-server', 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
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
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['你好呀','今天吃了吗','在忙什么']);
      window.__cidA = XZ.contactId();
      XZ.setContact(window.__cidA);
      XZ.callSet({ incomingEnable:false, ringMin:1, ringMax:1, voiceGreetProb:0, talkEnable:false,
                   answerProb:100, rejectProb:0, missProb:0, busyProb:0 });
      XZ.behaviorOf(window.__cidA).rcProb = 0;
      XZ.nightOn = function(){ return false; };
      XZ.save(); return 1;
    })()`);

    /* 量一档：开一通、摘公告、量整排与每一枚。kind=video/voice。 */
    const openCall = async (kind) => {
      await ev(`(function(){var ov=document.querySelector('.call-ov'); if(ov){var b=ov.querySelector('[data-act="end"]'); if(b) b.click();} return 1;})()`);
      await until(`!document.querySelector('.call-ov')`, 2500);
      await ev(`XZ.data.activeChat = window.__cidA; XZ.openCall('${kind}')`);
      const up = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 5000);
      await sleep(500);
      await ev(`(function(){var h=document.querySelector('.hello'); if(h) h.remove(); return 1;})()`);
      return up;
    };
    const measure = () => ev(`(function(){
      var ov=document.querySelector('.call-ov');
      var main=ov.querySelector('.call-acts-main');
      if (!ov || !main) return {err:'no-row'};
      var ow=ov.clientWidth;
      var btns=[].map.call(main.querySelectorAll('.call-btn'), function(b){
        var r=b.getBoundingClientRect();
        var sub=b.querySelector('.cb-sub');
        return { act:b.dataset.act, l:+r.left.toFixed(1), r:+r.right.toFixed(1),
                 sub:sub?sub.textContent:'', subClipped: sub ? sub.scrollWidth>sub.clientWidth+1 : false };
      });
      var mr=main.getBoundingClientRect();
      var acts=ov.querySelector('.call-acts');
      var ar=acts.getBoundingClientRect();
      var ic=main.querySelector('.cb-ic');
      var ir=ic.getBoundingClientRect();
      var subsHidden=[].every.call(main.querySelectorAll('.cb-sub'), function(s){ return getComputedStyle(s).display==='none'; });
      var rowBottom=0;
      [].forEach.call(main.querySelectorAll('.call-btn'), function(b){ rowBottom=Math.max(rowBottom, b.getBoundingClientRect().bottom); });
      var overlaps=[];
      for (var i=1;i<btns.length;i++){ if (btns[i].l < btns[i-1].r - 0.5) overlaps.push(btns[i-1].act+'|'+btns[i].act); }
      return {
        ow: ow, ovH: ov.clientHeight,
        mainL:+mr.left.toFixed(1), mainR:+mr.right.toFixed(1),
        mainW:+mr.width.toFixed(1),
        actsBottom:+ar.bottom.toFixed(1),
        rowBottom:+rowBottom.toFixed(1),
        icW:+ir.width.toFixed(1),
        subsHidden: subsHidden,
        docW: document.documentElement.scrollWidth,
        btns: btns, overlaps: overlaps,
        outLeft: btns.filter(function(b){return b.l < -0.5;}).map(function(b){return b.act;}),
        outRight: btns.filter(function(b){return b.r > ow+0.5;}).map(function(b){return b.act;}),
        subClipped: btns.filter(function(b){return b.subClipped;}).map(function(b){return b.act;}),
        noSub: btns.filter(function(b){return !b.sub;}).map(function(b){return b.act;})
      };
    })()`);

    const judge = (label, m, wantN) => {
      ok(label + '：' + wantN + ' 枚都在屏内（左 ≥0、右 ≤ 页宽）',
        m && m.btns.length === wantN && m.outLeft.length === 0 && m.outRight.length === 0,
        m && ('ow=' + m.ow + ' L/R=' + JSON.stringify(m.btns.map(b => [b.act, b.l, b.r]))));
      ok(label + '：整排不宽于通话页、说明字没被横向裁',
        m && m.mainL >= -0.5 && m.mainR <= m.ow + 0.5 && m.subClipped.length === 0,
        m && ('main=' + m.mainL + '..' + m.mainR + ' clipped=' + JSON.stringify(m.subClipped)));
      ok(label + '：五枚互不重叠、页面没有横向溢出',
        m && m.overlaps.length === 0 && m.docW <= m.ow + 0.5,
        m && ('overlaps=' + JSON.stringify(m.overlaps) + ' docW=' + m.docW));
      ok(label + '：整排可见内容不越过通话页底边（没被屏幕裁掉）',
        m && m.rowBottom <= m.ovH + 0.5,
        m && ('rowBottom=' + m.rowBottom + ' ovH=' + m.ovH + ' actsBottom=' + m.actsBottom));
      ok(label + '：说明字收起、圆盘 44（按钮不再那么大）',
        m && m.subsHidden && Math.abs(m.icW - 44) < 0.6,
        m && ('subsHidden=' + m.subsHidden + ' icW=' + m.icW));
    };

    /* ===================== R2. 四档宽度 ===================== */
    for (const w of [320, 360, 393, 430]) {
      console.log('  -- R2. ' + w + ' 宽：视频五枚都在屏内 --');
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: VH, deviceScaleFactor: 2, mobile: true });
      ok(w + ' 宽：视频通话开出', await openCall('video'));
      const m = await measure();
      judge(w + ' 宽', m, 5);
      ok(w + ' 宽：小字都有字（没被收成空）', m && m.noSub.length === 0, m && JSON.stringify(m.btns.map(b => b.sub)));
    }

    /* ===================== R3. 系统字体放大 ===================== */
    console.log('  -- R3. 393 宽 + 系统字体放大 1.4 / 2.0：仍不飞出屏幕 --');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: VH, deviceScaleFactor: 2, mobile: true });
    for (const z of [1.4, 2.0]) {
      ok('放大 ' + z + ' 前先开一通视频', await openCall('video'));
      await ev(`(function(z){
        var ov=document.querySelector('.call-ov');
        [].forEach.call(ov.querySelectorAll('*'), function(e){
          var fs=parseFloat(getComputedStyle(e).fontSize);
          if (fs) e.style.fontSize=(fs*z)+'px';
        });
        return 1;
      })(${z})`);
      await sleep(300);
      const mz = await measure();
      judge('字体放大 ' + z, mz, 5);
    }

    /* ===================== R4. 语音四枚 ===================== */
    console.log('  -- R4. 393 宽：语音四枚也在屏内 --');
    ok('语音通话开出', await openCall('voice'));
    const mv = await measure();
    judge('语音档', mv, 4);

    /* ===================== R5. 反向对照 ===================== */
    console.log('  -- R5. 反向对照：注回旧口径（长句 + 内容宽度 + nowrap），393 宽必须量出溢出 --');
    ok('反向前再开一通视频', await openCall('video'));
    const before = await measure();
    await ev(`(function(){
      /* 旧口径是「长句 + 内容宽度 + nowrap」三件一起才溢出：只注 CSS 不还原长句，
         小字已经被收短，量出来仍是 368px（假绿）。这里把两件都放回去。 */
      var rt=document.querySelector('.call-ov [data-act="rt"] .cb-sub');
      if (rt) rt.textContent='快到近零点几秒 · 点一下改成正常回复节奏';
      var st=document.createElement('style');
      st.id='__oldRow';
      st.textContent='.call-acts-main{width:auto!important;max-width:none!important;padding:0!important}' +
        '.call-acts-main .call-btn{flex:0 0 auto!important;padding:1px 6px!important}' +
        '.call-acts-main .cb-sub{display:block!important;white-space:nowrap!important}' +
        '.call-acts-main .cb-lb{max-width:none!important}';
      document.head.appendChild(st);
      return 1;
    })()`);
    await sleep(250);
    const old = await measure();
    ok('旧口径下整排真的溢出（量具量得到）',
      before && old && (old.mainR > old.ow + 1 || old.outRight.length > 0 || old.outLeft.length > 0),
      old && ('new main=' + before.mainL + '..' + before.mainR + '  old main=' + old.mainL + '..' + old.mainR + ' outR=' + JSON.stringify(old.outRight) + ' outL=' + JSON.stringify(old.outLeft)));
    ok('撤掉反向样式后回到屏内', await ev(`(function(){
      var st=document.getElementById('__oldRow'); if(st) st.remove();
      var ov=document.querySelector('.call-ov'); var main=ov.querySelector('.call-acts-main');
      var r=main.getBoundingClientRect(); var o=ov.getBoundingClientRect();
      return r.left >= -0.5 && r.right <= o.width+0.5;
    })()`));

    ok('全程零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }

  console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
