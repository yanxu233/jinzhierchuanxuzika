/* 居中浮层在矮屏上的可达性（2026-12-02）
   背景：iOS 键盘/矮屏会把「居中且不能滚」的浮层上下切掉。
   ① 源码：确认框与内测门都吃「可滚动居中」；门的高度吃 --xzk-kb（键盘高）。
   ② 运行期：390×240 下弹一个长文案确认框——
      面板从非负坐标开始、遮罩可滚、按钮能滚到；390×844 仍居中。
   ③ 零异常。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8833, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-overlayfit-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');

const css = read('css/muse-views.css');
chk('源码：确认框可滚动居中', /v268 · 确认框\/内测门/.test(css) && /\.confirm\{[\s\S]*?overflow-y:auto/.test(css) && /\.confirm-box\{margin:auto\}/.test(css));
chk('源码：内测门高度吃 --xzk-kb', /\.gate\{[\s\S]*?calc\(100dvh - var\(--xzk-kb,0px\)\)/.test(css) && /\.gate-card\{margin:auto\}/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, buf) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(buf);
  });
});

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 9000)) { try { const v = await ev(expr); if (v) return v; } catch (e) {} await sleep(200); } return null; };
    await send('Runtime.enable'); await send('Page.enable');

    /* 矮屏：长文案确认框 */
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 240, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await waitFor('!!(window.XZ && XZ.confirm && document.body && document.body.dataset.view)', 12000);
    /* 启动时可能先弹「找到更早的自动备份」——先收掉，否则 querySelector('.confirm')
       会量到那一张（2026-12-04 审计：nConf=2，量到的是 200px 高的备份框）。 */
    await ev(`(function(){document.querySelectorAll('.confirm').forEach(function(c){var no=c.querySelector('[data-r="0"]');if(no)no.click();if(c.parentNode)c.parentNode.removeChild(c);});return 1})()`);
    await sleep(200);
    await ev(`(function(){ XZ.confirm({ title: '清除这一组？', body: '这一组连同里面的字卡一起没了，收不回来。'.repeat(6), okText: '清 除', cancelText: '再 想 想' }); return 1; })()`);
    await sleep(500);
    const short = await ev(`(function(){
      var all=document.querySelectorAll('.confirm'), m=all[all.length-1], b=m&&m.querySelector('.confirm-box');
      if(!m||!b) return null;
      var r=b.getBoundingClientRect(), cs=getComputedStyle(m);
      return { top:Math.round(r.top), bottom:Math.round(r.bottom), vh:innerHeight,
        overflow:cs.overflowY, clientH:m.clientHeight, scrollH:m.scrollHeight, scrollTop:m.scrollTop,
        nConf:document.querySelectorAll('.confirm').length,
        boxH:Math.round(r.height), boxDisp:getComputedStyle(b).display, boxPos:getComputedStyle(b).position,
        kids:[].map.call(b.children,function(c){var q=c.getBoundingClientRect();return c.tagName+':'+Math.round(q.top)+'~'+Math.round(q.bottom);}),
        btnRect:(function(){var x=m.querySelector('[data-r="1"]');if(!x)return null;var q=x.getBoundingClientRect();return [Math.round(q.top),Math.round(q.bottom)];})(),
        btnVisible:(function(){var x=m.querySelector('[data-r="1"]'); if(!x) return false; var q=x.getBoundingClientRect(); return q.top>=0 && q.top<innerHeight;})() };
    })()`);
    chk('矮屏：确认框从非负坐标开始', !!short && short.top >= 0 && short.top < short.vh, short);
    chk('矮屏：遮罩可滚动', !!short && short.overflow === 'auto' && short.scrollH >= short.clientH, short);
    chk('矮屏：确认按钮可滚到可见区', !!short && short.btnVisible, short);
    await ev('XZ.confirmClose()');
    await sleep(200);

    /* 正常屏：仍居中 */
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(500);
    await ev(`(function(){ XZ.confirm({ title: '确 认', body: '一句话。' }); return 1; })()`);
    await sleep(400);
    const tall = await ev(`(function(){var all=document.querySelectorAll('.confirm-box');var b=all[all.length-1]; if(!b) return null; var r=b.getBoundingClientRect(); return {top:Math.round(r.top),bottom:Math.round(r.bottom),vh:innerHeight};})()`);
    chk('正常屏：确认框仍居中（上下都有余量）', !!tall && tall.top > 80 && tall.bottom < tall.vh - 80, tall);
    await ev('XZ.confirmClose()');

    /* ---------- 窄屏 + 系统字体放大：确认按钮的字不许被裁（CSS v321） ---------- */
    console.log('[2b] 280×727 · 字号 ×1.35：确认按钮标签不裁');
    await send('Emulation.setDeviceMetricsOverride', { width: 280, height: 727, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await ev(`(function(){document.querySelectorAll('.confirm').forEach(function(c){var no=c.querySelector('[data-r="0"]');if(no)no.click();if(c.parentNode)c.parentNode.removeChild(c);});return 1})()`);
    await ev(`(function(){ XZ.confirm({ title: '清除这一组？', body: '这一组连同里面的字卡一起没了，收不回来。'.repeat(4), okText: '清 除', cancelText: '再 想 想' }); return 1; })()`);
    await sleep(450);
    await ev(`(function(z){var a=document.querySelectorAll('.app *'),v=[];for(var i=0;i<a.length;i++){var f=parseFloat(getComputedStyle(a[i]).fontSize)||0;if(f>0)v.push([a[i],f]);}for(var j=0;j<v.length;j++)v[j][0].style.fontSize=(v[j][1]*z)+'px';})(${1.35})`);
    await sleep(300);
    const cf = await ev(`(function(){var all=document.querySelectorAll('.confirm');var m=all[all.length-1];if(!m)return null;var btns=m.querySelectorAll('.confirm-acts button');var out=[];for(var i=0;i<btns.length;i++){var b=btns[i],r=b.getBoundingClientRect();out.push({lb:(b.textContent||'').trim(),sh:b.scrollHeight,ch:b.clientHeight,h:Math.round(r.height),top:Math.round(r.top),bot:Math.round(r.bottom)});}return {vh:innerHeight,btns:out};})()`);
    chk('两枚按钮都在', !!cf && cf.btns.length === 2, cf);
    chk('放大后按钮内容不被竖裁', !!cf && cf.btns.every(function(b){return b.sh <= b.ch + 2;}), cf && cf.btns);
    chk('按钮没被裁出屏幕', !!cf && cf.btns.every(function(b){return b.top >= -1 && b.bot <= cf.vh + 1;}), cf && cf.btns);
    await ev(`(function(){var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';try{XZ.confirmClose()}catch(e){}})()`);
    await sleep(200);

    chk('零异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ 量具崩了：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
