/* 聊天往上翻更早的记录（2026-12-04）：渲染窗口以前写死最近 120 条，
   一天聊得多，前一晚的记录就落在窗口外——往上滑只顶到列表头，读起来像「只显示今天」。
   现在：滑到顶自动补一格（80 条）＋列表顶那行「上滑查看更早的消息 · 还有 N 条」可点。
   跑法：node tools/_smoke_cx_history.cjs（自起随机端口，CDP，需 Chrome） */
'use strict';
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cx-history-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } }

const view = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

console.log('=== A. 源码判据 ===');
ok('窗口起点不再直接 slice(listFrom)', /var start = listStartOf\(msgs\)/.test(view) && /msgs\.slice\(start\)/.test(view));
ok('有往上补一格的实现与 80 条步长', /function loadOlder\(\)/.test(view) && /var OLD_STEP = 80/.test(view));
ok('滑到顶自动补（不贴底才补）', /!follow && room\.scrollTop <= OLD_TOP && !olderBusy/.test(view));
ok('列表顶那行可点（data-oldmore）', /data-oldmore="1"/.test(view) && /closest\('\[data-oldmore\]'\)/.test(view));
ok('增量追加后同步「还有 N 条」', /syncOlderRow\(start\)/.test(view));
ok('CSS 有 v358 段与 .cx-oldmore', /v358 · 上滑查看更早的聊天/.test(css) && /\.cx-oldmore\{/.test(css));

(async () => {
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', URL], { stdio: 'ignore' });
  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }); }).on('error', rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails.text)); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params = {}) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) { errs.push(String(r.result.exceptionDetails.text)); throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails)); } return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
    await sleep(1500);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100); }
    await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
    await ev(`(()=>{var b=document.getElementById('boot');if(b)b.remove();var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x');if(x)x.click();var d=document.querySelector('.hello');if(d) d.remove();return 1})()`); await sleep(300);

    console.log('\n=== B. 一天聊得多：默认只看得到今天 ===');
    const seed = await ev(`(()=>{
      var c=XZ.chat();c.msgs=[];
      var t0=new Date();t0.setHours(0,0,0,0);var today=t0.getTime();
      var yBase=today-24*3600e3;
      for(var i=0;i<130;i++)c.msgs.push({id:'y'+i,from:i%2?'ta':'me',text:'昨'+i,t:yBase+i*60000});
      for(var j=0;j<125;j++)c.msgs.push({id:'t'+j,from:j%2?'ta':'me',text:'今'+j,t:today+j*60000});
      XZ.touch();
      return {n:c.msgs.length};
    })()`);
    ok('灌入 255 条（昨天 130 + 今天 125）', seed && seed.n === 255, seed);
    await sleep(600);
    const b1 = await ev(`(()=>{
      var list=document.querySelector('#chatList');
      var msgs=list.querySelectorAll('.msg');
      return {
        rows:msgs.length,
        first:msgs[0]&&msgs[0].getAttribute('data-mid'),
        firstText:msgs[0]&&msgs[0].textContent,
        hasT4:!!list.querySelector('.msg[data-mid="t4"]'),
        hasT5:!!list.querySelector('.msg[data-mid="t5"]'),
        hasY:list.querySelectorAll('.msg[data-mid^="y"]').length,
        older:!!list.querySelector('#cxOldMore'),
        olderText:(list.querySelector('#cxOldMore')||{}).textContent||'',
        olderFirst:list.firstElementChild&&list.firstElementChild.id,
        days:list.querySelectorAll('.chat-day').length
      };
    })()`);
    ok('默认窗口只画今天（120 条）', b1.rows === 120 && b1.hasY === 0, b1);
    ok('最早可见是今天的第 6 条（t5），t4 已出窗', b1.hasT5 === true && b1.hasT4 === false, b1);
    ok('窗口上方有「还有 135 条」', b1.older === true && /还有 135 条/.test(b1.olderText), b1);
    ok('这行是列表第一枚（不进消息签名窗口）', b1.olderFirst === 'cxOldMore', b1);
    const b2 = await ev(`(()=>{var el=document.querySelector('#cxOldMore>span');if(!el)return null;var cs=getComputedStyle(el),r=el.getBoundingClientRect();return {fs:cs.fontSize,bg:cs.backgroundColor,h:Math.round(r.height),w:Math.round(r.width)}})()`);
    ok('这行是淡底小胶囊（v358 CSS 生效）', b2 && b2.bg !== 'rgba(0, 0, 0, 0)' && b2.fs === '10.5px' && b2.h > 0, b2);

    console.log('\n=== C. 滑到顶：自动补一格，眼前那条不动 ===');
    const anchorBefore = await ev(`(()=>{
      var sc=document.querySelector('#chatScroll'),list=document.querySelector('#chatList');
      var r=list.querySelector('.msg[data-mid="t10"]');var sr=sc.getBoundingClientRect();
      sc.scrollTop=0;sc.dispatchEvent(new Event('scroll'));
      return r?Math.round(r.getBoundingClientRect().top-sr.top):null;
    })()`);
    await sleep(700);
    const c1 = await ev(`(()=>{
      var sc=document.querySelector('#chatScroll'),list=document.querySelector('#chatList');
      var msgs=list.querySelectorAll('.msg');
      var r=list.querySelector('.msg[data-mid="t10"]'),sr=sc.getBoundingClientRect();
      return {
        rows:msgs.length,
        oldest:msgs[0]&&msgs[0].getAttribute('data-mid'),
        hasY55:!!list.querySelector('.msg[data-mid="y55"]'),
        hasY54:!!list.querySelector('.msg[data-mid="y54"]'),
        olderText:(list.querySelector('#cxOldMore')||{}).textContent||'',
        days:list.querySelectorAll('.chat-day').length,
        top:Math.round(sc.scrollTop),
        anchorNow:r?Math.round(r.getBoundingClientRect().top-sr.top):null
      };
    })()`);
    ok('往上一格补进 80 条，最早可见 y55', c1.hasY55 === true && c1.hasY54 === false && c1.rows === 200, c1);
    ok('日期分隔行跟着多出来（昨天 + 今天）', c1.days >= 2, c1);
    ok('「还有」从 135 变成 55', /还有 55 条/.test(c1.olderText), c1);
    ok('补完没有把人眼前那条顶走（锚点误差 ≤ 4px）', Math.abs((c1.anchorNow || 0) - (anchorBefore || 0)) <= 4, { before: anchorBefore, after: c1.anchorNow });

    console.log('\n=== D. 点顶上那行：一直翻到最早 ===');
    await ev(`document.querySelector('#cxOldMore').click()`);
    await sleep(700);
    const d1 = await ev(`(()=>{
      var list=document.querySelector('#chatList');
      return {
        older:!!list.querySelector('#cxOldMore'),
        hasY0:!!list.querySelector('.msg[data-mid="y0"]'),
        rows:list.querySelectorAll('.msg').length,
        scrollTop:Math.round(document.querySelector('#chatScroll').scrollTop)
      };
    })()`);
    ok('点一下把剩下的 55 条补完，翻到 y0', d1.hasY0 === true && d1.rows === 255, d1);
    ok('没有更早的了，顶上那行自己收走', d1.older === false, d1);
    ok('翻完之后仍停在翻过的位置，不是被拽到底', d1.scrollTop > 0, d1);

    console.log('\n=== E. 反向对照：记录不多时不出这一行 ===');
    await ev(`(()=>{var c=XZ.chat();c.msgs=[];var b=Date.now()-600000;for(var i=0;i<20;i++)c.msgs.push({id:'s'+i,from:i%2?'ta':'me',text:'少'+i,t:b+i*60000});XZ.touch();return 1})()`);
    await sleep(600);
    const e1 = await ev(`(()=>({older:!!document.querySelector('#cxOldMore'),rows:document.querySelectorAll('#chatList .msg').length}))()`);
    ok('20 条时没有「更早」行、也没有报错', e1.older === false && e1.rows === 20, e1);
    ok('零异常', errs.length === 0, errs);
  } catch (e) { fail++; console.log('  FAIL 运行期异常 → ' + (e && e.message)); }
  finally { try { ws && ws.close(); } catch (e) {} chrome.kill(); srv.close(); }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
