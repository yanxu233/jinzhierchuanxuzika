/* 斜窗光量具（2026-11-29）：白天有方向光、夜间与用户壁纸档自动关掉。
   跑法：node tools/_smoke_bg_light.cjs （自起 8819） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const os = require('os');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, '_shots');
const PORT = 8819, URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-bglight-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,1000', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
  if (!page) throw new Error('no target');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map(); ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
  await sleep(1500);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100); }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(300);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return 1})()`);
  const getVar = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
  const bodyBg = () => ev(`getComputedStyle(document.body).backgroundImage`);
  const bodyLightBg = () => ev(`getComputedStyle(document.body,'::after').backgroundImage`);
  const bodyLightOp = () => ev(`getComputedStyle(document.body,'::after').opacity`);
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.result.data, 'base64')); return s.result && s.result.data || ''; };

  console.log('\n[1] 白天有斜窗光');
  const beam = await getVar('--xzk-beam');
  ok('--xzk-beam 是 118deg 白光', /118deg/.test(String(beam)) && /255,255,255/.test(String(beam)), String(beam).slice(0, 60));
  ok('body 窗光层引用斜光', /linear-gradient\(118deg/.test(String(await bodyLightBg())), String(await bodyLightBg()).slice(0, 90));
  /* 有光 vs 无光的像素差：临时关掉三层光源并停掉天气动画，避免雪花位移污染判据。 */
  await ev(`(function(){var st=document.createElement('style');st.id='xzBgLightTest';st.textContent='.atmo,.flakes{display:none!important}';document.head.appendChild(st);document.getAnimations().forEach(function(a){try{a.finish()}catch(e){}});return 1})()`);
  const dayPng = await shot('_bg_light_day');
  await ev(`document.documentElement.style.setProperty('--xzk-beam','none');document.documentElement.style.setProperty('--xzk-sky','none');document.documentElement.style.setProperty('--xzk-ground','none')`); await sleep(120);
  const nonePng = await shot('_bg_light_none');
  await ev(`document.documentElement.style.removeProperty('--xzk-beam');document.documentElement.style.removeProperty('--xzk-sky');document.documentElement.style.removeProperty('--xzk-ground')`); await sleep(120);
  const lightDiff = await ev(`(async function(){function load(src){return new Promise(function(res,rej){var i=new Image();i.onload=function(){res(i)};i.onerror=rej;i.src=src})}var a=await load('data:image/png;base64,${dayPng}'),b=await load('data:image/png;base64,${nonePng}');var c=document.createElement('canvas');c.width=a.width;c.height=a.height;var x=c.getContext('2d',{willReadFrequently:true});x.drawImage(a,0,0);var da=x.getImageData(0,0,c.width,c.height).data;x.clearRect(0,0,c.width,c.height);x.drawImage(b,0,0);var db=x.getImageData(0,0,c.width,c.height).data;var sum=0,n=0;for(var y=Math.floor(c.height*.15);y<c.height*.85;y+=4){for(var xx=Math.floor(c.width*.05);xx<c.width*.95;xx+=4){var k=(y*c.width+xx)*4;sum+=Math.abs(da[k]-db[k])+Math.abs(da[k+1]-db[k+1])+Math.abs(da[k+2]-db[k+2]);n+=3}}return sum/n})()`);
  ok('昼间光影产生可见像素差', lightDiff > 2.5, Number(lightDiff).toFixed(2));
  await ev(`(function(){var st=document.getElementById('xzBgLightTest');if(st)st.remove();return 1})()`);

  console.log('\n[2] 夜间自动关掉');
  await ev(`XZ.data.settings.theme='night'; XZ.applyTheme()`); await sleep(250);
  ok('夜里三层光源都关', (await Promise.all(['--xzk-beam','--xzk-sky','--xzk-ground'].map(async k => String(await getVar(k)).trim() === 'none'))).every(Boolean));
  ok('夜里窗光层透明度为 0', String(await bodyLightOp()) === '0');
  ok('夜里 body 不再有斜光层', !/linear-gradient\(118deg/.test(String(await bodyLightBg())));
  await shot('_bg_light_night');
  await ev(`XZ.data.settings.theme='glass'; XZ.applyTheme()`); await sleep(200);

  console.log('\n[3] 用户壁纸档自动关掉');
  await ev(`document.documentElement.setAttribute('data-bg','user')`); await sleep(120);
  ok('壁纸档三层光源都关', (await Promise.all(['--xzk-beam','--xzk-sky','--xzk-ground'].map(async k => String(await getVar(k)).trim() === 'none'))).every(Boolean));
  ok('壁纸档窗光层透明度为 0', String(await bodyLightOp()) === '0');
  await ev(`document.documentElement.removeAttribute('data-bg')`); await sleep(120);
  ok('撤掉壁纸档斜光回来', /118deg/.test(String(await getVar('--xzk-beam'))), await getVar('--xzk-beam'));

  console.log('\n[4] 光影强度滑杆与预览同步');
  await ev(`XZ.openBeautySettings('page')`); await sleep(400);
  ok('页面设置里有光影强度滑杆', await ev(`!!document.querySelector('.lk-range[data-rk="lightPct"] input')`));
  const pvLight = () => ev(`getComputedStyle(document.querySelector('#lkPv'),'::after').backgroundImage`);
  const pvLightOp = () => ev(`getComputedStyle(document.querySelector('#lkPv'),'::after').opacity`);
  ok('预览窗光层与真聊天同源', /linear-gradient\(118deg/.test(String(await pvLight())), String(await pvLight()).slice(0, 90));
  await ev(`(function(){var i=document.querySelector('.lk-range[data-rk="lightPct"] input');i.value='0';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(120);
  ok('滑到 0 写进 ext.lightPct', (await ev(`XZ.lookOf(XZ.contactId()).ext.lightPct`)) === 0);
  ok('0 时真聊天窗光关闭', String(await bodyLightOp()) === '0' && String(await getVar('--xzk-light-op')) === '0');
  ok('0 时预览窗光同步关闭', String(await pvLightOp()) === '0');
  await ev(`(function(){var i=document.querySelector('.lk-range[data-rk="lightPct"] input');i.value='40';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(120);
  ok('40% 时真聊天与预览都是 0.4', String(await bodyLightOp()) === '0.4' && String(await pvLightOp()) === '0.4');
  await shot('_bg_light_preview_40');
  await ev(`document.querySelector('.lk-range[data-rk="lightPct"] .lk-rr').click()`); await sleep(120);
  ok('↺ 后回出厂 100%', (await ev(`XZ.lookOf(XZ.contactId()).ext.lightPct`)) == null && String(await bodyLightOp()) === '1' && String(await pvLightOp()) === '1');
  await ev(`XZ.closeSheet()`);

  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); try { srv.close(); } catch (_) {} process.exit(1); });
