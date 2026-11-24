/* ===========================================================
   _parts_audit.cjs — 零件统一度体检（按角色分档）
   跑法：node tools/_parts_audit.cjs
   角色是**人工定的**（下面那张表）：同一个角色＝同一个零件，
   它只该有一种规格。把每页里属于该角色的元素按计算样式归成签名，
   看「这个角色有几种规格、哪几处不合」。
   数量越少＝越统一；>1 就说明还有页面自写了一套。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8790, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-parts2-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ROUTES = ['home', 'cards', 'letter', 'divine', 'profile', 'player', 'glyph', 'box'];

/* 角色表：谁属于哪一档零件 */
const ROLES = [
  ['主按钮', ['.send.wide', '.gp-draw', '.bx-draw']],
  ['次按钮', ['.pbtn']],
  ['小胶囊', ['.fchip', '.lib-tab', '.stk-books button', '.cd-chips button', '.pk-chip',
    '.gift-cats button', '.bx-chip', '.pf-roll', '.dl-refresh', '.lt-mgmt button',
    '.lt-paper-tools button', '.lt-who button', '.lt-dir .fchip', '.pl-mode', '.pl-inv',
    '.lt-libcell', '.rp-cat button', '.gb-pick']],
  ['输入', ['.input', '.lt-q', '.lt-sel', '.pl-in', '.cd-q', '.ask-q-in', '.ask-num',
    '.ask-fill-in', '.ask-row-in', '.composer-row input']],
  ['纸面主卡', ['.lt-paper', '.gp-hero', '.bx-hero', '.dl-card', '.lib-list', '.letter-full.lt-read']],
  ['次级卡', ['.gp-chap', '.bx-shop', '.bx-zone', '.dm-day', '.mail-row', '.cd-card', '.gb-card']],
  ['玻璃条', ['.pf-tabs', '.lib-tabs', '.composer-row', '.cx-nav', '.seg']],
  ['图标圆钮', ['.tb', '.cb', '.cx-fab', '.pl-cb', '.cx-ava', '.pf-big']],
  ['行', ['.lib-row', '.dl-row', '.dl-item', '.pf-lib-row', '.ask-row', '.pl-row']],
];

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random();
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/' + hash });
      for (let i = 0; i < 80; i++) { const ok = await ev(`location.search.indexOf(${JSON.stringify(tok)})>=0 && typeof XZ==='object' && !!document.querySelector('.view')`); if (ok) { await sleep(400); break; } await sleep(150); }
      await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
      await sleep(600);
    };
    await nav('home'); await ev('localStorage.clear()');

    const PROBE = `(function(){
      var ROLES = ${JSON.stringify(ROLES)};
      function kindBg(c){
        if(c.backgroundImage && c.backgroundImage!=='none') return '渐变';
        var m=String(c.backgroundColor).match(/rgba?\\(([^)]+)\\)/);
        if(!m) return '无底';
        var p=m[1].split(',').map(Number);
        var a=p.length>3?p[3]:1;
        if(a===0) return '无底';
        if(a<1) return '半透明';
        if(p[0]>245&&p[1]>245&&p[2]>245) return '白';
        if(p[0]<70&&p[1]<70&&p[2]<70) return '深';
        return '实色';
      }
      var out=[];
      ROLES.forEach(function(role){
        var sels=role[1];
        sels.forEach(function(sel){
          document.querySelectorAll('.view '+sel+', .sheet '+sel+', .drawer '+sel).forEach(function(el){
            var r=el.getBoundingClientRect();
            if(r.width<6||r.height<6) return;
            var cs=getComputedStyle(el);
            if(cs.display==='none'||cs.visibility==='hidden') return;
            var sig=['r='+cs.borderTopLeftRadius,'p='+cs.padding,'h='+cs.height,'f='+cs.fontSize,
                     'bg='+kindBg(cs),'b='+(cs.borderTopWidth!=='0px'?cs.borderTopWidth:'-')].join(' ');
            out.push({role:role[0], sig:sig, sel:sel+(el.textContent||'').trim()?(sel+'«'+(el.textContent||'').trim().slice(0,6)+'»'):sel});
          });
        });
      });
      return out;
    })()`;

    const roles = {};
    for (const r of ROUTES) {
      await nav(r);
      const rows = await ev(PROBE);
      for (const row of (rows || [])) {
        if (!roles[row.role]) roles[row.role] = new Map();
        const m = roles[row.role];
        if (!m.has(row.sig)) m.set(row.sig, { n: 0, pages: new Set(), ex: [] });
        const g = m.get(row.sig); g.n++; g.pages.add(r);
        if (g.ex.length < 4 && g.ex.indexOf(row.sel) < 0) g.ex.push(row.sel);
      }
    }
    let total = 0, bad = 0;
    for (const [role, sels] of ROLES) {
      const m = roles[role];
      if (!m) { console.log('\n══ ' + role + '：本页没用到 ══'); continue; }
      const arr = [...m.entries()].sort((a, b) => b[1].n - a[1].n);
      total += arr.length;
      if (arr.length > 1) bad++;
      console.log('\n══ ' + role + '：' + arr.length + ' 种规格 ══');
      for (const [sig, g] of arr) {
        console.log('  ×' + String(g.n).padStart(3) + ' [' + [...g.pages].join(',') + ']  ' + sig);
        console.log('        ' + g.ex.join('  '));
      }
    }
    console.log('\n零件总数 ' + total + ' 种规格，其中不合规的角色 ' + bad + ' 个');
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
