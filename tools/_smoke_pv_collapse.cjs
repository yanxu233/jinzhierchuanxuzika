/* ===========================================================
   _smoke_pv_collapse.cjs — 美化预览不再把页面弹回顶上（2026-12-09）
   用户（iPhone 17 Pro Max · iOS 27.2 · Safari 添加到主屏）：
   「美化设置页面预览有问题，页面会弹跳，无法正常使用」。
   病根：预览按 scrollTop>40 收成 is-mini，一收矮 224px；「字号与字体」
   这一段整页只比屏幕高不多，收完滚动范围小于当前位置，scrollTop 被夹回 0；
   回到 0 又展开，展开后又够滚——「收 → 归零 → 展」死循环。
   修法（js/app.js）：① 只在预览吸到滚动口顶部才收；② 收前量一次余量，
   不够就还原并且这次吸顶期内不再试。
   跑法：node tools/_smoke_pv_collapse.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const WEB = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pvcol-' + Date.now());
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(WEB, p);
  if (fp.indexOf(WEB) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});

const VW = 440, VH = 894;   /* 用户那台的 CSS 视口（440×956 减去状态栏/安全区后可用 894） */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0, jsErrs = [], ws = null;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

(async () => {
  console.log('[A] 静态：判据换了（不再是 scrollTop>40）');
  const src = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  ok('A0 塌缩量在顶上先量好（不先加类再量）', /var miniDelta = -1;[\s\S]{0,400}measureMiniDelta = function/.test(src));
  ok('A1 有吸顶判据 scTop（跟滚动口顶对齐）', /getBoundingClientRect\(\)\.top \+ \(sc\.clientTop \|\| 0\)/.test(src));
  ok('A2 只在吸顶时收（top <= scTop + 0.5）', /top <= scTop \+ 0\.5/.test(src));
  ok('A3 收前按缓存的塌缩量算余量（scrollHeight - miniDelta - clientHeight < y + 24）', /\(sc\.scrollHeight - miniDelta - sc\.clientHeight\) < y \+ 24/.test(src));
  ok('A4 不够就还原并锁住（miniBlocked）', /miniBlocked = true/.test(src) && /if \(mini \|\| miniBlocked\) return;/.test(src));
  ok('A5 离开吸顶位就展开，并且解锁', /miniBlocked = false;[\s\S]{0,80}if \(mini\) pvEl\.classList\.remove\('is-mini'\)/.test(src));
  ok('A6 旧的 y > 40 收法已撤', !/classList\.toggle\('is-mini', y > 40\)/.test(src));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
      (list || []).find(t => t.type === 'page' && !/^(chrome|devtools|chrome-extension):/.test(t.url));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails || {};
        jsErrs.push(d.text + ' ' + (d.exception && d.exception.description || ''));
      }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      const q = r.result || {};
      if (q.exceptionDetails) return { __err: q.exceptionDetails.text + ' ' + (q.exceptionDetails.exception && q.exceptionDetails.exception.description || '') };
      return q.result ? q.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) { if (await ev(`window.XZ && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(3600);
    await ev(`(function(){try{localStorage.setItem('xz-gate-ok','1')}catch(e){}try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}var hs=document.querySelectorAll('.hello');for(var i=0;i<hs.length;i++)hs[i].remove();var b=document.querySelector('.boot');if(b)b.remove();return 1})()`);
    await ev(`location.hash = '#/appearance'`);
    for (let i = 0; i < 80; i++) { if (await ev(`window.XZ && XZ.view === 'appearance' && !!document.querySelector('#lkPv')`)) break; await sleep(150); }
    await sleep(500);

    const geo = async (y) => {
      await ev(`(function(){var vb=document.querySelector('.pane-body');vb.scrollTop=${y};vb.dispatchEvent(new Event('scroll'));return 1})()`);
      await sleep(180);
      return JSON.parse(await ev(`(function(){
        var vb=document.querySelector('.pane-body'), pv=document.querySelector('#lkPv');
        var pr=pv.getBoundingClientRect(), sr=vb.getBoundingClientRect();
        return JSON.stringify({ ask:${y}, y:Math.round(vb.scrollTop), mini:pv.classList.contains('is-mini'),
          pvH:Math.round(pr.height), pvTop:Math.round(pr.top), scTop:Math.round(sr.top),
          max:Math.round(vb.scrollHeight-vb.clientHeight), sh:Math.round(vb.scrollHeight),
          ch:Math.round(vb.clientHeight) });
      })()`));
    };

    console.log('\n[B] 默认段（字号与字体，短面板）：滚不动也不许弹回顶上');
    const g0 = await geo(0);
    ok('B1 一开始没塌缩，预览是整块', g0.mini === false && g0.pvH > 200, 'pvH=' + g0.pvH);
    ok('B2 短面板的滚动范围本来就不大（这正是原来会抖的条件）', g0.max < 260, 'max=' + g0.max);
    for (const y of [41, 60, 120]) {
      const g = await geo(y);
      ok('B3 滚到 ' + Math.min(y, g0.max) + ' 不再被弹回 0（y=' + g.y + '）', g.y === Math.min(y, g0.max));
      ok('B4 没吸顶就不收（is-mini=false，预览高度不变）', g.mini === false && g.pvH === g0.pvH, g.pvH + '');
    }
    const gMax = await geo(g0.max);
    ok('B5 滚到底：位置留得住（没被夹回顶上）', gMax.y === g0.max, gMax.y + '/' + g0.max);
    ok('B6 滚到底也不动手（余量不够，保持整块）', gMax.mini === false && gMax.pvH === g0.pvH);
    await sleep(500);
    const gStill = JSON.parse(await ev(`(function(){var vb=document.querySelector('.pane-body');return JSON.stringify({y:Math.round(vb.scrollTop),mini:document.querySelector('#lkPv').classList.contains('is-mini')})})()`));
    ok('B7 静置半秒也不自己抖（scrollTop 不漂、不塌缩）', gStill.y === gMax.y && gStill.mini === false, JSON.stringify(gStill));

    console.log('\n[C] 气泡段（长面板）：吸到顶上才收，收完还能接着滚');
    const hasSeg = await ev(`(function(){var b=document.querySelector('[data-pseg="bub"]');if(b){b.click();return true}return false})()`);
    await sleep(500);
    ok('C1 「气泡」分段在', hasSeg === true);
    const c0 = await geo(0);
    ok('C2 长面板：内容明显比屏幕长', c0.max > 500, 'max=' + c0.max);
    const c1 = await geo(40);
    ok('C3 刚滚 40px 还没吸顶 → 不收', c1.mini === false && c1.pvTop > c1.scTop + 1, 'top=' + c1.pvTop + ' scTop=' + c1.scTop);
    const pin = c0.pvTop + 0;   /* y=0 时预览距滚动口的偏移 = 吸顶临界 */
    const cy = Math.min(c0.max, pin + 120);
    const c2 = await geo(cy);
    ok('C4 滚过吸顶位 → 收成一条', c2.mini === true && c2.pvH < c0.pvH - 80, 'pvH ' + c0.pvH + '→' + c2.pvH);
    ok('C5 收完滚动位置不被改写（这就是原来抖的那一下）', c2.y === cy, c2.y + '/' + cy);
    const c3 = await geo(Math.min(c0.max, cy + 260));
    ok('C6 还能继续往下滚', c3.y === Math.min(c0.max, cy + 260) && c3.mini === true);
    await sleep(500);
    const cStill = JSON.parse(await ev(`(function(){var vb=document.querySelector('.pane-body');return JSON.stringify({y:Math.round(vb.scrollTop),mini:document.querySelector('#lkPv').classList.contains('is-mini')})})()`));
    ok('C7 静置也不抖', cStill.y === c3.y && cStill.mini === true, JSON.stringify(cStill));
    const c4 = await geo(0);
    ok('C8 回顶上：重新展开成整块', c4.mini === false && c4.pvH === c0.pvH, 'pvH=' + c4.pvH);

    console.log('\n[D] 弹层版（不点名分段时走 .sheet-bd）：同一条判据');
    await ev(`XZ.closeSheet(); XZ.go('home'); 1`); await sleep(600);
    await ev(`XZ.openBeautySettings(); 1`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.sheet-bd #lkPv')`)) break; await sleep(150); }
    await sleep(500);
    const sgeo = async (y) => {
      await ev(`(function(){var sb=document.querySelector('.sheet-bd');sb.scrollTop=${y};sb.dispatchEvent(new Event('scroll'));return 1})()`);
      await sleep(200);
      return JSON.parse(await ev(`(function(){
        var sb=document.querySelector('.sheet-bd'), pv=sb.querySelector('#lkPv');
        var pr=pv.getBoundingClientRect(), sr=sb.getBoundingClientRect();
        return JSON.stringify({ ask:${y}, y:Math.round(sb.scrollTop), mini:pv.classList.contains('is-mini'),
          pvH:Math.round(pr.height), pvTop:Math.round(pr.top), scTop:Math.round(sr.top),
          max:Math.round(sb.scrollHeight-sb.clientHeight) });
      })()`));
    };
    const s0 = await sgeo(0);
    ok('D1 弹层里也画出了预览', s0.pvH > 200, 'pvH=' + s0.pvH);
    const s1 = await sgeo(Math.min(41, s0.max));
    ok('D2 滚 41px 位置留得住（不弹回 0）', s1.y === Math.min(41, s0.max), s1.y + '/' + Math.min(41, s0.max));
    ok('D3 没动手时预览高度不变', s1.mini || s1.pvH === s0.pvH, s1.pvH + '');
    const sMax = await sgeo(s0.max);
    ok('D4 滚到底：位置留得住', sMax.y === s0.max, sMax.y + '/' + s0.max);
    await sleep(450);
    const sStill = JSON.parse(await ev(`(function(){var sb=document.querySelector('.sheet-bd');return JSON.stringify({y:Math.round(sb.scrollTop),mini:sb.querySelector('#lkPv').classList.contains('is-mini')})})()`));
    ok('D5 静置也不自己抖', sStill.y === sMax.y, JSON.stringify(sStill));
    const sSeg = await ev(`(function(){var sb=document.querySelector('.sheet-bd');var b=sb.querySelector('[data-pseg="bub"]');if(b){b.click();return true}return false})()`);
    if (sSeg) {
      await sleep(500);
      const t0 = await sgeo(0);
      const cy2 = Math.min(t0.max, t0.pvTop + 120);
      const t1 = await sgeo(cy2);
      ok('D6 吸顶附近：位置不改写（余量不够就不收，够就收）',
        t1.y === cy2 && (t1.mini || t1.pvH === t0.pvH),
        'mini=' + t1.mini + ' y=' + t1.y + '/' + cy2 + ' pvH=' + t1.pvH);
      const t2 = await sgeo(0);
      ok('D7 回顶上重新展开', t2.mini === false);
    } else {
      ok('D6 弹层里也有分段页签（气泡）', false, '没找到 [data-pseg="bub"]');
    }


    console.log('\n[E] 环境');
    ok('E1 零 JS 异常', jsErrs.length === 0, jsErrs.slice(0, 3).join(' | '));
    console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  setTimeout(() => process.exit(fail ? 1 : 0), 260);
})().catch(e => { console.error('SMOKE ERROR', e && e.stack || e); process.exit(1); });
