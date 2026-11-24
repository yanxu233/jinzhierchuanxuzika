/* ===========================================================
   _blue_audit.cjs — 全站「哪一块带蓝」体检（只读，不改任何文件）
   跑法：node tools/_blue_audit.cjs

   量什么：
     · 逐页把可见元素里所有会渲染出颜色的属性
       （color / background-color / border / outline / fill / background-image 里的 rgba）
       都取出来，算「蓝味」＝ b - r，列出带蓝的那些。
     · 每页截一张图，供人眼对。
     · 汇总：每个色值在全站出现了多少次、排第几。

   输出：控制台表 + _shots/blue_audit/*.png
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8799;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-blue-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'blue_audit');
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ⚠ 抽字卡整页 2026-11-19 退场（只留在聊天页的 #cdPanel 抽屉里），所以这册里没有 xinxun。 */
const ROUTES = ['home', 'cards', 'letter', 'divine', 'profile', 'player', 'glyph', 'box'];

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); break; }
        await sleep(150);
      }
      /* 开屏退场：截图别拍到那层冰晶 */
      await ev(`(function(){ try{ XZ.splash.hide(); }catch(e){}
        var b=document.getElementById('boot'); if(b) b.classList.add('boot--out');
        return 1; })()`);
      await sleep(900);
    };

    await nav('home');
    await ev(`localStorage.clear()`);
    await nav('home');

    /* 探针：把可见元素里所有出颜色的地方扒出来 */
    const PROBE = `(function(){
      function px(v){
        var m = String(v||'').match(/rgba?\\(([^)]+)\\)/);
        if(!m) return null;
        var p = m[1].split(/[,/]/).map(function(x){return parseFloat(x)});
        if(p.length<3) return null;
        var a = p.length>3?p[3]:1;
        if(a===0) return null;
        return [p[0],p[1],p[2],a];
      }
      var out=[];
      var all = document.querySelectorAll('*');
      for(var i=0;i<all.length;i++){
        var el=all[i];
        var cs = getComputedStyle(el);
        if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0) continue;
        var r = el.getBoundingClientRect();
        var w = r.width, h = r.height;
        if(w<2||h<2) continue;
        var hits=[];
        var pc = el.parentElement ? getComputedStyle(el.parentElement).color : '';
        [['color',cs.color],['bg',cs.backgroundColor],['bt',cs.borderTopColor],
         ['bl',cs.borderLeftColor],['br',cs.borderRightColor],['bb',cs.borderBottomColor],
         ['ol',cs.outlineColor],['fill',cs.fill],['stroke',cs.stroke]].forEach(function(kv){
          var p = px(kv[1]);
          if(!p) return;
          var blue = p[2]-p[0];
          if(blue < 4) return;
          /* 文字色：跟父级一样的不算（那是继承来的，不算这一件的） */
          if(kv[0]==='color' && kv[1]===pc) return;
          if(kv[0]==='stroke' && kv[1]===cs.color) return;
          hits.push({k:kv[0], rgb:p, blue:blue});
        });
        var bi = cs.backgroundImage||'';
        if(bi && bi!=='none'){
          var re = /rgba?\\([^)]+\\)/g, mm;
          while((mm=re.exec(bi))){
            var p = px(mm[0]);
            if(!p) continue;
            var blue = p[2]-p[0];
            if(blue < 4) continue;
            hits.push({k:'bgi', rgb:p, blue:blue});
          }
        }
        if(hits.length){
          var tag = el.tagName.toLowerCase();
          var cls = (el.className && el.className.baseVal!==undefined) ? el.className.baseVal : (el.className||'');
          cls = String(cls).trim().split(/\\s+/).slice(0,4).join('.');
          var txt = (el.textContent||'').trim().slice(0,18);
          out.push({
            sel: tag + (cls?('.'+cls):''),
            txt: txt,
            area: Math.round(w*h),
            hits: hits
          });
        }
      }
      return out;
    })()`;

    const all = {};
    for (const r of ROUTES) {
      await nav(r);
      const rows = await ev(PROBE);
      (all[r] = rows || []);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot.result && shot.result.data) {
        fs.writeFileSync(path.join(OUT, r + '.png'), Buffer.from(shot.result.data, 'base64'));
      }
      console.log('\n===== ' + r + ' （' + (rows || []).length + ' 处带蓝） =====');
      /* 按「色值」分组：一个色值下面挂它出现过的零件，比逐元素刷屏好读 */
      const byColor = new Map();
      for (const row of (rows || [])) {
        for (const h of row.hits) {
          const k = h.rgb.slice(0, 3).join(',') + ' +' + h.blue + ' a=' + h.rgb[3];
          if (!byColor.has(k)) byColor.set(k, { n: 0, parts: [] });
          const g = byColor.get(k); g.n++;
          const tag = row.sel + (row.txt ? (' «' + row.txt + '»') : '');
          if (g.parts.length < 4 && g.parts.indexOf(tag) < 0) g.parts.push(tag);
        }
      }
      const sorted = [...byColor.entries()].sort((a, b) => b[1].n - a[1].n);
      for (const [k, g] of sorted) {
        console.log('  ×' + String(g.n).padStart(3) + '  rgb(' + k + ')');
        for (const p of g.parts) console.log('          ' + p);
      }
    }

    console.log('\n===== 色值频次（全站） =====');
    const freq = new Map();
    for (const r of ROUTES) {
      for (const row of (all[r] || [])) {
        for (const h of row.hits) {
          const k = h.k + ' rgb(' + h.rgb.slice(0, 3).join(',') + ') a=' + h.rgb[3];
          if (!freq.has(k)) freq.set(k, { n: 0, blue: h.blue, pages: new Set() });
          const f = freq.get(k); f.n++; f.pages.add(r);
        }
      }
    }
    const arr = [...freq.entries()].sort((a, b) => b[1].n - a[1].n);
    for (const [k, v] of arr) {
      console.log('  ' + String(v.n).padStart(4) + '  +' + v.blue + '  ' + k + '  [' + [...v.pages].join(',') + ']');
    }
  } catch (e) {
    console.log('异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
