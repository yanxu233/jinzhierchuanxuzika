/* 序字卡 · 夜档对比度巡检（2026-12-02）
   量什么：把主题切到 night（冬档），逐条路由对页面上每个可见文本算
   「文字色 × 合成背景色」的 WCAG 对比度；低于 3.0 记红，低于 4.5 记提示。
   背景带图的元素跳过（页面底图/照片上无法用纯色口径判断）。

   为什么有这条：品牌色/内联色是给白天浅纸调的，夜档深纸上很容易压成
   3.1~3.6:1（外卖店卡就是这样被截出来的）。白天一个像素不改，夜里单独修。

   用法：node tools/_smoke_night_contrast.cjs   （自起 8934）
   可选：XZ_ROUTES=cards,shop,takeout 只跑几条；CHROME=… 指定浏览器。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.XZ_PORT || 8934);
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nightc-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROUTES = (process.env.XZ_ROUTES || 'cards,shop,takeout,appearance,letter,divine,glyph,settings,profile,spirit,period,records').split(',');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise((res, rej) => { const n = ++id; const t = setTimeout(() => { waits.delete(n); rej(new Error('cdp ' + method)); }, 20000); waits.set(n, m => { clearTimeout(t); res(m); }); bws.send(JSON.stringify({ id: n, method, params: params || {} })); });

  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (method, params) => new Promise((res, rej) => { const n = ++pid; const t = setTimeout(() => { ww.delete(n); rej(new Error('wev ' + method)); }, 20000); ww.set(n, m => { clearTimeout(t); res(m); }); ws.send(JSON.stringify({ id: n, method, params: params || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => (r.result && r.result.result && r.result.result.value));

  try {
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ&&XZ.data&&XZ.newGroup)')) break; await sleep(300); }
    await sleep(2000);
    await ev(`(function(){var b=document.querySelector('.hello .hello-btn,.hello [data-act],.hello button');if(b)b.click();var o=document.querySelector('.hello');if(o&&o.parentNode)o.parentNode.removeChild(o);return true})()`);
    await ev(`XZ.data.settings.theme='night';XZ.applyTheme();document.documentElement.setAttribute('data-season','winter');'ok'`);

    for (const route of ROUTES) {
      for (let i = 0; i < 12; i++) {
        await ev(`location.hash='#/${route}'`); await sleep(800);
        if ((await ev(`(window.XZ&&XZ.view)||''`)) === route) break;
      }
      await sleep(1200);
      await ev(`XZ.applyTheme()`);
      await ev(`(function(){var o=document.querySelector('.hello');if(o&&o.parentNode)o.parentNode.removeChild(o);return true})()`);
      const r = await ev(`(function(){
        function parse(s){var m=s.match(/rgba?\\(([^)]+)\\)/);if(!m)return null;var a=m[1].split(',').map(parseFloat);return [a[0],a[1],a[2],a.length>3?a[3]:1];}
        function lum(c){var f=function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);}
        function ratio(f,b){var l1=lum(f),l2=lum(b);return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);}
        function comp(fg,bg){var a=fg[3];return [fg[0]*a+bg[0]*(1-a),fg[1]*a+bg[1]*(1-a),fg[2]*a+bg[2]*(1-a),1];}
        var bad=[],sev=[];
        var nodes=document.querySelectorAll('body *');
        for(var i=0;i<nodes.length;i++){var n=nodes[i];
          if(!n.offsetParent&&n.tagName!=='BODY')continue;
          var cs=getComputedStyle(n);
          var fg=parse(cs.color);if(!fg||fg[3]<.05)continue;
          var bg=[255,255,255,1];(function(){var h=parse(getComputedStyle(document.documentElement).backgroundColor),b=parse(getComputedStyle(document.body).backgroundColor);if(h&&h[3]>0)bg=comp(h,bg);if(b&&b[3]>0)bg=comp(b,bg);if(bg[0]===255&&bg[1]===255&&bg[2]===255){var v=(getComputedStyle(document.body).getPropertyValue('--bg')||'').trim();var m=v.match(/#([0-9a-f]{6})/i);if(m){var x=parseInt(m[1],16);bg=[x>>16&255,x>>8&255,x&255,1];}}})();var known=true,el=n,guard=0,chain=[];
          while(el&&guard++<10){var c=getComputedStyle(el);if(c.backgroundImage&&c.backgroundImage!=='none'){known=false;break;}var b=parse(c.backgroundColor);if(b&&b[3]>0)chain.unshift(b);el=el.parentElement;}
          if(!known)continue;
          chain.forEach(function(b){bg=comp(b,bg);});
          var f2=comp(fg,bg),r2=ratio(f2,bg);
          var txt=(n.textContent||'').trim();if(!txt&&n.getAttribute)txt=n.getAttribute('aria-label')||'';
          if(!txt)continue;
          if(r2<3)sev.push(txt.slice(0,18)+' '+Math.round(r2*10)/10);
          else if(r2<4.5)bad.push(txt.slice(0,18)+' '+Math.round(r2*10)/10);
          if(sev.length>=3)break;
        }
        return {sev:sev.slice(0,3),bad:bad.slice(0,5),theme:document.documentElement.getAttribute('data-theme')};
      })()`);
      ok('夜档对比度<3.0 ' + route + (r && r.theme === 'night' ? '' : '（夜档未生效）'), !!(r && r.theme === 'night' && r.sev.length === 0), r && { theme: r.theme, sev: r.sev });
      if (r && r.bad && r.bad.length) console.log('    提示 ' + route + '（<4.5）：' + r.bad.join(' / '));
    }
  } finally {
    try { await send('Target.closeTarget', { targetId: tid }); } catch (e) {}
    console.log('\n夜档对比度巡检：' + pass + ' PASS / ' + fail + ' FAIL');
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    ws.close(); bws.close();
    process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });