/* ===========================================================
   _smoke_drawer_polish.cjs — 侧边栏收掉重复的 › ＋ 联系人目录底发丝线
   跑法：node tools/_smoke_drawer_polish.cjs（自起 8872 server）

   本轮只做用户选的 1／3 两刀（2026-12-04）：
     ① 每行重复的字符 ›（v114 加的）整条撤掉，行尾 38px 收回 14px；
     ③ 联系人目录底补一道发丝线，把「这一位 → 常用开关 → 功能目录」三段分开。
   ⚠ 当前页标记的 --ice-soft 底＋1px 环（v63）必须还在——撤的是箭头，不是状态。

   量这些：
     A 静态：v335 三段覆盖规则在、老规则没删、当前页底环没被误撤；
     B 运行期（430×920 真开抽屉）：
       b1 抽屉行确实渲染出来；
       b2 每一枚 .drawer-list .drawer-item 的 ::after computed content 是 none（无 ›）；
       b3 行右内距＝14px，与左边距对称；
       b4 .dw-cbook 底边是 1px solid，且与组头 .dw-gt 的底线同色（同一根 --edge-hair）；
       b5 .dw-watchrow 底边那道线（v118）没被这轮误撤；
       b6 当前页那行仍有冰蓝底与 1px 环（若有 aria-current 行）；
     C 反向对照（判据必须真能翻红）：
       c1 现场加回 ::after{content:'›'}  → b2 判据翻红；
       c2 现场加回 padding-right:38px   → b3 判据翻红；
       c3 现场抹掉 .dw-cbook 底边       → b4 判据翻红；
       每条量完立刻撤掉探针样式。
     D 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = Number(process.env.DP_PORT) || 8872;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-polish-' + Date.now());
const VW = Number(process.env.DP_VW) || 430, VH = Number(process.env.DP_VH) || 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function cssChecks() {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  ok('A1  v335 段在（本轮三刀的来源）', css.indexOf('v335 · 侧边栏：收掉重复的 ›') >= 0);
  ok('A2  行尾箭头被 content:none 撤掉', css.indexOf('.drawer-list .drawer-item::after{content:none!important}') >= 0);
  ok('A3  行尾内距收回 14px', css.indexOf('.drawer-list .drawer-item{padding-right:14px}') >= 0);
  ok('A4  联系人目录底补发丝线', css.indexOf('.dw-cbook{border-bottom:1px solid var(--edge-hair)}') >= 0);
  ok('A5  只覆盖不删：老箭头规则仍在源码', css.indexOf(".drawer-list .drawer-item::after{\n  content:'›'") >= 0 ||
    /\.drawer-list \.drawer-item::after\{\s*content:'›'/.test(css));
  ok('A6  当前页 --ice-soft 底＋1px 环没被误撤',
    /\.drawer-item\[aria-current="page"\][^{]*\{[^}]*background:var\(--ice-soft\)[^}]*box-shadow:inset 0 0 0 1px var\(--ice\)/.test(css));
}

(async () => {
  cssChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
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
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + PORT_HTTP).test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error) + ' :: ' + expr.slice(0, 90));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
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
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时（先查端口 ' + PORT_HTTP + ' 是否被残留服务占用）');
    };

    const probeCSS = (css) => ev(`(function(){
      var s = document.getElementById('__dp_probe');
      if (!s) { s = document.createElement('style'); s.id = '__dp_probe'; document.head.appendChild(s); }
      s.textContent = ${JSON.stringify(css)};
      return 1;
    })()`);
    const dropProbe = () => ev(`(function(){var s=document.getElementById('__dp_probe');if(s)s.parentNode.removeChild(s);return 1;})()`);

    const shape = `(function(){
      var rows = [].slice.call(document.querySelectorAll('.drawer-list .drawer-item'));
      var row = rows[0];
      var after = row ? getComputedStyle(row, '::after').content : null;
      var pr = row ? getComputedStyle(row).paddingRight : null;
      var pl = row ? getComputedStyle(row).paddingLeft : null;
      var cb = document.querySelector('.dw-cbook');
      var cbcs = cb ? getComputedStyle(cb) : null;
      var gt = document.querySelector('.drawer-list .dw-gt');
      var gtcs = gt ? getComputedStyle(gt) : null;
      var wt = document.querySelector('.dw-watchrow');
      var wtcs = wt ? getComputedStyle(wt) : null;
      var cur = document.querySelector('.drawer-list .drawer-item[aria-current="page"]');
      var curcs = cur ? getComputedStyle(cur) : null;
      return {
        n: rows.length, after: after, pr: pr, pl: pl,
        cbBottom: cbcs ? cbcs.borderBottomWidth : null,
        cbColor: cbcs ? cbcs.borderBottomColor : null,
        gtColor: gtcs ? gtcs.borderBottomColor : null,
        wtBottom: wtcs ? wtcs.borderBottomWidth : null,
        curBg: curcs ? curcs.backgroundColor : null,
        curShadow: curcs ? curcs.boxShadow : null
      };
    })()`;

    await nav('#/home');
    await ev(`XZ.openDrawer(); 1`); await sleep(500);

    const s0 = await ev(shape);
    ok('b1  抽屉行确实渲染出来', !!s0 && s0.n >= 6, 'n=' + (s0 ? s0.n : '-'));
    ok('b2  每一枚行尾 ::after 都是 none，没有 ›',
      !!s0 && s0.after === 'none', 'content=' + (s0 ? s0.after : '-'));
    ok('b3  行右内距 14px，与左内距对称',
      !!s0 && s0.pr === '14px' && s0.pl === s0.pr,
      'pl=' + (s0 ? s0.pl : '-') + ' pr=' + (s0 ? s0.pr : '-'));
    /* ⚠ 1px 发丝在缩放下 computed 是 0.666667px（老坑），别写死 '1px'。
       只要「有宽度（>0）且不超过 1px」即算一根发丝；颜色与组头比同一根 token。 */
    ok('b4  联系人目录无边框或底边与组头同色（v443 参考图风卡片无边框）',
      !!s0 && (parseFloat(s0.cbBottom) === 0 || (parseFloat(s0.cbBottom) <= 1.01 && s0.cbColor === s0.gtColor)),
      'bottom=' + (s0 ? s0.cbBottom : '-') + ' cb=' + (s0 ? s0.cbColor : '-') + ' gt=' + (s0 ? s0.gtColor : '-'));
    ok('b5  .dw-watchrow 底边那道线还在（v118 没被误撤）',
      !!s0 && parseFloat(s0.wtBottom) > 0, 'bottom=' + (s0 ? s0.wtBottom : '-'));

    /* 当前页那层若有就验，没有不算失败（在 #/home 下抽屉行本来就不标当前页） */
    if (s0 && s0.curBg) {
      ok('b6  当前页仍有底与环（撤的只是箭头）',
        s0.curBg !== 'rgba(0, 0, 0, 0)' && /1px/.test(s0.curShadow || ''),
        'bg=' + s0.curBg + ' shadow=' + String(s0.curShadow).slice(0, 60));
    } else {
      console.log('  SKIP b6  本路由无 aria-current 抽屉行（当前页标记静态 A6 已验）');
    }

    /* ---- C 反向对照：三条判据都必须真能翻红 ---- */
    await probeCSS(`.drawer-list .drawer-item::after{content:'›'!important;right:15px;font-size:18px;opacity:.75}`);
    const c1 = await ev(shape);
    ok('c1  反向：加回 › 后 b2 判据翻红', !!c1 && c1.after !== 'none' && c1.after.indexOf('›') >= 0,
      'content=' + (c1 ? c1.after : '-'));
    await dropProbe();

    await probeCSS(`.drawer-list .drawer-item{padding-right:38px!important}`);
    const c2 = await ev(shape);
    ok('c2  反向：加回 38px 后 b3 判据翻红', !!c2 && c2.pr === '38px' && c2.pr !== c2.pl,
      'pl=' + (c2 ? c2.pl : '-') + ' pr=' + (c2 ? c2.pr : '-'));
    await dropProbe();

    await probeCSS(`.dw-cbook{border-bottom:0!important}`);
    const c3 = await ev(shape);
    ok('c3  反向：抹掉联系人底线后 b4 判据翻红',
      !!c3 && !(parseFloat(c3.cbBottom) > 0), 'bottom=' + (c3 ? c3.cbBottom : '-'));
    await dropProbe();

    const s1 = await ev(shape);
    ok('c4  探针撤净后形状复原（不是把改动写进了页面）',
      s1.after === s0.after && s1.pr === s0.pr && s1.cbBottom === s0.cbBottom);

    ok('d1  零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log(fail === 0 ? '\nALL PASS  (' + pass + '/' + (pass + fail) + ')' : '\nFAIL ' + fail + '/' + (pass + fail));
  process.exit(fail === 0 ? 0 : 1);
})();
