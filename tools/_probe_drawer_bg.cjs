/* 量具：抽屉底色 A/B（2026-11-20）
   目的：抽屉现在是 --solid #fff（v60 那轮照豆包改的），用户要「跟页面一样的灰」。
   这里不改源文件，往页面注一段覆盖样式，把几档底色各渲一张，肉眼＋取色一起看。
   用法：node tools/_probe_drawer_bg.cjs
   出图：_shots/probe/bg_A.png …（A＝现状 纯白，B＝#f7f7f7，C＝#f1f2f2 与页面同，D＝C＋图标块透明） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8798, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwbg-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const VARIANTS = [
  { k: 'N', name: '改后现状（无注入，昼）', css: '' },
  { k: 'A', name: '历史 纯白 #fff', css: '.drawer,.dw-foot{background:#fff !important}' },
  { k: 'E', name: '历史 页面灰 ＋ 图标格 --card-2', css: '.drawer,.dw-foot{background:var(--bg) !important}.dw-ic,.dw-tool,.drawer-item .di{background:var(--card-2) !important}' }
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 100; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const evalJS = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(s.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    // 等开屏过掉：聊天页顶栏出现（开屏那层会挡住抽屉）
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) {
      await sleep(400);
      // 开屏 #boot 退场后才截图，否则拍到的是「正在把纸铺开」那层
      ready = !!(await evalJS('typeof XZ!=="undefined" && !!XZ.openDrawer && !!document.getElementById("app") && (!document.getElementById("boot") || document.getElementById("boot").offsetParent === null || getComputedStyle(document.getElementById("boot")).opacity === "0")'));
    }
    // 现在 23 点，会自动弹「夜里免打扰」确认框，挡住抽屉——每次渲图前先摘掉
    await evalJS('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
    console.log('boot ready:', ready);
    await sleep(800);
    for (const v of VARIANTS) {
      await evalJS('document.getElementById("__bgprobe")&&document.getElementById("__bgprobe").remove()');
      if (v.css) await evalJS('(()=>{const s=document.createElement("style");s.id="__bgprobe";s.textContent=' + JSON.stringify(v.css) + ';document.head.appendChild(s);})()');
      await evalJS('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
      await evalJS('XZ.openDrawer()');
      await sleep(650);
      await evalJS('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
      const info = await evalJS(`(()=>{const d=document.querySelector(".drawer"),f=document.querySelector(".dw-foot"),ic=document.querySelector(".dw-ic"),t=document.querySelector(".dw-tool"),cs=e=>e?getComputedStyle(e).backgroundColor:"-";const pb=document.documentElement;return {drawer:cs(d),foot:cs(f),dwIc:cs(ic),dwTool:cs(t),bg:getComputedStyle(pb).getPropertyValue("--bg").trim(),drawerBgVar:getComputedStyle(pb).getPropertyValue("--drawer-bg").trim(),solid:getComputedStyle(pb).getPropertyValue("--solid").trim(),w:d?Math.round(d.getBoundingClientRect().width):0};})()`);
      console.log(v.k, v.name, JSON.stringify(info));
      await shot('bg_' + v.k);
      await evalJS('XZ.closeDrawer&&XZ.closeDrawer()');
      await sleep(400);
    }
    console.log('done · 下面补一张夜间');
    await evalJS('document.documentElement.setAttribute("data-theme","night")');
    await sleep(500);
    await evalJS('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
    await evalJS('XZ.openDrawer()');
    await sleep(650);
    await evalJS('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
    const nin = await evalJS(`(()=>{const cs=e=>e?getComputedStyle(e).backgroundColor:"-";return {drawer:cs(document.querySelector(".drawer")),foot:cs(document.querySelector(".dw-foot")),di:cs(document.querySelector(".drawer-item .di")),tool:cs(document.querySelector(".dw-tool")),bg:getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()};})()`);
    console.log('NIGHT', JSON.stringify(nin));
    await shot('bg_night');
  } catch (e) { console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  }
})();
