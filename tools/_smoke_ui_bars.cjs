/* 序字卡 · 两处「游离竖条 / 假拖拽把手」量具（2026-12-25）
   守两件 UI 缺陷不再回来：
   ① 字符详情卡 .gs-one 上 v135 的左侧 3px 装订线（::before）已撤掉——
      它贴 left:0、卡片 v464 换成 16px 圆角玻璃卡后在圆角外露出两截，像一根游离灰竖条；
      现在 ::before content 必须是 none，卡片仍是圆角玻璃卡。
   ② 「联系人正在翻字卡」面板顶部的 .cxcs-grip 假拖拽把手已去掉（面板没有拖拽手势），
      DOM 不再渲染、旧缓存样式也 display:none，头部保有头像 / 标题 / 关闭钮与上内距。
   用法：node tools/_smoke_ui_bars.cjs（自起随机端口；XZ_ROOT=dist 走产物） */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VW = 430, VH = 920;
const PROFILE = path.join(os.tmpdir(), 'xz-ui-bars-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, (r) => {
    let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    console.log('\n[0] 静态：两处规则与标记');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    const jsSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
    ok('字符详情卡撤掉 ::before 装订线（v528 兜底）', /\.gs-one::?before\{content:none!important;display:none!important\}/.test(cssSrc));
    ok('翻字卡面板不再渲染 .cxcs-grip 假把手', jsSrc.indexOf('cxcs-grip') < 0);
    ok('旧缓存 .cxcs-grip 也 display:none 兜底', /\.cxcs-grip\{display:none!important\}/.test(cssSrc));
    ok('面板头部上内距补到 16px', /\.cxcs-head\{[^}]*padding:16px 18px 10px/.test(cssSrc));

    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('Chrome devtools did not start');
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('No page target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + ((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const clearConfirm = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var c=document.querySelector('.confirm'); if(!c) return false; var b=c.querySelector('[data-r="off"]') || Array.prototype.find.call(c.querySelectorAll('button'), function(x){return /先不用|暂时/.test(x.textContent||'');}); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(100);
      }
    };
    const clearHello = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok') || h.querySelector('.hello-x'); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(120);
      }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await clearConfirm(); await clearHello();
    await sleep(250);

    console.log('\n[1] 字符详情卡：没有游离的左侧竖条');
    await ev(`(function(){
      var cid = XZ.contactId();
      XZ.push('me', '我们的下午从一杯热水开始。', {}, cid);
      var o = (XZ.GLYPHS && XZ.GLYPHS[0] && XZ.GLYPHS[0].list && XZ.GLYPHS[0].list[0]) || null;
      var gl = (XZ.glyphPoolSize && XZ.GLYPHS) ? XZ.GLYPHS[0].list[0] : null;
      if (!gl) { for (var i=0;i<XZ.GLYPHS.length && !gl;i++){ var b=XZ.GLYPHS[i]; if(b && b.list && b.list.length) gl=b.list[0]; } }
      try { XZ.openGlyphSheet({ id: gl.w, who: 'ta', t: Date.now() }); } catch (e) { return 'ERR ' + e.message; }
      return gl.w;
    })()`).then((r) => console.log('  open glyph =', r));
    await sleep(650);
    const glyph = await ev(`(function(){
      var ov = document.querySelector('.ov.gs-ov');
      var one = ov && ov.querySelector('.gs-one');
      if (!one) return null;
      var pb = getComputedStyle(one, '::before');
      var pa = getComputedStyle(one, '::after');
      var cs = getComputedStyle(one);
      var r = one.getBoundingClientRect();
      var sheet = ov.querySelector('.sheet');
      var oy = sheet ? getComputedStyle(sheet).backgroundColor : '';
      // 卡片左缘外侧不应再有任何细长条元素（除卡片本身）
      var stray = [];
      ov.querySelectorAll('*').forEach(function(el){
        var b = el.getBoundingClientRect();
        var s = getComputedStyle(el);
        if (b.width > 0 && b.width <= 12 && b.height > 80 && b.left > 5 && b.left < 60 && s.display !== 'none' && s.visibility !== 'hidden') stray.push(el.className || el.tagName);
      });
      return { before: pb.content, beforeDisp: pb.display, after: pa.content, radius: cs.borderRadius, w: Math.round(r.width), h: Math.round(r.height), stray: stray, ov: oy };
    })()`);
    ok('字符详情卡打开了', !!glyph, JSON.stringify(glyph));
    ok('::before 装订线已撤（content:none）', glyph && glyph.before === 'none', JSON.stringify({ before: glyph && glyph.before, disp: glyph && glyph.beforeDisp }));
    ok('卡片仍是圆角玻璃卡（≥14px）', glyph && parseFloat(glyph.radius || '0') >= 14, glyph && glyph.radius);
    ok('卡片左缘外侧没有游离细长条元素', glyph && glyph.stray && glyph.stray.length === 0, JSON.stringify(glyph && glyph.stray));
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    await sleep(350);

    console.log('\n[2] 翻字卡面板：没有假拖拽把手');
    const opened = await ev(`(function(){
      try { if (!XZ.cxCardSearchPreview) return 'no-api'; XZ.cxCardSearchPreview(); return 'ok'; }
      catch (e) { return 'ERR ' + e.message; }
    })()`);
    console.log('  open cardsearch =', opened);
    await sleep(500);
    const panel = await ev(`(function(){
      var el = document.getElementById('cxCardSearch');
      var p = el && el.querySelector('.cx-cardsearch-panel');
      if (!p) return null;
      var head = p.querySelector('.cxcs-head');
      var ava = p.querySelector('.cxcs-ava');
      var x = p.querySelector('.cxcs-x');
      var box = p.getBoundingClientRect();
      var hr = head ? head.getBoundingClientRect() : null;
      var ar = ava ? ava.getBoundingClientRect() : null;
      return {
        grip: !!p.querySelector('.cxcs-grip'),
        headTopGap: ar ? Math.round(ar.top - box.top) : null,
        headVisible: !!(head && hr.height > 20),
        hasAva: !!ava && ar.width > 0,
        hasX: !!x && x.getBoundingClientRect().width > 0,
        overflowX: p.scrollWidth - p.clientWidth,
        innerText: (p.innerText || '').slice(0, 30)
      };
    })()`);
    ok('翻字卡面板打开了', !!panel, JSON.stringify(panel));
    ok('面板里没有 .cxcs-grip 假把手节点', panel && panel.grip === false);
    ok('头部头像 / 关闭钮都在且可见', panel && panel.hasAva && panel.hasX && panel.headVisible, JSON.stringify(panel && { ava: panel.hasAva, x: panel.hasX, head: panel.headVisible }));
    ok('头部落位正常（上留白 12~24px）且无横向溢出', panel && panel.headTopGap >= 12 && panel.headTopGap <= 24 && panel.overflowX <= 1, JSON.stringify(panel && { gap: panel.headTopGap, ox: panel.overflowX }));
    await ev(`(function(){ try { XZ.cxCardSearchClose && XZ.cxCardSearchClose(false); } catch (e) {} return 1; })()`);
    await sleep(250);

    console.log('\n[3] 零异常');
    ok('控制台无异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('SMOKE FAIL', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
