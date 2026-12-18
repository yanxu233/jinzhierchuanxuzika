/* 近白微纱 · 底色自调量具（2026-11-29）
   判据：① 出厂日间底色近白 + 2% 微纱（冬季默认档也算）；② 白卡仍浮得起；
   ③ 三个滑杆写进 ext.bgLum / ext.veilPct / ext.lightPct、覆盖 --bg/--veil/--xzk-light-op、↺ 清回出厂；
   ④ 夜间不被带白；⑤ 边看边调那三根也在。
   跑法：node tools/_smoke_bg_white.cjs （自起 8817） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '_shots');
const PORT = 8817;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-bgwhite-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '') + (c && c.__err ? '  ' + c.__err : '')); } };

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
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.error) throw new Error(JSON.stringify(r.error)); if (r.result && r.result.exceptionDetails) throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
  await sleep(1400);
  for (let i = 0; i < 50; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100); }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(300);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return 1})()`);
  const getVar = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
  const setRange = (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');if(!i)return 0;i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const clickReset = rk => ev(`(function(){var b=document.querySelector('.lk-range[data-rk="${rk}"] .lk-rr');if(!b)return 0;b.click();return 1})()`);
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.result.data, 'base64')); };

  console.log('\n[1] 出厂日间＝近白微纱');
  await ev(`XZ.applyTheme && XZ.applyTheme()`); await sleep(250);
  /* 出厂季节是冬季，显式对齐；老存档可能改过季节，这里强制回出厂口径 */
  const bg0 = await getVar('--bg'), veil0 = await getVar('--veil');
  ok('日间底色 = #f4f3f5（不明显浅灰）', /^#f4f3f5$/i.test(String(bg0)), bg0);
  ok('墨纱 = 2% 中性深纱', /rgba\(\s*28\s*,\s*30\s*,\s*32\s*,\s*0?\.02\s*\)/.test(String(veil0)), veil0);
  ok('meta theme-color 跟着浅灰底', /#f4f3f5/i.test(String(await ev(`document.querySelector('meta[name=theme-color]').content`))), await ev(`document.querySelector('meta[name=theme-color]').content`));
  ok('桌面桌色 --bg-2 跟浅灰底', /^#f1f1f2$/i.test(String(await getVar('--bg-2'))), await getVar('--bg-2'));
  const paper = await getVar('--paper');
  ok('纸仍是纯白／不透（白卡浮得起）', /#fff|rgba\(255,255,255/i.test(String(paper)), paper);
  await shot('_bg_white_default');

  console.log('\n[2] 外观 → 页 三根滑杆在、写同一份账');
  await ev(`XZ.openBeautySettings('page')`); await sleep(400);
  ok('底色亮度 / 墨纱浓度 / 光影强度三行都在', await ev(`!!document.querySelector('.lk-range[data-rk="bgLum"] input') && !!document.querySelector('.lk-range[data-rk="veilPct"] input') && !!document.querySelector('.lk-range[data-rk="lightPct"] input')`));
  await setRange('bgLum', 255);
  ok('底色亮度 → --bg 纯白', /^#ffffff$/i.test(String(await getVar('--bg'))), await getVar('--bg'));
  ok('底色亮度写进 ext', (await ev(`XZ.lookOf(XZ.contactId()).ext.bgLum`)) === 255, await ev(`XZ.lookOf(XZ.contactId()).ext.bgLum`));
  await setRange('veilPct', 0);
  ok('墨纱 0 → 全透白纱', /,\s*0\s*\)/.test(String(await getVar('--veil'))), await getVar('--veil'));
  await setRange('veilPct', 12);
  ok('墨纱 12% → 压暗', /0?\.12\s*\)/.test(String(await getVar('--veil'))), await getVar('--veil'));
  await setRange('lightPct', 0);
  ok('光影 0 → 窗光关闭', (await ev(`XZ.lookOf(XZ.contactId()).ext.lightPct`)) === 0 && String(await getVar('--xzk-light-op')) === '0');
  await setRange('lightPct', 40);
  ok('光影 40% → 窗光 0.4', String(await getVar('--xzk-light-op')) === '0.4', await getVar('--xzk-light-op'));
  await shot('_bg_white_adjust');

  console.log('\n[3] ↺ 清回出厂，不留内联');
  await clickReset('bgLum'); await clickReset('veilPct'); await clickReset('lightPct'); await sleep(150);
  ok('↺ 后 ext 三格清掉', (await ev(`XZ.lookOf(XZ.contactId()).ext.bgLum`)) == null && (await ev(`XZ.lookOf(XZ.contactId()).ext.veilPct`)) == null && (await ev(`XZ.lookOf(XZ.contactId()).ext.lightPct`)) == null);
  ok('↺ 后 --bg 回 #f4f3f5', /^#f4f3f5$/i.test(String(await getVar('--bg'))), await getVar('--bg'));
  ok('↺ 后 --veil 回 2%', /0?\.02\s*\)/.test(String(await getVar('--veil'))), await getVar('--veil'));
  ok('↺ 后窗光回 100%', String(await getVar('--xzk-light-op')) === '1', await getVar('--xzk-light-op'));

  console.log('\n[4] 夜间不被带白');
  await ev(`XZ.closeSheet()`);
  await ev(`XZ.lookSet(XZ.contactId(),'all','ext',{bgLum:255,veilPct:0,lightPct:0}); XZ.applyLook();`);
  await ev(`XZ.data.settings.theme='night'; XZ.applyTheme()`); await sleep(300);
  /* 出厂季节＝冬季，夜里走 winter 那档 #232323（非冬季才是 #262626）；两档都得是深底。 */
  ok('夜间底色仍是深底（冬季 #232323）', /^#(232323|262626)$/i.test(String(await getVar('--bg'))), await getVar('--bg'));
  ok('夜间墨纱不被滑杆清零', !/,\s*0\s*\)/.test(String(await getVar('--veil'))), await getVar('--veil'));
  ok('夜间窗光强制关闭', String(await getVar('--xzk-light-op')) === '0', await getVar('--xzk-light-op'));
  await shot('_bg_white_night');
  await ev(`XZ.lookSet(XZ.contactId(),'all','ext',{bgLum:null,veilPct:null,lightPct:null}); XZ.data.settings.theme='glass'; XZ.applyTheme()`); await sleep(250);

  console.log('\n[5] 边看边调那三根也在、写同一份账');
  await ev(`XZ.openLiveLook('theme')`); await sleep(300);
  ok('live dock 有底色亮度 / 墨纱浓度 / 光影强度', await ev(`!!document.querySelector('#xzLiveDock input[data-k="bgLum"]') && !!document.querySelector('#xzLiveDock input[data-k="veilPct"]') && !!document.querySelector('#xzLiveDock input[data-k="lightPct"]')`));
  await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="bgLum"]');i.value='245';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(100);
  ok('live 滑杆写进同一份 ext', (await ev(`XZ.lookOf(XZ.contactId()).ext.bgLum`)) === 245, await ev(`XZ.lookOf(XZ.contactId()).ext.bgLum`));
  await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="lightPct"]');i.value='35';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(100);
  ok('live 光影强度写进同一份 ext', (await ev(`XZ.lookOf(XZ.contactId()).ext.lightPct`)) === 35 && String(await getVar('--xzk-light-op')) === '0.35');
  await ev(`XZ.closeLiveLook()`);
  await ev(`XZ.lookSet(XZ.contactId(),'all','ext',{bgLum:null,veilPct:null,lightPct:null}); XZ.applyLook()`);

  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); try { srv.close(); } catch (_) {} process.exit(1); });
