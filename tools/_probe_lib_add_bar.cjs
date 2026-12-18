/* ===========================================================
   _probe_lib_add_bar.cjs — 字卡组详情底部添加条（写一句…/加进去/批量）
   位置实测：用户「圈起来的按钮位置很丑，设计有问题」。
   量 .lib-add 的 rect、sticky 状态、下方是否露出内容、与滚动视口底的关系。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libadd-' + Date.now());
const VW = 430, VH = 880;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0)
      || (list || []).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      const cdp = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(cdp.result.data, 'base64'));
      console.log('  saved ' + name);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`XZ.splash && XZ.splash.hide && XZ.splash.hide(true)`);
    /* 等开屏退场（.boot--out 700ms 后才 enter），并点掉公告卡 */
    for (let i = 0; i < 40; i++) {
      const done = await ev(`(function(){
        var b=document.getElementById('boot');
        return !b || b.classList.contains('boot--out') || getComputedStyle(b).opacity==='0';
      })()`);
      if (done) break;
      await sleep(150);
    }
    await sleep(900);
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true;})()`);
    await ev(`(function(){
      var btns=document.querySelectorAll('.hello button, .hello [data-act]');
      for (var i=0;i<btns.length;i++){ var t=(btns[i].textContent||''); if(/确认进入|进入|知道了|好/.test(t)){ btns[i].click(); return true; } }
      var h=document.querySelector('.hello .hello-note, .hello-note'); if(h){h.click();return true;}
      return false;
    })()`);
    await sleep(400);
    /* 灌一组足够长的卡，进组详情 */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      var lines=[]; for (var i=1;i<=40;i++) lines.push('这句话是第'+i+'句，用来把列表撑长一点');
      gs.push({id:'g_probe_addbar', name:'味道', category:'主字卡', scope:'public', contactId:'', cards:lines});
      XZ.flush && XZ.flush();
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){
      var rows=document.querySelectorAll('.lib-row');
      for (var i=0;i<rows.length;i++){ if((rows[i].textContent||'').indexOf('味道')>=0){ rows[i].click(); return true; } }
      return false;
    })()`);
    await sleep(500);

    const info = await ev(`(function(){
      var vbody=document.querySelector('#libBody');
      var bar=document.querySelector('.lib-add');
      if(!bar) return {found:false};
      var br=bar.getBoundingClientRect(), vr=vbody.getBoundingClientRect();
      var cs=getComputedStyle(bar);
      var lastCard=[].slice.call(document.querySelectorAll('.lib-cards > *')).pop();
      var lcr=lastCard?lastCard.getBoundingClientRect():null;
      /* 条底下（条底边到视口底之间）命中什么元素 */
      var midX=br.left+br.width/2;
      var probeY=Math.min(vr.bottom-2, br.bottom+8);
      var elBelow=document.elementFromPoint(midX, probeY);
      return {
        vbodyH:Math.round(vr.height), vbodyBottom:Math.round(vr.bottom),
        barTop:Math.round(br.top), barBottom:Math.round(br.bottom), barH:Math.round(br.height),
        gapAboveViewportBottom:Math.round(vr.bottom-br.bottom),
        pos:cs.position, bottom:cs.bottom, marginBottom:cs.marginBottom,
        bg:cs.backgroundColor,
        elementBelowBar: elBelow?((elBelow.className||'')+' | '+(elBelow.textContent||'').slice(0,16)):null,
        scrollTop:Math.round(vbody.scrollTop), scrollH:vbody.scrollHeight,
        scrolledToEnd: Math.abs(vbody.scrollTop+vbody.clientHeight-vbody.scrollHeight)<2,
        isGroupMode: vbody.classList.contains('lib-body--group'),
        lastCardBottom: lcr?Math.round(lcr.bottom):null
      };
    })()`);
    console.log('组详情 · 添加条位置: ' + JSON.stringify(info, null, 1));
    await shot('_lib_add_bar_scrolled.png');

    /* 滚到底再看 */
    await ev(`(function(){var b=document.querySelector('#libBody');b.scrollTop=b.scrollHeight;return true;})()`);
    await sleep(300);
    const info2 = await ev(`(function(){
      var vbody=document.querySelector('#libBody');
      var bar=document.querySelector('.lib-add');
      var br=bar.getBoundingClientRect(), vr=vbody.getBoundingClientRect();
      return { barTop:Math.round(br.top), barBottom:Math.round(br.bottom),
        gapBelowBar:Math.round(vr.bottom-br.bottom), scrollTop:Math.round(vbody.scrollTop),
        scrolledToEnd: Math.abs(vbody.scrollTop+vbody.clientHeight-vbody.scrollHeight)<2 };
    })()`);
    console.log('滚到底: ' + JSON.stringify(info2));
    await shot('_lib_add_bar_end.png');
  } catch (e) {
    console.log('PROBE FAIL: ' + (e && e.stack || e));
  } finally {
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
