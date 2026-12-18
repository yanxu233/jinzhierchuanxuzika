/* 连续消息分组（2026-12-04）：默认关、美化设置可开、时间轴可调。
   跑法：node tools/_smoke_msg_group.cjs（自起 8851） */
'use strict';
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..'), PORT = 8851;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-msg-group-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'application/javascript;charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp' };
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } }

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const view = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
ok('设置默认关闭', /ext:\s*\{\s*msgGroup:\s*false,\s*msgGroupMin:\s*3\s*\}/.test(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8')));
ok('美化页有开关与时间轴', /id="lkMsgGroup"/.test(app) && /segRow\('msgGroupMin'/.test(app));
ok('渲染器有分组判据', /groupable\(m\)/.test(view) && /msg-group-mid/.test(view));
ok('CSS 有续条收距与头像占位', /\.msg\.msg-group-mid\{margin-top:-11px\}/.test(css) && /\.mav\.is-spacer\{visibility:hidden/.test(css));

(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--no-proxy-server','--disable-extensions','--remote-debugging-port=0','--user-data-dir=' + PROFILE,'--window-size=430,920',URL], { stdio:'ignore' });
  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host:'127.0.0.1', port:dp, path:p }, r => { let s=''; r.on('data',d=>s+=d); r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}}); }).on('error',rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate:false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails.text)); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params = {}) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id:mid, method, params })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression:expr, awaitPromise:true, returnByValue:true }); if (r.result && r.result.exceptionDetails) { errs.push(String(r.result.exceptionDetails.text)); throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails)); } return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width:430, height:920, deviceScaleFactor:2, mobile:true });
    await send('Page.navigate', { url:URL + '#/home' }); await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
    await sleep(1500);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100); }
    await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
    await ev(`(()=>{var b=document.getElementById('boot');if(b)b.remove();var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x');if(x)x.click();var d=document.querySelector('.hello');if(d)d.remove();return 1})()`); await sleep(300);

    console.log('\n=== A. 默认关闭 ===');
    ok('look.ext.msgGroup 出厂为 false', (await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).msgGroup`)) === false);
    ok('根属性为关闭', (await ev(`document.documentElement.getAttribute('data-msg-group')`)) === '0');
    await ev(`XZ.openBeautySettings('bub')`); await sleep(450);
    ok('美化页开关存在且未勾选', (await ev(`!!document.querySelector('#lkMsgGroup')&&!document.querySelector('#lkMsgGroup').checked`)) === true);
    ok('时间轴四档都在', (await ev(`document.querySelectorAll('.lk-seg[data-sk="msgGroupMin"] button').length`)) === 4);
    await ev(`XZ.closeSheet()`); await sleep(250);

    console.log('\n=== B. 开启后按时间轴分组 ===');
    const ids = await ev(`(()=>{var c=XZ.chat();c.msgs=[];var b=Date.now()-600000;function p(f,tx,at,x){return XZ.push(f,tx,Object.assign({t:b+at},x||{})).id}var ids={};ids.a=p('ta','A',0);ids.b=p('ta','B',30000);ids.c=p('me','C',60000);ids.d=p('me','D',90000);ids.e=p('system','E',100000);ids.f=p('ta','F',120000);ids.g=p('ta','G',300000);XZ.touch();return ids})()`);
    await sleep(500);
    ok('关闭时没有续条类', (await ev(`document.querySelectorAll('#chatList .msg-group-mid').length`)) === 0);
    await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
    await ev(`(()=>{var c=document.querySelector('#lkMsgGroup');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.lk-seg[data-sk="msgGroupMin"] button[data-v="1"]').click();return 1})()`);
    await sleep(500);
    ok('开关与时间轴落账', (await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).msgGroup===true&&(XZ.lookOf(XZ.contactId()).ext||{}).msgGroupMin===1`)) === true);
    ok('根属性同步为开 / 1 分钟', (await ev(`document.documentElement.getAttribute('data-msg-group')`)) === '1' && (await ev(`document.documentElement.getAttribute('data-msg-group-min')`)) === '1');
    const row = async mid => ev(`(()=>{var r=document.querySelector('#chatList .msg[data-mid="${mid}"]');if(!r)return null;return {mid:r.classList.contains('msg-group-mid'),start:r.classList.contains('msg-group-start'),spacer:!!r.querySelector('.mav.is-spacer'),time:!!r.querySelector('.mt')}})()`);
    const A = await row(ids.a), B = await row(ids.b), C = await row(ids.c), D = await row(ids.d), F = await row(ids.f), G = await row(ids.g);
    ok('同一个人 30 秒内的第二条合并', A && A.start && !A.mid && B && B.mid && B.spacer && !B.time, { A, B });
    ok('换发送人重新起组', C && C.start && !C.mid && D && D.mid && D.spacer && !D.time, { C, D });
    ok('系统提示断组', F && F.start && !F.mid, F);
    ok('超过时间轴重新起组', G && G.start && !G.mid, G);

    console.log('\n=== C. 增量追加 ===');
    const H = await ev(`(()=>{var a=XZ.chat().msgs;var t=(a[a.length-1]&&a[a.length-1].t||Date.now())+30000;return XZ.push('ta','H',{t:t}).id})()`); await ev(`XZ.touch()`); await sleep(350);
    const hrow = await row(H);
    ok('新消息接在上一组里时不重复头像与时间', hrow && hrow.mid && hrow.spacer && !hrow.time, hrow);

    console.log('\n=== D. 刷新持久 / 关闭还原 ===');
    await ev(`XZ.save();XZ.flush();XZ.load();XZ.applyLook();XZ.touch()`); await sleep(450);
    ok('刷新后设置仍在', (await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).msgGroup===true&&(XZ.lookOf(XZ.contactId()).ext||{}).msgGroupMin===1`)) === true);
    await ev(`XZ.openBeautySettings('bub')`); await sleep(350);
    await ev(`(()=>{var c=document.querySelector('#lkMsgGroup');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`); await sleep(450);
    ok('关掉后续条类清空', (await ev(`document.querySelectorAll('#chatList .msg-group-mid').length`)) === 0);
    ok('零异常', errs.length === 0, errs);
  } catch (e) { fail++; console.log('  FAIL 运行期异常 → ' + (e && e.message)); }
  finally { try { ws && ws.close(); } catch (e) {} chrome.kill(); srv.close(); }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
