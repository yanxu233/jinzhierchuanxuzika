/* ===========================================================
   _protagonist_audit.cjs — 首屏主角审计
   跑法：node tools/_protagonist_audit.cjs
   规矩（2026-11-19 定的）：**每页首屏的第一块面就是这一页的主角**，
     主角是一张纸卡：方角 6px ＋ 内距 20px ＋ 最重的影（--shadow-3）。
   量什么：每页顶栏/页头之后的第一块「纸面」（主角），
        量它的圆角/内距/影档/距顶距离；不合规就报出来。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8793, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-prot-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ROUTES = ['home', 'cards', 'letter', 'divine', 'profile', 'player', 'glyph', 'box'];

/* 主角卡片：每个页面首屏第一块「纸面」。
   kind='card' → 必须是标准主角卡（方角 6px ＋ 内距 20px ＋ 最重的影 ＋ 满宽）
   kind='free' → 例外（形态由内容定：占卜是「一张牌」、联系人是「一张名片」） */
const MAIN = {
  home: null,                        // 聊天页主角＝对话本身
  cards: { sel: '.lib-list', kind: 'card' },
  letter: { sel: '.lt-paper', kind: 'card' },
  divine: { sel: '.dv-back', kind: 'free' },     // 例外：一张牌
  profile: { sel: '.pf-hero', kind: 'free' },    // 例外：一张名片（头像居中）
  player: { sel: '.pl-now', kind: 'card' },
  glyph: { sel: '.gp-hero', kind: 'card' },
  box: { sel: '.bx-hero', kind: 'card' }
};

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  let bad = 0;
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
      for (let i = 0; i < 80; i++) { const ok = await ev(`location.search.indexOf(${JSON.stringify(tok)})>=0 && typeof XZ==='object' && !!document.querySelector('.view')`); if (ok) { await sleep(450); break; } await sleep(150); }
      await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
      await sleep(700);
    };
    await nav('home'); await ev('localStorage.clear()');

    console.log('主角口径：方角 6px ＋ 内距 20px ＋ 最重的影（--shadow-3）\n');
    for (const r of ROUTES) {
      await nav(r);
      const sel = MAIN[r];
      if (!sel) { console.log('  ' + r.padEnd(9) + ' 主角＝对话本身（无纸卡）'); continue; }
      const m = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel.sel)});
        if(!el) return null;
        var cs=getComputedStyle(el), b=el.getBoundingClientRect();
        var bar=document.querySelector('header.topbar,.cx-hero');
        var top=bar? Math.round(b.top-bar.getBoundingClientRect().bottom) : Math.round(b.top);
        return {radius:cs.borderTopLeftRadius, pad:cs.padding, shadow:cs.boxShadow.indexOf('none')>=0?'none':'有',
                heavy:/0px 18px 44px|0 18px 44px|0px 20px 50px/.test(cs.boxShadow),
                w:Math.round(b.width), top:top};
      })()`);
      if (!m) { console.log('  ✗ ' + r.padEnd(9) + ' 找不到主角 ' + sel.sel); bad++; continue; }
      if (sel.kind === 'free') {
        console.log('  ○ ' + r.padEnd(9) + ' 例外形态：r=' + String(m.radius).padEnd(6) +
          ' 宽=' + String(m.w).padEnd(4) + ' 距顶栏=' + m.top + 'px');
        continue;
      }
      const okR = m.radius === '6px';
      const okP = /^20px/.test(m.pad);
      const okS = m.heavy;
      const okW = m.w >= 300;
      const good = okR && okP && okS && okW;
      if (!good) bad++;
      console.log('  ' + (good ? '✓' : '✗') + ' ' + r.padEnd(9) +
        ' r=' + String(m.radius).padEnd(6) + ' pad=' + String(m.pad).padEnd(24) +
        ' 影=' + (okS ? '重' : '轻') + ' 宽=' + String(m.w).padEnd(4) +
        ' 距顶栏=' + m.top + 'px' + (good ? '' : '   ← 不合规'));
    }
    console.log('\n不合规：' + bad + ' 页');
    process.exitCode = bad ? 1 : 0;
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
