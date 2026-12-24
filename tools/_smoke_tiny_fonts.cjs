/* _smoke_tiny_fonts.cjs — 其余页面小字号补齐（2026-12-24，v514）
   守：上一轮 _smoke_page_layout 没罩到的页（首页天气小牌 / 美化设置 / 商城 / 外卖 /
   精神体 / 电台 / 监视卡 / 回复设置页签角标 / 功能开关 / 侧边栏）里，可见正文与标签
   一律 ≥11px（mono 小戳 ≥9.5px 仍算过；读屏用 sr-only 的 1px 元素不算）。
   跑法：node tools/_smoke_tiny_fonts.cjs（XZ_SERVE=dist 量产物） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-tiny-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); } };
let PORT = 0;
function getJSON(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); }); }

(async () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  console.log('[0] 静态：v514 小字号补齐段在');
  ok('v514 段存在且列出主要选择器', /v514 · 其余页面小字号补齐/.test(css) &&
    /\.cx-wxchip\{font-size:11px\}/.test(css) && /\.sppage \.sp-rd-t\{font-size:11px\}/.test(css) &&
    /#takeoutPanel\.wm-page \.wm-item \.wm-main small\{font-size:11px/.test(css) &&
    /\.drawer-list \.drawer-item \.dl small\{font-size:11px\}/.test(css));
  ok('高特异度补丁（cx-namecard 天气小牌 / 抽屉一起解压描述）', /\.cx-namecard \.cx-wxchip\{font-size:11px\}/.test(css) &&
    /html:not\(\[data-lang="en"\]\) \.drawer-list > \.dw-top \.dw-relax \.dwr-tx small\{font-size:11px\}/.test(css));
  console.log('[0b] 静态：v524 统计／通话记录／权限页／揉一揉小字补齐段在');
  ok('v524 段存在：统计标签/说明、通话卡头、权限三格、揉一揉副标提到 11px，榜单句子去两行裁切',
    /v524 · 统计 \/ 通话记录 \/ 权限页 \/ 揉一揉/.test(css) &&
    /\.st-tile span,\.st-tlsub,\.st-note\{font-size:11px\}/.test(css) &&
    /\.st-rrow p\{display:block;overflow:visible;-webkit-line-clamp:unset\}/.test(css) &&
    /\.cl-mn i,\.cl-who\{font-size:11px\}/.test(css) &&
    /\.pp-stats small,\.pp-gate\{font-size:11px\}/.test(css) &&
    /\.ru-chip-tx i,\.ru-tip,\.ru-link\{font-size:11px\}/.test(css) &&
    /\.chat-day span\{font-size:11px\}/.test(css));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(SERVE, p);
    if (!fp.startsWith(SERVE) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const sport = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) { try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!PORT) await sleep(150); }
    let list; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + ((r.result.exceptionDetails.exception || {}).description || '')); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Page.navigate', { url: 'http://127.0.0.1:' + sport + '/index.html?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) { await sleep(300); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var e=document.getElementById('boot');if(e&&e.parentNode)e.parentNode.removeChild(e);return 1;})()`);
    await sleep(400);

    const tinyExpr = `(function(){
      var out=[];
      [].forEach.call(document.querySelectorAll('.stage *, aside.drawer *'),function(e){
        if(e.closest('[hidden]')) return;
        var cs=getComputedStyle(e); if(cs.display==='none'||cs.visibility==='hidden') return;
        var r=e.getBoundingClientRect();
        if(!(r.width>2&&r.height>2)) return; /* 1px 读屏 sr-only 不算 */
        var hasText=false; for(var i=0;i<e.childNodes.length;i++){if(e.childNodes[i].nodeType===3&&e.childNodes[i].textContent.trim())hasText=true;}
        if(!hasText) return;
        if(e.matches && e.matches('.num > span')) return; /* 单位符号 % / 分（v11871 口径，不算正文） */
        var fs=parseFloat(cs.fontSize)||0;
        if(fs>=11) return;
        var mono=/mono/i.test(cs.fontFamily);
        if(mono&&fs>=9.5) return;
        out.push((e.className||e.tagName)+' '+fs+'px "'+e.textContent.trim().slice(0,12)+'"');
      });
      return out.filter(function(x,i){return out.indexOf(x)===i;});
    })()`;
    console.log('\n[1] 430 宽逐页：可见正文/标签 ≥11px');
    /* 给统计页留一条消息，否则记录页是空态（量不到三格标签与说明句） */
    await ev(`(function(){try{XZ.push('me','测试一下小字统计',{},'c0');}catch(e){}return 1;})()`);
    for (const rt of ['home', 'appearance', 'shop', 'takeout', 'spirit', 'radio', 'watch', 'ta', 'feats', 'records', 'rua', 'perm']) {
      await ev(`XZ.go(${JSON.stringify(rt)}); 1`); await sleep(850);
      await ev(`(function(){var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
      const bad = await ev(tinyExpr);
      ok(rt + ' 无 <11px 可见小字', bad.length === 0, bad);
    }
    console.log('\n[1b] 监视 · TA 的日记页签：可见正文/标签 ≥11px');
    await ev(`XZ.go('watch?tab=diary'); 1`); await sleep(850);
    await ev(`(function(){var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
    const badDia = await ev(tinyExpr);
    ok('watch?tab=diary 无 <11px 可见小字', badDia.length === 0, badDia);

    console.log('\n[2] 侧边栏：目录行描述 / 一起解压描述 / 天气瓦片副标 ≥11px');
    await ev(`XZ.go('home'); 1`); await sleep(700);
    await ev(`XZ.openDrawer(); 1`); await sleep(800);
    const badDrawer = await ev(tinyExpr);
    ok('抽屉无 <11px 可见小字', badDrawer.length === 0, badDrawer);
    await ev(`XZ.closeDrawer && XZ.closeDrawer(); 1`);

    console.log('\n[3] 320 窄屏：改完字号后整页不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    for (const rt of ['spirit', 'takeout', 'shop', 'appearance', 'records', 'rua', 'perm']) {
      await ev(`XZ.go(${JSON.stringify(rt)}); 1`); await sleep(800);
      const r = await ev(`(function(){var de=document.documentElement;return {sw:de.scrollWidth,vw:innerWidth};})()`);
      ok(rt + ' 320 宽不横溢', r.sw <= r.vw + 1, r);
    }

    console.log('\n[4] 零异常');
    ok('控制台无异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) { console.error('ERR', e && e.stack || e); fail++; }
  finally { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} server.close(); }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})();
